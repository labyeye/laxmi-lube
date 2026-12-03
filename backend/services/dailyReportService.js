// Daily WhatsApp report to the admin: today's collection, amount still due,
// and what each employee collected, with a PDF attached.
//
// .env
//   DAILY_REPORT_ENABLED=true     turns the automatic send on (off by default)
//   DAILY_REPORT_TIME=20:00       24-hour, India time
//   DAILY_REPORT_NAME=Sir         the name in "Report for ..."
//   DAILY_REPORT_PARAMS=name,date,upi,cheque,cash,total
//       order of the {{1}}, {{2}}... variables in the Meta template
//   DAILY_REPORT_TEMPLATE=daily_collection_report
//   ADMIN_WHATSAPP_PHONE          10-digit receiver
const PDFDocument = require("pdfkit");
const Bill = require("../models/Bill");
const Collection = require("../models/Collection");
const DailyReportLog = require("../models/DailyReportLog");
require("../models/User");
const { sendDailyReportTemplate } = require("./whatsappService");

const IST_MS = 5.5 * 60 * 60 * 1000;
const MODES = ["Cash", "upi", "cheque", "bank_transfer"];
const MAX_ATTEMPTS = 3;

const istNow = (now = new Date()) => new Date(now.getTime() + IST_MS).toISOString();
const dayKey = (now) => istNow(now).slice(0, 10);
const showDate = (day) => day.split("-").reverse().join("/");
const money = (n) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

async function buildReport(day = dayKey()) {
  const start = new Date(`${day}T00:00:00+05:30`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  const [collections, due] = await Promise.all([
    Collection.find({ collectedOn: { $gte: start, $lt: end } })
      .populate("collectedBy", "name")
      .lean(),
    Bill.aggregate([{ $group: { _id: null, total: { $sum: "$dueAmount" } } }]),
  ]);

  const empty = () => ({ Cash: 0, upi: 0, cheque: 0, bank_transfer: 0, total: 0, count: 0 });
  const totals = empty();
  const staff = new Map();
  for (const c of collections) {
    const id = String(c.collectedBy?._id || "unknown");
    if (!staff.has(id)) staff.set(id, { name: c.collectedBy?.name || "Unknown", ...empty() });
    for (const row of [totals, staff.get(id)]) {
      if (MODES.includes(c.paymentMode)) row[c.paymentMode] += c.amountCollected;
      row.total += c.amountCollected;
      row.count += 1;
    }
  }

  return {
    day,
    totals,
    totalDue: due[0]?.total || 0,
    staff: [...staff.values()].sort((a, b) => b.total - a.total),
  };
}

function reportPDF(report) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Built-in PDF fonts have no rupee sign, so amounts are labelled "Rs."
    doc.font("Helvetica-Bold").fontSize(16).text("Laxmi Lube Private Limited");
    doc.font("Helvetica").fontSize(11).text(`Daily collection report, ${showDate(report.day)}`);
    doc.moveDown();
    doc.font("Helvetica-Bold").fontSize(12);
    doc.text(`Total collected today: Rs. ${money(report.totals.total)} (${report.totals.count} collections)`);
    doc.text(`Total still due on all bills: Rs. ${money(report.totalDue)}`);
    doc.moveDown();

    const widths = [135, 70, 70, 70, 80, 90];
    let y = doc.y;
    const line = (cells, bold) => {
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9);
      const height = Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: widths[i] - 6 }))) + 8;
      if (y + height > doc.page.height - 50) {
        doc.addPage();
        y = 40;
      }
      let x = 40;
      cells.forEach((t, i) => {
        doc.text(t, x, y, { width: widths[i] - 6, align: i ? "right" : "left" });
        x += widths[i];
      });
      y += height;
      doc.moveTo(40, y - 4).lineTo(555, y - 4).lineWidth(0.5).strokeColor("#cccccc").stroke();
    };
    const cells = (name, r) => [name, money(r.Cash), money(r.upi), money(r.cheque), money(r.bank_transfer), money(r.total)];

    line(["Employee", "Cash", "UPI", "Cheque", "Bank transfer", "Total"], true);
    report.staff.forEach((s) => line(cells(s.name, s)));
    if (!report.staff.length) line(["No collections today", "", "", "", "", ""]);
    else line(cells("Total", report.totals), true);

    doc.end();
  });
}

function templateValues(report) {
  const t = report.totals;
  const available = {
    name: process.env.DAILY_REPORT_NAME || "Sir",
    date: showDate(report.day),
    upi: money(t.upi),
    cheque: money(t.cheque),
    cash: money(t.Cash),
    bank: money(t.bank_transfer),
    total: money(t.total),
    due: money(report.totalDue),
  };
  const order = (process.env.DAILY_REPORT_PARAMS || "name,date,upi,cheque,cash,total")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const unknown = order.filter((k) => !(k in available));
  if (unknown.length) throw new Error(`Unknown DAILY_REPORT_PARAMS: ${unknown.join(", ")}`);
  return order.map((k) => available[k]);
}

async function sendDailyReport(day = dayKey()) {
  const phone = process.env.ADMIN_WHATSAPP_PHONE;
  if (!phone) throw new Error("ADMIN_WHATSAPP_PHONE is not set");
  const report = await buildReport(day);
  const pdf = await reportPDF(report);
  try {
    await sendDailyReportTemplate(phone, pdf, `collection-report-${day}.pdf`, templateValues(report));
  } catch (e) {
    // Keep Meta's own explanation, e.g. wrong number of template variables.
    const meta = e.response?.data?.error;
    if (meta) throw new Error(`WhatsApp ${meta.code}: ${meta.error_data?.details || meta.message}`);
    throw e;
  }
  return report;
}

// Sends today's report once, after the set time. Failed sends are retried.
async function runIfDue(now = new Date()) {
  if (istNow(now).slice(11, 16) < (process.env.DAILY_REPORT_TIME || "20:00")) return false;
  const day = dayKey(now);
  const log = await DailyReportLog.findOneAndUpdate(
    { day },
    { $setOnInsert: { day } },
    { upsert: true, new: true },
  );
  if (log.sentAt || log.attempts >= MAX_ATTEMPTS) return false;
  // Claim this attempt, so two server processes cannot both send it.
  const claimed = await DailyReportLog.updateOne(
    {
      _id: log._id,
      sentAt: null,
      attempts: { $lt: MAX_ATTEMPTS },
      $or: [{ lockedUntil: null }, { lockedUntil: { $lt: new Date() } }],
    },
    { $inc: { attempts: 1 }, $set: { lockedUntil: new Date(Date.now() + 5 * 60 * 1000) } },
  );
  if (!claimed.modifiedCount) return false;
  try {
    await sendDailyReport(day);
    await DailyReportLog.updateOne({ _id: log._id }, { sentAt: new Date(), lastError: "", lockedUntil: null });
    return true;
  } catch (e) {
    await DailyReportLog.updateOne({ _id: log._id }, { lastError: e.message, lockedUntil: null });
    throw e;
  }
}

function startDailyReportScheduler() {
  if (process.env.DAILY_REPORT_ENABLED !== "true") {
    console.log("[daily-report] automatic send is off (set DAILY_REPORT_ENABLED=true)");
    return;
  }
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      if (await runIfDue()) console.log("[daily-report] sent");
    } catch (e) {
      console.error("[daily-report] failed:", e.message);
    } finally {
      busy = false;
    }
  }, 5 * 60 * 1000);
}

module.exports = {
  buildReport,
  reportPDF,
  templateValues,
  sendDailyReport,
  runIfDue,
  startDailyReportScheduler,
};
