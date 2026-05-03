import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateBillGST,
  calculateBillStatus,
  calculateInvoiceStatus,
  calculateInvoiceTotals,
  getFiscalYear,
} from "../src";

test("getFiscalYear returns April-March fiscal years", () => {
  assert.equal(getFiscalYear("2026-04-01"), "2026-2027");
  assert.equal(getFiscalYear("2026-03-31"), "2025-2026");
});

test("calculateInvoiceTotals splits intrastate GST into CGST and SGST", () => {
  const totals = calculateInvoiceTotals(
    [{ quantity: 2, rate: 1000, discount_percent: 10, gst_rate: 18 }],
    "Tamil Nadu",
    "Tamil Nadu",
  );

  assert.equal(totals.gst_type, "CGST+SGST");
  assert.equal(totals.taxable_amount, 1800);
  assert.equal(totals.cgst_amount, 162);
  assert.equal(totals.sgst_amount, 162);
  assert.equal(totals.igst_amount, 0);
  assert.equal(totals.total_amount, 2124);
});

test("calculateBillGST keeps IGST separate for interstate bills", () => {
  const totals = calculateBillGST(1000, 18, "IGST");

  assert.deepEqual(totals, {
    cgst: 0,
    sgst: 0,
    igst: 180,
    total: 180,
    grandTotal: 1180,
  });
});

test("calculateInvoiceStatus respects draft, overdue, partial, and paid transitions", () => {
  assert.equal(calculateInvoiceStatus(1000, 0, "2026-12-31", "Draft"), "Draft");
  assert.equal(calculateInvoiceStatus(1000, 0, "2020-01-01", "Pending"), "Overdue");
  assert.equal(calculateInvoiceStatus(1000, 300, "2026-12-31", "Pending"), "Partial");
  assert.equal(calculateInvoiceStatus(1000, 800, "2026-12-31", "Pending", 200), "Paid");
});

test("calculateBillStatus reflects bill payment progress", () => {
  assert.equal(calculateBillStatus(1000, 0, "2020-01-01"), "Overdue");
  assert.equal(calculateBillStatus(1000, 400, "2026-12-31"), "Partial");
  assert.equal(calculateBillStatus(1000, 1000, "2026-12-31"), "Paid");
});
