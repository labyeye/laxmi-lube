// Run: node services/voucherMatchService.test.js
const assert = require("assert");
const XLSX = require("xlsx");
const { parseSheet, matchRow } = require("./voucherMatchService");

const ws = XLSX.utils.json_to_sheet([
  { VoucherNo: "605550", VoucherDate: "04-04-2026", PartyName: "BANDHU ENTERPRISES", PaymentMethod: "CASH-IN-HAND", Amount: 20000, GLCodeGroup: "SUNDRY DEBTORS (AMARON)", Remark1: "Against = *A3898,*A4055" },
]);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws);
const [row] = parseSheet(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
assert.deepStrictEqual(row.billNumbers, ["A3898", "A4055"]);
assert.strictEqual(row.date, Date.UTC(2026, 3, 4));

const c = (id, billNumber, amountCollected, paymentMode = "Cash") => ({
  _id: id, amountCollected, paymentMode, collectedOn: "2026-04-03",
  bill: { billNumber, retailer: "Bandhu Enterprises" },
});
const used = new Set();
assert.strictEqual(matchRow(row, [c(1, "*A3898", 12000), c(2, "A4055", 8000)], used).matched.length, 2);
assert.strictEqual(matchRow(row, [c(1, "A3898", 12000)], used).matched.length, 0); // short amount
assert.strictEqual(matchRow(row, [c(1, "A3898", 20000, "upi")], used).matched.length, 0); // bank != cash
assert.strictEqual(matchRow(row, [c(1, "A3898", 20000)], new Set(["1"])).matched.length, 0); // already used
// combined payment: no bill numbers in voucher, staff entered 2 bills (same group) = 5000
const noBills = { ...row, billNumbers: [], amount: 5000, party: "Bandhu Enterprises" };
const g = (id, bn, amt) => ({ ...c(id, bn, amt), paymentGroupId: "G1" });
assert.strictEqual(matchRow(noBills, [g(1, "A1", 3000), g(2, "A2", 2000)], new Set()).matched.length, 2);
assert.strictEqual(matchRow(noBills, [c(1, "A1", 3000), c(2, "A2", 2000), c(3, "A3", 900)], new Set()).matched.length, 2);
// cheque: voucher date far from collection date still matches; UPI does not
const far = (mode) => ({ ...c(1, "A3898", 20000, mode), collectedOn: "2026-03-20" });
const bankRow = { ...row, isCash: false };
assert.strictEqual(matchRow(bankRow, [far("cheque")], new Set()).matched.length, 1);
assert.strictEqual(matchRow(bankRow, [far("upi")], new Set()).matched.length, 0);
const chq = { ...far("cheque"), paymentDetails: { chequeNumber: "123456" } };
assert.strictEqual(matchRow({ ...bankRow, chequeNo: "123456" }, [chq], new Set()).matched.length, 1);
assert.strictEqual(matchRow({ ...bankRow, chequeNo: "999999" }, [chq], new Set()).matched.length, 0);
// voucher names only one bill, staff combined 2 bills (same group) = 5000
const one = { ...row, billNumbers: ["A1"], amount: 5000 };
assert.strictEqual(matchRow(one, [g(1, "A1", 4370), g(2, "A2", 630)], new Set()).matched.length, 2);
// cash: date is checked
assert.strictEqual(matchRow(row, [{ ...c(1, "A3898", 20000), collectedOn: "2026-03-01" }], new Set()).matched.length, 0);
const why = (r, list) => matchRow(r, list, new Set()).reason;
assert.strictEqual(why(row, [{ ...c(1, "A3898", 20000), collectedOn: "2026-03-01" }]), "Date not matched");
assert.strictEqual(why(row, [c(1, "Z9", 100)]), "Bill not matched");
assert.strictEqual(why(row, []), "No entry found");
const { buildIndex, referredEntries } = require("./voucherMatchService");
const all = [c(1, "A3898", 100), c(2, "Z9", 50), { ...c(3, "Q1", 5), bill: { billNumber: "Q1", retailer: "Other" } }];
const related = buildIndex(all)(row);
assert.deepStrictEqual(related.map((x) => x._id), [1, 2]);
assert.deepStrictEqual(referredEntries(row, related).map((x) => x._id), [1]);
console.log("ok");
