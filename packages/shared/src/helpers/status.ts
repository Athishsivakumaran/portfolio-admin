import type { BillStatus, InvoiceStatus } from "../types";

function todayISO(): string {
  return new Date().toISOString().split("T")[0];
}

function daysDiff(fromDate: string, toDate: string = todayISO()): number {
  const from = new Date(fromDate).getTime();
  const to = new Date(toDate).getTime();
  return Math.floor((to - from) / (1000 * 60 * 60 * 24));
}

export function calculateInvoiceStatus(
  totalAmount: number,
  receivedAmount: number,
  dueDate: string | undefined,
  currentStatus: InvoiceStatus,
  creditedAmount = 0,
): InvoiceStatus {
  if (currentStatus === "Draft") return "Draft";
  const effective = receivedAmount + creditedAmount;
  if (effective >= totalAmount && totalAmount > 0) return "Paid";
  if (effective > 0) return "Partial";
  if (dueDate && daysDiff(dueDate) > 0) return "Overdue";
  return "Pending";
}

export function calculateBillStatus(
  totalAmount: number,
  paidAmount: number,
  dueDate: string | undefined,
): BillStatus {
  if (paidAmount >= totalAmount && totalAmount > 0) return "Paid";
  if (paidAmount > 0) return "Partial";
  if (dueDate && daysDiff(dueDate) > 0) return "Overdue";
  return "Pending";
}
