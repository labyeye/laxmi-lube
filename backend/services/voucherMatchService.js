// Matches rows of the accounts voucher Excel to collections already entered by staff.
const XLSX = require("xlsx");

// ponytail: staff entry date vs voucher date may differ by this many days; tune if needed
const DATE_WINDOW_DAYS = 7;
const DAY = 86400000;

const norm = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const paise = (n) => Math.round(Number(n) * 100);

// Excel date cell (serial number) or "dd-mm-yyyy" text -> UTC midnight ms
function parseDate(v) {
  if (typeof v === "number") return Math.round(v - 25569) * DAY;
  const m = String(v ?? "").trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : null;
}

function parseSheet(buffer) {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  if (rows.length && !("VoucherNo" in rows[0] && "Amount" in rows[0]))
    throw new Error("Excel must have the columns VoucherNo, VoucherDate, PartyName, PaymentMethod, Amount, GLCodeGroup, Remark1");

  return rows.map((r) => {
    const against = String(r.Remark1).match(/Against\s*=\s*(.+)/i);
    return {
      voucherNo: String(r.VoucherNo).trim(),
      date: parseDate(r.VoucherDate),
      party: String(r.PartyName).trim(),
      isCash: /CASH/i.test(r.PaymentMethod),
      amount: Number(r.Amount),
      group: String(r.GLCodeGroup).trim(),
      // "*A3898,*A4055" -> ["A3898", "A4055"]
      billNumbers: against ? against[1].split(",").map(norm).filter(Boolean) : [],
    };
  });
}

// candidates: unverified collections [{ _id, amountCollected, paymentMode, collectedOn, bill: { billNumber, retailer } }]
// `used` holds ids already claimed by earlier rows.
function matchRow(row, candidates, used) {
  let list = candidates.filter((c) => {
    if (!c.bill || used.has(String(c._id))) return false;
    if ((c.paymentMode === "Cash") !== row.isCash) return false;
    // Cheques clear days after collection, so the voucher date is not compared for them
    if (c.paymentMode !== "cheque" && Math.abs(new Date(c.collectedOn).getTime() - row.date) > DATE_WINDOW_DAYS * DAY) return false;
    return row.billNumbers.length
      ? row.billNumbers.includes(norm(c.bill.billNumber))
      : norm(c.bill.retailer) === norm(row.party);
  });
  // Same bill number can exist for different retailers: prefer the named party
  const sameParty = list.filter((c) => norm(c.bill.retailer) === norm(row.party));
  if (sameParty.length) list = sameParty;

  if (!list.length) return { matched: [], reason: "No unverified staff entry found" };

  const total = list.reduce((s, c) => s + paise(c.amountCollected), 0);
  // With bill numbers, all entries on those bills together may make up the voucher
  if (row.billNumbers.length && total === paise(row.amount)) return { matched: list };

  const single = list
    .filter((c) => paise(c.amountCollected) === paise(row.amount))
    .sort((a, b) => Math.abs(new Date(a.collectedOn) - row.date) - Math.abs(new Date(b.collectedOn) - row.date))[0];
  if (single) return { matched: [single] };

  // Staff combined several bills into one payment (one paymentGroupId) while the voucher
  // is a single amount: take the whole group if its total equals the voucher.
  const groups = {};
  list.forEach((c) => c.paymentGroupId && (groups[c.paymentGroupId] ||= []).push(c));
  const grp = Object.values(groups).find((g) => g.reduce((s, c) => s + paise(c.amountCollected), 0) === paise(row.amount));
  if (grp) return { matched: grp };

  // Otherwise: some of this party's entries (nearest date first) add up to the voucher amount
  const pool = list
    .slice()
    .sort((a, b) => Math.abs(new Date(a.collectedOn) - row.date) - Math.abs(new Date(b.collectedOn) - row.date))
    .slice(0, 12);
  const target = paise(row.amount);
  const pick = (i, left, chosen) => {
    if (left === 0) return chosen;
    if (left < 0 || i >= pool.length) return null;
    return pick(i + 1, left - paise(pool[i].amountCollected), [...chosen, pool[i]]) || pick(i + 1, left, chosen);
  };
  const subset = pick(0, target, []);
  if (subset && subset.length) return { matched: subset };

  return { matched: [], reason: `Amount mismatch: staff entries total ${total / 100}` };
}

module.exports = { parseSheet, matchRow, norm };
