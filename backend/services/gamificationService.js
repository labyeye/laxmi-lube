// Gamification engine.
//
// Design: points for orders, collections and milestones are DERIVED from the
// real Order / Collection data. `syncPoints()` computes what every staff member
// should have earned, compares it with what is already booked in the ledger,
// and books the difference. That means:
//   - an order cancelled/rejected after approval -> points reversed
//   - a collection edited, deleted or marked not_verified -> points adjusted
//   - no hooks needed inside the existing order/collection routes
// Everything else (manual adjustments, redemptions, expiry) is booked directly.

const mongoose = require("mongoose");
const Order = require("../models/Order");
const Collection = require("../models/Collection");
const User = require("../models/User");
const Settings = require("../models/GamificationSettings");
const Ledger = require("../models/PointsLedger");
const Target = require("../models/Target");
const Reward = require("../models/Reward");
const Redemption = require("../models/Redemption");

const TZ = "Asia/Kolkata";
const ORDER_STATUSES = ["Approved", "Completed"];
const DERIVED_TYPES = ["order", "collection", "milestone"];
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// ── Simple in-process lock so syncs / redemptions never interleave ──────────
let chain = Promise.resolve();
const withLock = (fn) => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
};

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const inr = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const monthLabel = (ym) => {
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
};
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const endOfDay = (d) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};

// ── Staff helpers ──────────────────────────────────────────────────────────
async function eligibleStaffIds(settings, extraFilter = {}) {
  const excluded = (settings.excludedStaff || []).map(String);
  const staff = await User.find({ role: "staff", ...extraFilter })
    .select("_id")
    .lean();
  return staff.map((s) => s._id).filter((id) => !excluded.includes(String(id)));
}

const isExcluded = (settings, staffId) =>
  (settings.excludedStaff || []).map(String).includes(String(staffId));

// ── Activity aggregation ───────────────────────────────────────────────────
function collectionMatch(settings, staffIds, from, to) {
  const m = { collectedBy: { $in: staffIds } };
  if (from || to) {
    m.collectedOn = {};
    if (from) m.collectedOn.$gte = from;
    if (to) m.collectedOn.$lte = to;
  }
  if (settings.collectionsRequireVerification) m.verificationStatus = "verified";
  return m;
}

function orderMatch(staffIds, from, to) {
  const m = { createdBy: { $in: staffIds }, status: { $in: ORDER_STATUSES } };
  if (from || to) {
    m.createdAt = {};
    if (from) m.createdAt.$gte = from;
    if (to) m.createdAt.$lte = to;
  }
  return m;
}

// Returns Map("<staffId>") -> total for the range.
async function sumByStaff(settings, metric, staffIds, from, to) {
  if (!staffIds.length) return new Map();
  const rows =
    metric === "order_value"
      ? await Order.aggregate([
          { $match: orderMatch(staffIds, from, to) },
          { $group: { _id: "$createdBy", total: { $sum: "$totalOrderValue" } } },
        ])
      : await Collection.aggregate([
          { $match: collectionMatch(settings, staffIds, from, to) },
          { $group: { _id: "$collectedBy", total: { $sum: "$amountCollected" } } },
        ]);
  return new Map(rows.map((r) => [String(r._id), r.total]));
}

async function achievedFor(settings, staffId, metric, from, to) {
  const map = await sumByStaff(settings, metric, [oid(staffId)], from, to);
  return map.get(String(staffId)) || 0;
}

// ── Target progress ────────────────────────────────────────────────────────
async function targetProgress(settings, target, bookedByKey) {
  const t = target.toObject ? target.toObject() : target;
  const end = endOfDay(t.endDate);
  const achieved = await achievedFor(settings, t.staff._id || t.staff, t.metric, t.startDate, end);

  const milestones = [];
  for (const m of [...t.milestones].sort((a, b) => a.percent - b.percent)) {
    const amount = Math.round((t.targetAmount * m.percent) / 100);
    const cutoff = m.dueDate ? endOfDay(new Date(Math.min(+new Date(m.dueDate), +end))) : end;
    const achievedByDue = m.dueDate
      ? await achievedFor(settings, t.staff._id || t.staff, t.metric, t.startDate, cutoff)
      : achieved;
    const key = `milestone:${t._id}:${m._id}`;
    milestones.push({
      _id: m._id,
      label: m.label || `${m.percent}%`,
      percent: m.percent,
      bonusPoints: m.bonusPoints,
      dueDate: m.dueDate,
      amount,
      achieved: achievedByDue,
      reached: achievedByDue >= amount,
      missed: !!m.dueDate && new Date() > cutoff && achievedByDue < amount,
      awardedPoints: bookedByKey ? bookedByKey.get(key) || 0 : undefined,
    });
  }
  const next = milestones.find((m) => !m.reached && !m.missed);
  return {
    ...t,
    achieved,
    percentAchieved: t.targetAmount ? (achieved / t.targetAmount) * 100 : 0,
    milestones,
    nextMilestone: next
      ? { label: next.label, remaining: Math.max(0, next.amount - next.achieved), bonusPoints: next.bonusPoints, dueDate: next.dueDate }
      : null,
    locked: milestones.some((m) => (m.awardedPoints || 0) > 0),
  };
}

async function bookedSums(match) {
  const rows = await Ledger.aggregate([
    { $match: match },
    { $group: { _id: "$sourceKey", points: { $sum: "$points" }, staff: { $first: "$staff" } } },
  ]);
  return new Map(rows.map((r) => [r._id, r]));
}

// ── Sync: derived points (orders, collections, milestones) + expiry ────────
async function _syncPoints() {
  const settings = await Settings.get();
  if (!settings.enabled) return { skipped: true };

  const staffIds = await eligibleStaffIds(settings);
  const eligible = new Set(staffIds.map(String));
  const expected = new Map(); // sourceKey -> {staff, points, type, description}

  // 1) Monthly order + collection points.
  const monthGroup = (dateField, staffField, valueField) => ({
    $group: {
      _id: {
        staff: `$${staffField}`,
        ym: { $dateToString: { format: "%Y-%m", date: `$${dateField}`, timezone: TZ } },
      },
      total: { $sum: `$${valueField}` },
    },
  });
  if (staffIds.length) {
    const [orders, collections] = await Promise.all([
      Order.aggregate([
        { $match: orderMatch(staffIds, settings.startDate) },
        monthGroup("createdAt", "createdBy", "totalOrderValue"),
      ]),
      Collection.aggregate([
        { $match: collectionMatch(settings, staffIds, settings.startDate) },
        monthGroup("collectedOn", "collectedBy", "amountCollected"),
      ]),
    ]);
    for (const [rows, type, rate, verb] of [
      [orders, "order", settings.orderPointsPer1000, "approved orders"],
      [collections, "collection", settings.collectionPointsPer1000,
        settings.collectionsRequireVerification ? "verified collections" : "collections"],
    ]) {
      for (const r of rows) {
        const points = Math.floor((r.total * rate) / 1000);
        expected.set(`${type}:${r._id.staff}:${r._id.ym}`, {
          staff: r._id.staff,
          type,
          points,
          description: `${monthLabel(r._id.ym)}: ${inr(r.total)} ${verb}`,
        });
      }
    }
  }

  // 2) Milestone bonuses for active targets.
  const activeTargets = await Target.find({ status: "active", startDate: { $lte: new Date() } });
  const activeTargetIds = new Set(activeTargets.map((t) => String(t._id)));
  for (const t of activeTargets) {
    if (!eligible.has(String(t.staff))) continue;
    const p = await targetProgress(settings, t);
    for (const m of p.milestones) {
      expected.set(`milestone:${t._id}:${m._id}`, {
        staff: t.staff,
        type: "milestone",
        points: m.reached ? m.bonusPoints : 0,
        description: `Milestone "${m.label}" reached on ${t.title || t.metric.replace("_", " ")} (${inr(m.amount)})`,
      });
    }
  }

  // 3) Compare with booked ledger and book differences.
  const booked = await bookedSums({ type: { $in: DERIVED_TYPES } });
  const keys = new Set([...expected.keys(), ...booked.keys()]);
  const entries = [];
  for (const key of keys) {
    const exp = expected.get(key);
    const have = booked.get(key);
    const staff = exp ? exp.staff : have.staff;
    if (!eligible.has(String(staff))) continue; // excluded staff: freeze as-is
    if (!exp && key.startsWith("milestone:")) {
      // Closed (or not yet started) targets keep what they earned.
      const targetId = key.split(":")[1];
      if (!activeTargetIds.has(targetId)) continue;
    }
    const want = exp ? exp.points : 0;
    const diff = want - (have ? have.points : 0);
    if (diff === 0) continue;
    const type = key.split(":")[0];
    let description = exp ? exp.description : "Reversed: underlying records no longer qualify";
    if (have && exp) {
      description = `${exp.description} — updated (${diff > 0 ? "+" : ""}${diff})`;
    }
    if (type === "milestone" && diff < 0) {
      description = "Milestone bonus reversed: progress fell below the milestone (cancelled/edited records)";
    }
    entries.push({ staff, points: diff, type, sourceKey: key, description });
  }

  // 4) Expiry (FIFO: spending and reversals consume the oldest points first).
  if (settings.expiryMonths > 0) {
    const cutoff = addMonths(startOfMonth(new Date()), -settings.expiryMonths);
    const rows = await Ledger.aggregate([
      { $match: { staff: { $in: staffIds } } },
      {
        $group: {
          _id: "$staff",
          oldCredits: {
            $sum: { $cond: [{ $and: [{ $gt: ["$points", 0] }, { $lt: ["$createdAt", cutoff] }] }, "$points", 0] },
          },
          debits: {
            $sum: { $cond: [{ $and: [{ $lt: ["$points", 0] }, { $ne: ["$type", "expiry"] }] }, { $abs: "$points" }, 0] },
          },
          expired: { $sum: { $cond: [{ $eq: ["$type", "expiry"] }, { $abs: "$points" }, 0] } },
          balance: { $sum: "$points" },
        },
      },
    ]);
    for (const r of rows) {
      const toExpire = Math.min(r.balance, r.oldCredits - r.debits - r.expired);
      if (toExpire > 0) {
        entries.push({
          staff: r._id,
          points: -toExpire,
          type: "expiry",
          description: `Points earned before ${MONTHS[cutoff.getMonth()]} ${cutoff.getFullYear()} expired (${settings.expiryMonths}-month validity)`,
        });
      }
    }
  }

  if (entries.length) await Ledger.insertMany(entries);
  return { booked: entries.length };
}

let lastSync = 0;
const syncPoints = () => withLock(async () => {
  const r = await _syncPoints();
  lastSync = Date.now();
  return r;
});
// Used by read endpoints: re-sync if the last run is older than maxAgeMs.
const ensureFresh = (maxAgeMs = 60 * 1000) =>
  Date.now() - lastSync > maxAgeMs ? syncPoints() : Promise.resolve();

function startScheduler(intervalMs = 10 * 60 * 1000) {
  const run = () => syncPoints().catch((e) => console.error("[gamification] sync failed:", e.message));
  setTimeout(run, 15 * 1000);
  setInterval(run, intervalMs);
}

// ── Balances ───────────────────────────────────────────────────────────────
async function balanceOf(staffId) {
  const [r] = await Ledger.aggregate([
    { $match: { staff: oid(staffId) } },
    { $group: { _id: null, total: { $sum: "$points" } } },
  ]);
  return r ? r.total : 0;
}

async function balancesFor(staffIds) {
  const rows = await Ledger.aggregate([
    { $match: { staff: { $in: staffIds.map(oid) } } },
    { $group: { _id: "$staff", total: { $sum: "$points" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.total]));
}

// Points that will expire at the end of the current month if not spent.
async function expiringSoon(settings, staffId) {
  if (!settings.expiryMonths) return null;
  const nextCutoff = addMonths(startOfMonth(new Date()), -settings.expiryMonths + 1);
  const [r] = await Ledger.aggregate([
    { $match: { staff: oid(staffId) } },
    {
      $group: {
        _id: null,
        oldCredits: { $sum: { $cond: [{ $and: [{ $gt: ["$points", 0] }, { $lt: ["$createdAt", nextCutoff] }] }, "$points", 0] } },
        debits: { $sum: { $cond: [{ $and: [{ $lt: ["$points", 0] }, { $ne: ["$type", "expiry"] }] }, { $abs: "$points" }, 0] } },
        expired: { $sum: { $cond: [{ $eq: ["$type", "expiry"] }, { $abs: "$points" }, 0] } },
        balance: { $sum: "$points" },
      },
    },
  ]);
  if (!r) return null;
  const pts = Math.min(r.balance, r.oldCredits - r.debits - r.expired);
  if (pts <= 0) return null;
  const on = new Date(addMonths(startOfMonth(new Date()), 1) - 1);
  return { points: pts, on };
}

// ── Manual adjustment ──────────────────────────────────────────────────────
const adjustPoints = (staffId, points, reason, adminId) =>
  withLock(async () => {
    points = Math.trunc(Number(points));
    if (!points) throw new Error("Points must be a non-zero whole number");
    if (!reason || !reason.trim()) throw new Error("A reason is required");
    const staff = await User.findOne({ _id: staffId, role: "staff" });
    if (!staff) throw new Error("Staff member not found");
    if (points < 0 && (await balanceOf(staffId)) + points < 0) {
      throw new Error("Adjustment would make the balance negative");
    }
    return Ledger.create({
      staff: staffId, points, type: "adjustment",
      description: reason.trim(), createdBy: adminId,
    });
  });

// ── Redemptions ────────────────────────────────────────────────────────────
class UserError extends Error {}

const requestRedemption = (user, rewardId, staffNote = "") =>
  withLock(async () => {
    const settings = await Settings.get();
    if (!settings.enabled) throw new UserError("Rewards are currently paused");
    if (isExcluded(settings, user._id)) throw new UserError("You are not enrolled in rewards");

    const reward = await Reward.findOne({ _id: rewardId, active: true });
    if (!reward) throw new UserError("Reward not available");

    const balance = await balanceOf(user._id);
    if (balance < settings.minRedeemPoints) {
      throw new UserError(`You need at least ${settings.minRedeemPoints} points to redeem`);
    }
    if (balance < reward.pointsCost) {
      throw new UserError(`Not enough points (you have ${balance}, need ${reward.pointsCost})`);
    }
    if (reward.stock !== null) {
      const taken = await Reward.findOneAndUpdate(
        { _id: reward._id, stock: { $gt: 0 } },
        { $inc: { stock: -1 } },
      );
      if (!taken) throw new UserError("Out of stock");
    }

    const redemption = await Redemption.create({
      staff: user._id,
      staffName: user.name,
      reward: reward._id,
      rewardName: reward.name,
      rewardType: reward.type,
      rewardImage: reward.images?.[0] || "",
      pointsCost: reward.pointsCost,
      cashValue: reward.type === "cash" ? reward.cashValue : 0,
      payoutVia: reward.type === "cash" ? "salary" : null,
      staffNote: String(staffNote || "").slice(0, 300),
    });
    await Ledger.create({
      staff: user._id,
      points: -reward.pointsCost,
      type: "redemption",
      sourceKey: `redemption:${redemption._id}`,
      description: `Redeemed: ${reward.name}`,
      createdBy: user._id,
    });
    return redemption;
  });

async function refund(redemption, reason, actorId) {
  await Ledger.create({
    staff: redemption.staff,
    points: redemption.pointsCost,
    type: "redemption_refund",
    sourceKey: `redemption:${redemption._id}`,
    description: `${reason}: ${redemption.rewardName}`,
    createdBy: actorId,
  });
  if (redemption.reward) {
    await Reward.updateOne(
      { _id: redemption.reward, stock: { $ne: null } },
      { $inc: { stock: 1 } },
    );
  }
}

const decideRedemption = (id, action, admin, { adminNote, payoutVia } = {}) =>
  withLock(async () => {
    const r = await Redemption.findById(id);
    if (!r) throw new UserError("Redemption not found");
    const note = adminNote !== undefined ? String(adminNote).slice(0, 300) : r.adminNote;

    if (action === "approve") {
      if (r.status !== "Pending") throw new UserError("Only pending requests can be approved");
      r.status = "Approved";
      if (r.rewardType === "cash" && ["salary", "direct"].includes(payoutVia)) r.payoutVia = payoutVia;
    } else if (action === "reject") {
      if (!["Pending", "Approved"].includes(r.status)) throw new UserError("This request can no longer be rejected");
      if (r.salary) throw new UserError("Already added to a salary record — delete that salary first");
      r.status = "Rejected";
      await refund(r, "Refund (rejected)", admin._id);
    } else if (action === "fulfill") {
      if (r.status !== "Approved") throw new UserError("Only approved requests can be marked fulfilled");
      if (r.rewardType === "cash" && r.payoutVia === "salary") {
        throw new UserError("This cash reward is paid through salary; it is fulfilled when that salary is marked Paid");
      }
      r.status = "Fulfilled";
      r.fulfilledAt = new Date();
    } else {
      throw new UserError("Unknown action");
    }
    r.adminNote = note;
    r.decidedBy = admin._id;
    r.decidedAt = new Date();
    await r.save();
    return r;
  });

const cancelRedemption = (id, user) =>
  withLock(async () => {
    const r = await Redemption.findOne({ _id: id, staff: user._id });
    if (!r) throw new UserError("Redemption not found");
    if (r.status !== "Pending") throw new UserError("Only pending requests can be cancelled");
    r.status = "Cancelled";
    await r.save();
    await refund(r, "Refund (cancelled)", user._id);
    return r;
  });

// ── Salary integration (mirrors how open advances are deducted) ────────────
async function pendingSalaryRewards(staffId) {
  return Redemption.find({
    staff: staffId, status: "Approved", rewardType: "cash",
    payoutVia: "salary", salary: null,
  });
}
async function linkRewardsToSalary(redemptionIds, salary) {
  if (!redemptionIds.length) return;
  await Redemption.updateMany({ _id: { $in: redemptionIds } }, { salary: salary._id });
  if (salary.paymentStatus === "Paid") await markSalaryRewardsPaid(salary._id);
}
async function markSalaryRewardsPaid(salaryId) {
  await Redemption.updateMany(
    { salary: salaryId, status: "Approved" },
    { status: "Fulfilled", fulfilledAt: new Date() },
  );
}
async function unlinkSalaryRewards(salaryId) {
  await Redemption.updateMany(
    { salary: salaryId },
    { status: "Approved", salary: null, $unset: { fulfilledAt: 1 } },
  );
}

// ── Leaderboard ────────────────────────────────────────────────────────────
async function leaderboard(settings, { year, month, userFilter = {} }) {
  const from = new Date(year, month - 1, 1);
  const to = new Date(new Date(year, month, 1) - 1);
  const now = new Date();
  const effectiveTo = to < now ? to : now;

  // Same span of the previous month, for "most improved".
  const prevFrom = new Date(year, month - 2, 1);
  const prevMonthEnd = new Date(from - 1);
  const prevTo = new Date(Math.min(
    +prevMonthEnd,
    +new Date(year, month - 2, effectiveTo.getDate(), 23, 59, 59, 999),
  ));

  const staff = await User.find({ role: "staff", isActive: { $ne: false }, ...userFilter })
    .select("name").lean();
  const excluded = (settings.excludedStaff || []).map(String);
  const list = staff.filter((s) => !excluded.includes(String(s._id)));
  const ids = list.map((s) => s._id);

  const [orders, collections, prevOrders, prevCollections, pointsRows] = await Promise.all([
    sumByStaff(settings, "order_value", ids, from, to),
    sumByStaff(settings, "collection_value", ids, from, to),
    sumByStaff(settings, "order_value", ids, prevFrom, prevTo),
    sumByStaff(settings, "collection_value", ids, prevFrom, prevTo),
    Ledger.aggregate([
      { $match: { staff: { $in: ids }, type: { $in: DERIVED_TYPES }, createdAt: { $gte: from, $lte: to } } },
      { $group: { _id: "$staff", points: { $sum: "$points" } } },
    ]),
  ]);
  const points = new Map(pointsRows.map((r) => [String(r._id), r.points]));

  return list.map((s) => {
    const id = String(s._id);
    const cur = (orders.get(id) || 0) + (collections.get(id) || 0);
    const prev = (prevOrders.get(id) || 0) + (prevCollections.get(id) || 0);
    return {
      staffId: id,
      name: s.name,
      orderValue: orders.get(id) || 0,
      collectionValue: collections.get(id) || 0,
      pointsEarned: points.get(id) || 0,
      improvementPct: prev > 0 ? ((cur - prev) / prev) * 100 : null,
    };
  });
}

module.exports = {
  UserError,
  withLock,
  syncPoints,
  ensureFresh,
  startScheduler,
  balanceOf,
  balancesFor,
  expiringSoon,
  adjustPoints,
  targetProgress,
  bookedSums,
  achievedFor,
  sumByStaff,
  requestRedemption,
  decideRedemption,
  cancelRedemption,
  pendingSalaryRewards,
  linkRewardsToSalary,
  markSalaryRewardsPaid,
  unlinkSalaryRewards,
  leaderboard,
  eligibleStaffIds,
  isExcluded,
};
