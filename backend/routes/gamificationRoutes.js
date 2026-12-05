const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const router = express.Router();
const { protect, adminOnly, staffOnly } = require("../middleware/authMiddleware");
const User = require("../models/User");
const Settings = require("../models/GamificationSettings");
const Ledger = require("../models/PointsLedger");
const Target = require("../models/Target");
const Reward = require("../models/Reward");
const Redemption = require("../models/Redemption");
const g = require("../services/gamificationService");

// Express 5 leaves req.body undefined when a request has no body.
router.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

// Wraps handlers: UserError -> 400, everything else -> 500.
const h = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof g.UserError || err.name === "ValidationError" || err.name === "CastError") {
      return res.status(400).json({ message: err.message });
    }
    console.error("[gamification]", err);
    res.status(500).json({ message: err.message || "Server error" });
  }
};

const monthParams = (req) => {
  const now = new Date();
  const year = parseInt(req.query.year, 10) || now.getFullYear();
  const month = parseInt(req.query.month, 10) || now.getMonth() + 1;
  return { year, month };
};

// Staff only compete with colleagues from their own company.
const leaderboardUserFilter = (req) => {
  if (req.user.role === "admin") {
    if (req.user.company) return { company: req.user.company };
    return req.query.company && isId(req.query.company) ? { company: req.query.company } : {};
  }
  return req.user.company ? { company: req.user.company } : {};
};

const publicSettings = (s) => ({
  enabled: s.enabled,
  orderPointsPer1000: s.orderPointsPer1000,
  collectionPointsPer1000: s.collectionPointsPer1000,
  collectionsRequireVerification: s.collectionsRequireVerification,
  pointValueRupees: s.pointValueRupees,
  expiryMonths: s.expiryMonths,
  minRedeemPoints: s.minRedeemPoints,
});

// ═══════════════════════════ STAFF ═══════════════════════════════════════

// Everything the staff "My Rewards" page needs in one call.
router.get("/me", protect, staffOnly, h(async (req, res) => {
  await g.ensureFresh();
  const settings = await Settings.get();
  const staffId = req.user._id;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [balance, ledger, redemptions, rewards, targets, expiring, monthOrders, monthCollections, monthPoints] =
    await Promise.all([
      g.balanceOf(staffId),
      Ledger.find({ staff: staffId }).sort({ createdAt: -1 }).limit(50).lean(),
      Redemption.find({ staff: staffId }).sort({ createdAt: -1 }).limit(30).lean(),
      Reward.find({ active: true }).sort({ pointsCost: 1 }).lean(),
      Target.find({ staff: staffId, status: "active", startDate: { $lte: now } }).sort({ endDate: 1 }),
      g.expiringSoon(settings, staffId),
      g.achievedFor(settings, staffId, "order_value", monthStart, now),
      g.achievedFor(settings, staffId, "collection_value", monthStart, now),
      Ledger.aggregate([
        { $match: { staff: staffId, type: { $in: ["order", "collection", "milestone"] }, createdAt: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: "$points" } } },
      ]),
    ]);

  const booked = await g.bookedSums({ staff: staffId, type: "milestone" });
  const bookedByKey = new Map([...booked].map(([k, v]) => [k, v.points]));
  const targetProgress = [];
  for (const t of targets) targetProgress.push(await g.targetProgress(settings, t, bookedByKey));

  res.json({
    excluded: g.isExcluded(settings, staffId),
    settings: publicSettings(settings),
    balance,
    expiring,
    thisMonth: {
      orderValue: monthOrders,
      collectionValue: monthCollections,
      pointsEarned: monthPoints[0]?.total || 0,
    },
    targets: targetProgress,
    ledger,
    redemptions,
    rewards,
  });
}));

router.post("/redemptions", protect, staffOnly, h(async (req, res) => {
  if (!isId(req.body.rewardId)) return res.status(400).json({ message: "Choose a reward" });
  await g.ensureFresh(0); // book any newly earned points before checking the balance
  const r = await g.requestRedemption(req.user, req.body.rewardId, req.body.note);
  res.status(201).json(r);
}));

router.post("/redemptions/:id/cancel", protect, staffOnly, h(async (req, res) => {
  res.json(await g.cancelRedemption(req.params.id, req.user));
}));

// Leaderboard: staff and admin.
router.get("/leaderboard", protect, h(async (req, res) => {
  if (!["admin", "staff"].includes(req.user.role)) return res.status(403).json({ message: "Access denied" });
  await g.ensureFresh();
  const settings = await Settings.get();
  const rows = await g.leaderboard(settings, { ...monthParams(req), userFilter: leaderboardUserFilter(req) });
  res.json(rows);
}));

// ═══════════════════════════ ADMIN ═══════════════════════════════════════

router.get("/settings", protect, adminOnly, h(async (req, res) => {
  res.json(await Settings.get());
}));

router.put("/settings", protect, adminOnly, h(async (req, res) => {
  const s = await Settings.get();
  const nums = ["orderPointsPer1000", "collectionPointsPer1000", "pointValueRupees", "expiryMonths", "minRedeemPoints"];
  for (const k of nums) {
    if (req.body[k] !== undefined) {
      const v = Number(req.body[k]);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ message: `${k} must be a number ≥ 0` });
      s[k] = k === "expiryMonths" || k === "minRedeemPoints" ? Math.floor(v) : v;
    }
  }
  for (const k of ["enabled", "collectionsRequireVerification"]) {
    if (req.body[k] !== undefined) s[k] = !!req.body[k];
  }
  if (req.body.startDate) {
    const d = new Date(req.body.startDate);
    if (isNaN(d)) return res.status(400).json({ message: "Invalid start date" });
    s.startDate = d;
  }
  if (Array.isArray(req.body.excludedStaff)) {
    s.excludedStaff = req.body.excludedStaff.filter(isId);
  }
  await s.save();
  await g.syncPoints();
  res.json(s);
}));

router.post("/sync", protect, adminOnly, h(async (req, res) => {
  res.json(await g.syncPoints());
}));

// Cards + per-staff balances + leaderboard for a month.
router.get("/overview", protect, adminOnly, h(async (req, res) => {
  await g.ensureFresh();
  const settings = await Settings.get();
  const { year, month } = monthParams(req);
  const from = new Date(year, month - 1, 1);
  const to = new Date(new Date(year, month, 1) - 1);
  const userFilter = leaderboardUserFilter(req);

  const staff = await User.find({ role: "staff", ...userFilter }).select("name isActive company").lean();
  const ids = staff.map((s) => s._id);
  const [balances, board, monthRows, cashOwedRows, pendingCount] = await Promise.all([
    g.balancesFor(ids),
    g.leaderboard(settings, { year, month, userFilter }),
    Ledger.aggregate([
      { $match: { staff: { $in: ids }, createdAt: { $gte: from, $lte: to } } },
      { $group: { _id: "$type", points: { $sum: "$points" } } },
    ]),
    Redemption.aggregate([
      { $match: { staff: { $in: ids }, status: "Approved", rewardType: "cash" } },
      { $group: { _id: null, total: { $sum: "$cashValue" } } },
    ]),
    Redemption.countDocuments({ staff: { $in: ids }, status: "Pending" }),
  ]);
  const byType = Object.fromEntries(monthRows.map((r) => [r._id, r.points]));
  const outstanding = [...balances.values()].reduce((a, b) => a + b, 0);
  const boardById = new Map(board.map((b) => [b.staffId, b]));
  const excluded = (settings.excludedStaff || []).map(String);

  res.json({
    settings: publicSettings(settings),
    totals: {
      outstandingPoints: outstanding,
      liabilityRupees: outstanding * settings.pointValueRupees,
      approvedCashOwed: cashOwedRows[0]?.total || 0,
      pendingRedemptions: pendingCount,
    },
    month: {
      issued: (byType.order || 0) + (byType.collection || 0) + (byType.milestone || 0) + Math.max(0, byType.adjustment || 0),
      adjustments: byType.adjustment || 0,
      redeemed: -((byType.redemption || 0) + (byType.redemption_refund || 0)),
      expired: -(byType.expiry || 0),
    },
    staff: staff.map((s) => ({
      staffId: String(s._id),
      name: s.name,
      isActive: s.isActive !== false,
      excluded: excluded.includes(String(s._id)),
      balance: balances.get(String(s._id)) || 0,
      ...(boardById.get(String(s._id)) || {}),
    })),
  });
}));

// One staff member's ledger (admin).
router.get("/staff/:id/ledger", protect, adminOnly, h(async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid staff id" });
  const [balance, ledger] = await Promise.all([
    g.balanceOf(req.params.id),
    Ledger.find({ staff: req.params.id }).sort({ createdAt: -1 }).limit(500)
      .populate("createdBy", "name").lean(),
  ]);
  res.json({ balance, ledger });
}));

router.post("/adjust", protect, adminOnly, h(async (req, res) => {
  const { staffId, points, reason } = req.body;
  if (!isId(staffId)) return res.status(400).json({ message: "Choose a staff member" });
  try {
    res.status(201).json(await g.adjustPoints(staffId, points, reason, req.user._id));
  } catch (e) {
    throw new g.UserError(e.message);
  }
}));

// ── Targets ────────────────────────────────────────────────────────────────
function parseTargetBody(body) {
  const startDate = new Date(body.startDate);
  const endDate = new Date(body.endDate);
  if (isNaN(startDate) || isNaN(endDate)) throw new g.UserError("Start and end dates are required");
  if (endDate < startDate) throw new g.UserError("End date must be after start date");
  const targetAmount = Number(body.targetAmount);
  if (!(targetAmount > 0)) throw new g.UserError("Target amount must be greater than 0");
  if (!["order_value", "collection_value"].includes(body.metric)) throw new g.UserError("Choose what the target measures");

  const milestones = (Array.isArray(body.milestones) ? body.milestones : []).map((m, i) => {
    const percent = Number(m.percent);
    const bonusPoints = Math.floor(Number(m.bonusPoints));
    if (!(percent > 0 && percent <= 500)) throw new g.UserError(`Milestone ${i + 1}: percent must be between 1 and 500`);
    if (!(bonusPoints >= 0)) throw new g.UserError(`Milestone ${i + 1}: bonus points must be 0 or more`);
    let dueDate = null;
    if (m.dueDate) {
      dueDate = new Date(m.dueDate);
      if (isNaN(dueDate)) throw new g.UserError(`Milestone ${i + 1}: invalid due date`);
      if (dueDate < startDate || dueDate > new Date(+endDate + 86399999)) {
        throw new g.UserError(`Milestone ${i + 1}: due date must be inside the target period`);
      }
    }
    return { ...(isId(m._id) ? { _id: m._id } : {}), label: String(m.label || "").slice(0, 60), percent, bonusPoints, dueDate };
  });
  return {
    metric: body.metric,
    title: String(body.title || "").slice(0, 100),
    startDate, endDate, targetAmount, milestones,
    notes: String(body.notes || "").slice(0, 500),
  };
}

async function milestoneAwarded(targetId) {
  const booked = await g.bookedSums({ type: "milestone", sourceKey: { $regex: `^milestone:${targetId}:` } });
  return [...booked.values()].some((b) => b.points > 0);
}

// List with live progress (doubles as the target-vs-achieved report).
router.get("/targets", protect, adminOnly, h(async (req, res) => {
  await g.ensureFresh();
  const settings = await Settings.get();
  const q = {};
  if (req.query.status) q.status = req.query.status;
  if (isId(req.query.staff)) q.staff = req.query.staff;
  if (req.query.from) q.endDate = { $gte: new Date(req.query.from) };
  if (req.query.to) q.startDate = { $lte: new Date(req.query.to) };
  const targets = await Target.find(q).sort({ startDate: -1 }).limit(300).populate("staff", "name");
  const booked = await g.bookedSums({ type: "milestone" });
  const bookedByKey = new Map([...booked].map(([k, v]) => [k, v.points]));
  const out = [];
  for (const t of targets) out.push(await g.targetProgress(settings, t, bookedByKey));
  res.json(out);
}));

router.post("/targets", protect, adminOnly, h(async (req, res) => {
  const staffIds = Array.isArray(req.body.staffIds) ? req.body.staffIds : [req.body.staffId];
  if (!staffIds.length || !staffIds.every(isId)) throw new g.UserError("Choose at least one staff member");
  const valid = await User.countDocuments({ _id: { $in: staffIds }, role: "staff" });
  if (valid !== staffIds.length) throw new g.UserError("Targets can only be set for staff members");
  const data = parseTargetBody(req.body);
  const created = await Target.insertMany(
    staffIds.map((staff) => ({ ...data, staff, createdBy: req.user._id })),
  );
  await g.syncPoints();
  res.status(201).json(created);
}));

router.put("/targets/:id", protect, adminOnly, h(async (req, res) => {
  const t = await Target.findById(req.params.id);
  if (!t) return res.status(404).json({ message: "Target not found" });
  if (t.status === "closed") throw new g.UserError("Closed targets cannot be edited");
  if (await milestoneAwarded(t._id)) {
    // Once points are earned the rules are frozen, so nobody loses points to an edit.
    t.title = String(req.body.title ?? t.title).slice(0, 100);
    t.notes = String(req.body.notes ?? t.notes).slice(0, 500);
    await t.save();
    return res.json({ ...t.toObject(), warning: "A milestone is already earned, so only the title and notes were updated. Close this target and create a new one to change amounts." });
  }
  Object.assign(t, parseTargetBody({ ...t.toObject(), ...req.body }));
  await t.save();
  await g.syncPoints();
  res.json(t);
}));

// Raise a completed target. Reached milestones keep their rupee amount (their
// percent is rescaled), so no earned bonus is reversed.
router.post("/targets/:id/increase", protect, adminOnly, h(async (req, res) => {
  if (!isId(req.params.id)) throw new g.UserError("Invalid id");
  const t = await Target.findById(req.params.id);
  if (!t) return res.status(404).json({ message: "Target not found" });
  if (t.status !== "active") throw new g.UserError("Reopen the target before increasing it");
  const amount = Number(req.body.targetAmount);
  if (!(amount > t.targetAmount)) throw new g.UserError("New amount must be more than the current target");
  const bonusPoints = Math.floor(Number(req.body.bonusPoints || 0));
  if (!(bonusPoints >= 0)) throw new g.UserError("Bonus points must be 0 or more");

  await g.syncPoints(); // book what is earned against the old amount first
  const progress = await g.targetProgress(await Settings.get(), t);
  if (progress.achieved < t.targetAmount) throw new g.UserError("Only a completed target can be increased");

  for (const p of progress.milestones) {
    if (!p.reached) continue; // unreached milestones scale up with the new amount
    const m = t.milestones.id(p._id);
    const percent = (p.amount * 100) / amount;
    if (percent < 1) throw new g.UserError("That increase is too large. Create a new target instead");
    m.label = p.label;
    m.percent = percent;
  }
  t.milestones.push({ label: "Increased target achieved", percent: 100, bonusPoints });
  t.targetAmount = amount;
  await t.save();
  await g.syncPoints();
  res.json(t);
}));

router.post("/targets/:id/close", protect, adminOnly, h(async (req, res) => {
  await g.syncPoints(); // book final milestone state before freezing
  const t = await Target.findByIdAndUpdate(req.params.id, { status: "closed" }, { new: true });
  if (!t) return res.status(404).json({ message: "Target not found" });
  res.json(t);
}));

router.post("/targets/:id/reopen", protect, adminOnly, h(async (req, res) => {
  const t = await Target.findByIdAndUpdate(req.params.id, { status: "active" }, { new: true });
  if (!t) return res.status(404).json({ message: "Target not found" });
  await g.syncPoints();
  res.json(t);
}));

router.delete("/targets/:id", protect, adminOnly, h(async (req, res) => {
  if (!isId(req.params.id)) throw new g.UserError("Invalid id");
  if (await milestoneAwarded(req.params.id)) {
    throw new g.UserError("A milestone bonus was already given on this target. Close it instead of deleting.");
  }
  await Target.findByIdAndDelete(req.params.id);
  res.json({ message: "Target deleted" });
}));

// ── Rewards catalog ───────────────────────────────────────────────────────
// Create/edit accept multipart/form-data: text fields + up to 6 `photos`.
// Photos are stored on this server in uploads/rewards and served via /uploads.
const REWARD_DIR = path.join("uploads", "rewards");
const MAX_PHOTOS = 6;
const IMAGE_EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif" };

const rewardUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(REWARD_DIR, { recursive: true });
      cb(null, REWARD_DIR);
    },
    // Random name + extension from the verified MIME type (never trust the original name).
    filename: (req, file, cb) => cb(null, `rw_${Date.now()}_${crypto.randomBytes(6).toString("hex")}${IMAGE_EXT[file.mimetype]}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_PHOTOS },
  fileFilter: (req, file, cb) => {
    if (IMAGE_EXT[file.mimetype]) cb(null, true);
    else cb(new g.UserError("Photos must be JPG, PNG, WEBP or GIF"));
  },
});

// Runs multer and turns its errors into friendly 400s.
const withPhotos = (req, res, next) =>
  rewardUpload.array("photos", MAX_PHOTOS)(req, res, (err) => {
    if (!err) return next();
    const msg = err.code === "LIMIT_FILE_SIZE" ? "Each photo must be 5 MB or smaller"
      : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE" ? `You can upload at most ${MAX_PHOTOS} photos`
      : err.message;
    res.status(400).json({ message: msg });
  });

const toPublicPath = (f) => f.path.split(path.sep).join("/");
const removeFiles = (paths) => {
  for (const p of paths) {
    // Only ever delete files inside uploads/rewards.
    const abs = path.resolve(p);
    if (abs.startsWith(path.resolve(REWARD_DIR) + path.sep)) fs.promises.unlink(abs).catch(() => {});
  }
};

const parseBool = (v) => v === true || v === "true" || v === "1" || v === 1;
// Multipart forms send line breaks as \r\n; store plain \n.
const text = (v) => String(v).replace(/\r\n?/g, "\n").trim();
const rewardFields = (b) => {
  const out = {};
  if (b.name !== undefined) out.name = text(b.name);
  if (b.description !== undefined) out.description = text(b.description);
  if (b.details !== undefined) out.details = text(b.details);
  if (b.terms !== undefined) out.terms = text(b.terms);
  if (b.type !== undefined) out.type = b.type;
  if (b.pointsCost !== undefined) out.pointsCost = Math.floor(Number(b.pointsCost));
  if (b.cashValue !== undefined) out.cashValue = Number(b.cashValue) || 0;
  if (b.stock !== undefined) out.stock = b.stock === "" || b.stock === null || b.stock === "null" ? null : Math.floor(Number(b.stock));
  if (b.active !== undefined) out.active = parseBool(b.active);
  return out;
};

router.get("/rewards", protect, adminOnly, h(async (req, res) => {
  res.json(await Reward.find().sort({ active: -1, pointsCost: 1 }));
}));

router.post("/rewards", protect, adminOnly, withPhotos, async (req, res, next) => {
  const uploaded = (req.files || []).map(toPublicPath);
  try {
    const data = rewardFields(req.body || {});
    if (data.type === "cash" && !(data.cashValue > 0)) throw new g.UserError("Cash rewards need a rupee amount");
    data.images = uploaded;
    res.status(201).json(await Reward.create(data));
  } catch (err) {
    removeFiles(uploaded);
    h(() => { throw err; })(req, res, next);
  }
});

// Optional field `keepImages`: JSON array of the existing photo paths to keep,
// in display order (first = cover). Photos left out are deleted from disk.
// New uploads are appended after the kept ones.
router.put("/rewards/:id", protect, adminOnly, withPhotos, async (req, res, next) => {
  const uploaded = (req.files || []).map(toPublicPath);
  try {
    const r = await Reward.findById(req.params.id);
    if (!r) {
      removeFiles(uploaded);
      return res.status(404).json({ message: "Reward not found" });
    }
    const body = req.body || {};
    let keep = r.images;
    if (body.keepImages !== undefined) {
      let asked;
      try { asked = JSON.parse(body.keepImages); } catch { throw new g.UserError("Invalid keepImages"); }
      if (!Array.isArray(asked)) throw new g.UserError("Invalid keepImages");
      keep = asked.filter((p) => r.images.includes(p)); // can only keep its own photos
    }
    const images = [...keep, ...uploaded];
    if (images.length > MAX_PHOTOS) throw new g.UserError(`A reward can have at most ${MAX_PHOTOS} photos`);
    const data = rewardFields(body);
    const type = data.type ?? r.type;
    const cashValue = data.cashValue ?? r.cashValue;
    if (type === "cash" && !(cashValue > 0)) throw new g.UserError("Cash rewards need a rupee amount");

    const removed = r.images.filter((p) => !images.includes(p));
    Object.assign(r, data, { images });
    await r.save();
    removeFiles(removed);
    res.json(r);
  } catch (err) {
    removeFiles(uploaded);
    h(() => { throw err; })(req, res, next);
  }
});

// ── Redemptions (admin) ───────────────────────────────────────────────────
router.get("/redemptions", protect, adminOnly, h(async (req, res) => {
  const q = {};
  if (req.query.status) q.status = req.query.status;
  res.json(await Redemption.find(q).sort({ createdAt: -1 }).limit(500).populate("decidedBy", "name").lean());
}));

router.post("/redemptions/:id/:action", protect, adminOnly, h(async (req, res) => {
  res.json(await g.decideRedemption(req.params.id, req.params.action, req.user, req.body || {}));
}));

module.exports = router;
