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
      chequeNo: norm(r.ChequeNo ?? r.ChequeNumber ?? r.ChqNo),
      billNumbers: against ? against[1].split(",").map(norm).filter(Boolean) : [],
    };
  });
}

// candidates: unverified collections [{ _id, amountCollected, paymentMode, collectedOn, paymentGroupId, paymentDetails, bill: { billNumber, retailer } }]
// `used` holds ids already claimed by earlier rows.
// Cash / UPI / bank: voucher date must be within DATE_WINDOW_DAYS of the staff entry.
// Cheque: no date check (it clears days later); party + amount (+ cheque number if the Excel has one) must match.
function findMatch(row, candidates, used, ignoreDate) {
  const base = candidates.filter((c) => {
    if (!c.bill || used.has(String(c._id))) return false;
    if ((c.paymentMode === "Cash") !== row.isCash) return false;
    if (c.paymentMode === "cheque") {
      const no = norm(c.paymentDetails?.chequeNumber);
      return !row.chequeNo || (no && row.chequeNo.includes(no));
    }
    return ignoreDate || Math.abs(new Date(c.collectedOn).getTime() - row.date) <= DATE_WINDOW_DAYS * DAY;
  });
  const dist = (c) => Math.abs(new Date(c.collectedOn) - row.date);
  const sum = (l) => l.reduce((s, c) => s + paise(c.amountCollected), 0);
  const target = paise(row.amount);

  // Entries of the named party (same bill number can exist for different retailers)
  const party = base.filter((c) => norm(c.bill.retailer) === norm(row.party));
  // Entries on the bills named in the voucher
  let named = base.filter((c) => row.billNumbers.includes(norm(c.bill.billNumber)));
  const namedParty = named.filter((c) => norm(c.bill.retailer) === norm(row.party));
  if (namedParty.length) named = namedParty;

  // 1. All entries on the named bills make up the voucher
  if (named.length && sum(named) === target) return { matched: named };

  // 2. Staff combined several bills into one payment (same paymentGroupId): take the whole
  //    group, even if the voucher names only one of them
  const groups = {};
  (row.billNumbers.length ? party : base.filter((c) => party.includes(c))).forEach(
    (c) => c.paymentGroupId && (groups[c.paymentGroupId] ||= []).push(c),
  );
  const grp = Object.values(groups).find((g) => sum(g) === target);
  if (grp) return { matched: grp };

  // 3. A single entry with exactly the voucher amount
  const pool0 = named.length ? named : party;
  const single = pool0.filter((c) => paise(c.amountCollected) === target).sort((a, b) => dist(a) - dist(b))[0];
  if (single) return { matched: [single] };

  // 4. Some of the party's entries (nearest date first) add up to the voucher amount
  const pool = party.slice().sort((a, b) => dist(a) - dist(b)).slice(0, 12);
  const pick = (i, left, chosen) => {
    if (left === 0) return chosen;
    if (left < 0 || i >= pool.length) return null;
    return pick(i + 1, left - paise(pool[i].amountCollected), [...chosen, pool[i]]) || pick(i + 1, left, chosen);
  };
  const subset = pick(0, target, []);
  if (subset && subset.length) return { matched: subset };

  return { matched: [], total: sum(pool0) / 100 };
}

// Same as findMatch, plus the reason shown to the admin when nothing matches
function matchRow(row, candidates, used) {
  const { matched, total } = findMatch(row, candidates, used);
  if (matched.length) return { matched };

  if (findMatch(row, candidates, used, true).matched.length) return { matched, reason: "Date not matched" };

  const open = candidates.filter((c) => c.bill && !used.has(String(c._id)) && (c.paymentMode === "Cash") === row.isCash);
  const onBill = open.some((c) => row.billNumbers.includes(norm(c.bill.billNumber)));
  const ofParty = open.some((c) => norm(c.bill.retailer) === norm(row.party));
  if (row.billNumbers.length && !onBill && ofParty) return { matched, reason: "Bill not matched" };
  return { matched, reason: total ? `No entry found for this amount (staff entries total ${total})` : "No entry found" };
}

// Hash index (party -> entries, bill number -> entries), built once, so each Excel row
// looks only at its own few entries instead of scanning all of them: O(N + rows*k).
function buildIndex(candidates) {
  const byParty = new Map();
  const byBill = new Map();
  const add = (map, key, c) => (map.has(key) ? map.get(key).push(c) : map.set(key, [c]));
  candidates.forEach((c) => {
    if (!c.bill) return;
    add(byParty, norm(c.bill.retailer), c);
    add(byBill, norm(c.bill.billNumber), c);
  });
  return (row) => [
    ...new Set([
      ...(byParty.get(norm(row.party)) || []),
      ...row.billNumbers.flatMap((b) => byBill.get(b) || []),
    ]),
  ];
}

// Staff entries an unmatched voucher refers to (marked not_verified): the named bills,
// or the party's entries when the voucher names no bill
function referredEntries(row, related) {
  const same = related.filter((c) => (c.paymentMode === "Cash") === row.isCash);
  if (!row.billNumbers.length) return same;
  const named = same.filter((c) => row.billNumbers.includes(norm(c.bill.billNumber)));
  const ofParty = named.filter((c) => norm(c.bill.retailer) === norm(row.party));
  return ofParty.length ? ofParty : named;
}

module.exports = { parseSheet, matchRow, buildIndex, referredEntries, norm };
