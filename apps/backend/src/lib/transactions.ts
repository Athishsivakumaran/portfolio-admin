import { calculateBillGST, calculateInvoiceTotals, calculateInvoiceStatus, calculateBillStatus, getFiscalYear, type NewBillForm, type NewCreditNoteForm, type NewInvoiceForm, type NewPaymentForm, type NewReceiptForm } from "@profitkeeper/shared";
import type { FastifyInstance } from "fastify";
import type { PoolClient } from "pg";
import { AppError } from "./errors";
import { withTransaction } from "./db";

type ReceiptPatch = {
  date?: string;
  payment_mode?: string;
  reference_number?: string | null;
  narration?: string | null;
  amount?: number;
  tds_amount?: number;
};

type PaymentPatch = ReceiptPatch;

function computeDefaultGstRate(lineItems: { gst_rate?: number }[]): number | null {
  const counts = new Map<number, number>();
  for (const lineItem of lineItems) {
    if (lineItem.gst_rate == null) continue;
    counts.set(lineItem.gst_rate, (counts.get(lineItem.gst_rate) ?? 0) + 1);
  }

  let best: number | null = null;
  let bestCount = 0;
  for (const [rate, count] of counts) {
    if (count > bestCount) {
      best = rate;
      bestCount = count;
    }
  }

  return best;
}

async function getNextNumber(client: PoolClient, companyId: string, type: string, fiscalYear: string) {
  const result = await client.query<{ next_number: string }>(
    "select get_next_number($1, $2, $3) as next_number",
    [companyId, type, fiscalYear],
  );
  const next = result.rows[0]?.next_number;
  if (!next) {
    throw new AppError(500, "NUMBER_ALLOCATION_FAILED", `Could not allocate the next ${type} number.`);
  }
  return next;
}

async function insertInvoiceLineItems(client: PoolClient, invoiceId: string, lineItems: NewInvoiceForm["line_items"]) {
  for (const [index, lineItem] of lineItems.entries()) {
    await client.query(
      `
        insert into invoice_line_items (
          invoice_id,
          description,
          hsn_sac,
          unit,
          quantity,
          rate,
          discount_percent,
          amount,
          gst_rate,
          sort_order
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `,
      [
        invoiceId,
        lineItem.description,
        lineItem.hsn_sac ?? null,
        lineItem.unit ?? "NOS",
        lineItem.quantity,
        lineItem.rate,
        lineItem.discount_percent ?? 0,
        lineItem.quantity * lineItem.rate * (1 - (lineItem.discount_percent ?? 0) / 100),
        lineItem.gst_rate ?? 18,
        index,
      ],
    );
  }
}

async function insertCreditNoteLineItems(client: PoolClient, creditNoteId: string, lineItems: NewCreditNoteForm["line_items"]) {
  for (const [index, lineItem] of lineItems.entries()) {
    await client.query(
      `
        insert into credit_note_line_items (
          credit_note_id,
          description,
          hsn_sac,
          unit,
          quantity,
          rate,
          discount_percent,
          amount,
          gst_rate,
          sort_order
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `,
      [
        creditNoteId,
        lineItem.description,
        lineItem.hsn_sac ?? null,
        lineItem.unit ?? "NOS",
        lineItem.quantity,
        lineItem.rate,
        lineItem.discount_percent ?? 0,
        lineItem.quantity * lineItem.rate * (1 - (lineItem.discount_percent ?? 0) / 100),
        lineItem.gst_rate ?? 18,
        index,
      ],
    );
  }
}

export async function createBill(app: FastifyInstance, companyId: string, form: NewBillForm) {
  return withTransaction(app, async (client) => {
    const gst = calculateBillGST(form.taxable_amount, form.gst_rate, form.gst_type);
    const billNumber = await getNextNumber(client, companyId, "bill", getFiscalYear(form.date));
    const result = await client.query<{ id: string }>(
      `
        insert into bills (
          company_id,
          bill_number,
          date,
          due_date,
          vendor_id,
          vendor_name,
          vendor_gstin,
          gl_account,
          gst_type,
          gst_rate,
          taxable_amount,
          cgst_amount,
          sgst_amount,
          igst_amount,
          gst_amount,
          total_amount,
          paid_amount,
          status,
          notes
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 0, 'Pending', $17)
        returning id
      `,
      [
        companyId,
        billNumber,
        form.date,
        form.due_date ?? null,
        form.vendor_id ?? null,
        form.vendor_name,
        form.vendor_gstin ?? null,
        form.gl_account,
        form.gst_type,
        form.gst_rate,
        form.taxable_amount,
        gst.cgst,
        gst.sgst,
        gst.igst,
        gst.total,
        gst.grandTotal,
        form.notes ?? null,
      ],
    );
    return result.rows[0]?.id;
  });
}

export async function deleteBill(app: FastifyInstance, billId: string, companyId: string) {
  return withTransaction(app, async (client) => {
    const existingResult = await client.query(
      `
        select paid_amount
        from bills
        where id = $1 and company_id = $2
        for update
      `,
      [billId, companyId],
    );
    if (!existingResult.rowCount) {
      throw new AppError(404, "BILL_NOT_FOUND", "Bill not found.");
    }

    const paymentResult = await client.query<{ count: string }>(
      "select count(*) as count from payments where bill_id = $1 and company_id = $2",
      [billId, companyId],
    );
    const linkedPayments = Number(paymentResult.rows[0]?.count ?? 0);
    const paidAmount = Number(existingResult.rows[0].paid_amount ?? 0);

    if (paidAmount > 0 || linkedPayments > 0) {
      throw new AppError(
        409,
        "BILL_HAS_PAYMENTS",
        "Remove linked payments before deleting this bill.",
      );
    }

    const deleted = await client.query(
      "delete from bills where id = $1 and company_id = $2 returning id",
      [billId, companyId],
    );
    if (!deleted.rowCount) {
      throw new AppError(404, "BILL_NOT_FOUND", "Bill not found.");
    }
  });
}

export async function createReceipt(app: FastifyInstance, companyId: string, form: NewReceiptForm) {
  return withTransaction(app, async (client) => {
    const tds = form.tds_amount ?? 0;
    const net = form.amount - tds;
    const receiptNumber = await getNextNumber(client, companyId, "receipt", getFiscalYear(form.date));

    let invoiceNumber: string | null = null;
    let invoiceRow: Record<string, unknown> | null = null;
    if (form.receipt_type === "invoice" && form.invoice_id) {
      const invoiceResult = await client.query(
        `
          select invoice_number, received_amount, credited_amount, total_amount, due_date, status
          from invoices
          where id = $1 and company_id = $2
          for update
        `,
        [form.invoice_id, companyId],
      );
      if (!invoiceResult.rowCount) {
        throw new AppError(404, "INVOICE_NOT_FOUND", "The linked invoice could not be found.");
      }
      invoiceRow = invoiceResult.rows[0];
      invoiceNumber = ((invoiceRow ?? {}).invoice_number as string | null) ?? null;
    }

    const receiptResult = await client.query<{ id: string }>(
      `
        insert into receipts (
          company_id,
          receipt_number,
          date,
          customer_id,
          customer_name,
          receipt_type,
          invoice_id,
          invoice_number,
          narration,
          payment_mode,
          reference_number,
          amount,
          tds_amount,
          net_received
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        returning id
      `,
      [
        companyId,
        receiptNumber,
        form.date,
        form.customer_id ?? null,
        form.customer_name,
        form.receipt_type,
        form.receipt_type === "invoice" ? form.invoice_id ?? null : null,
        invoiceNumber,
        form.narration ?? null,
        form.payment_mode,
        form.reference_number ?? null,
        form.amount,
        tds,
        net,
      ],
    );

    if (form.receipt_type === "invoice" && form.invoice_id && invoiceRow) {
      const newReceived = Number(invoiceRow.received_amount ?? 0) + net;
      const newStatus = calculateInvoiceStatus(
        Number(invoiceRow.total_amount ?? 0),
        newReceived,
        (invoiceRow.due_date as string | undefined) ?? undefined,
        invoiceRow.status as "Draft" | "Pending" | "Partial" | "Paid" | "Overdue",
        Number(invoiceRow.credited_amount ?? 0),
      );
      await client.query(
        "update invoices set received_amount = $1, status = $2 where id = $3",
        [newReceived, newStatus, form.invoice_id],
      );
    }

    return receiptResult.rows[0]?.id;
  });
}

export async function updateReceipt(app: FastifyInstance, id: string, companyId: string, patch: ReceiptPatch) {
  return withTransaction(app, async (client) => {
    const existingResult = await client.query(
      "select * from receipts where id = $1 and company_id = $2 for update",
      [id, companyId],
    );
    if (!existingResult.rowCount) {
      throw new AppError(404, "RECEIPT_NOT_FOUND", "Receipt not found.");
    }
    const existing = existingResult.rows[0];

    const newAmount = patch.amount ?? Number(existing.amount ?? 0);
    const newTds = patch.tds_amount ?? Number(existing.tds_amount ?? 0);
    const newNet = newAmount - newTds;
    const oldNet = Number(existing.net_received ?? 0);

    await client.query(
      `
        update receipts
        set date = $1,
            payment_mode = $2,
            reference_number = $3,
            narration = $4,
            amount = $5,
            tds_amount = $6,
            net_received = $7
        where id = $8
      `,
      [
        patch.date ?? existing.date,
        patch.payment_mode ?? existing.payment_mode,
        patch.reference_number ?? existing.reference_number ?? null,
        patch.narration ?? existing.narration ?? null,
        newAmount,
        newTds,
        newNet,
        id,
      ],
    );

    if (existing.invoice_id && newNet !== oldNet) {
      const invoiceResult = await client.query(
        `
          select received_amount, credited_amount, total_amount, due_date, status
          from invoices
          where id = $1 and company_id = $2
          for update
        `,
        [existing.invoice_id, companyId],
      );
      if (invoiceResult.rowCount) {
        const invoice = invoiceResult.rows[0];
        const newReceived = Math.max(0, Number(invoice.received_amount ?? 0) + (newNet - oldNet));
        const newStatus = calculateInvoiceStatus(
          Number(invoice.total_amount ?? 0),
          newReceived,
          (invoice.due_date as string | undefined) ?? undefined,
          invoice.status,
          Number(invoice.credited_amount ?? 0),
        );
        await client.query(
          "update invoices set received_amount = $1, status = $2 where id = $3",
          [newReceived, newStatus, existing.invoice_id],
        );
      }
    }
  });
}

export async function deleteReceipt(app: FastifyInstance, id: string, companyId: string) {
  return withTransaction(app, async (client) => {
    const existingResult = await client.query(
      "select * from receipts where id = $1 and company_id = $2 for update",
      [id, companyId],
    );
    if (!existingResult.rowCount) {
      throw new AppError(404, "RECEIPT_NOT_FOUND", "Receipt not found.");
    }
    const existing = existingResult.rows[0];

    await client.query("delete from receipts where id = $1", [id]);

    if (existing.invoice_id) {
      const invoiceResult = await client.query(
        `
          select received_amount, credited_amount, total_amount, due_date, status
          from invoices
          where id = $1 and company_id = $2
          for update
        `,
        [existing.invoice_id, companyId],
      );
      if (invoiceResult.rowCount) {
        const invoice = invoiceResult.rows[0];
        const newReceived = Math.max(0, Number(invoice.received_amount ?? 0) - Number(existing.net_received ?? 0));
        const newStatus = calculateInvoiceStatus(
          Number(invoice.total_amount ?? 0),
          newReceived,
          (invoice.due_date as string | undefined) ?? undefined,
          invoice.status,
          Number(invoice.credited_amount ?? 0),
        );
        await client.query(
          "update invoices set received_amount = $1, status = $2 where id = $3",
          [newReceived, newStatus, existing.invoice_id],
        );
      }
    }
  });
}

export async function createPayment(app: FastifyInstance, companyId: string, form: NewPaymentForm) {
  return withTransaction(app, async (client) => {
    const tds = form.tds_amount ?? 0;
    const net = form.amount - tds;
    const paymentNumber = await getNextNumber(client, companyId, "payment", getFiscalYear(form.date));

    let billRow: Record<string, unknown> | null = null;
    if (form.payment_type === "bill" && form.bill_id) {
      const billResult = await client.query(
        `
          select paid_amount, total_amount, due_date
          from bills
          where id = $1 and company_id = $2
          for update
        `,
        [form.bill_id, companyId],
      );
      if (!billResult.rowCount) {
        throw new AppError(404, "BILL_NOT_FOUND", "The linked bill could not be found.");
      }
      billRow = billResult.rows[0];
    }

    const paymentResult = await client.query<{ id: string }>(
      `
        insert into payments (
          company_id,
          payment_number,
          date,
          vendor_id,
          vendor_name,
          payment_type,
          bill_id,
          narration,
          payment_mode,
          reference_number,
          amount,
          tds_amount,
          net_paid
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        returning id
      `,
      [
        companyId,
        paymentNumber,
        form.date,
        form.vendor_id ?? null,
        form.vendor_name,
        form.payment_type,
        form.payment_type === "bill" ? form.bill_id ?? null : null,
        form.narration ?? null,
        form.payment_mode,
        form.reference_number ?? null,
        form.amount,
        tds,
        net,
      ],
    );

    if (form.payment_type === "bill" && form.bill_id && billRow) {
      const newPaid = Number(billRow.paid_amount ?? 0) + net;
      const newStatus = calculateBillStatus(
        Number(billRow.total_amount ?? 0),
        newPaid,
        (billRow.due_date as string | undefined) ?? undefined,
      );
      await client.query(
        "update bills set paid_amount = $1, status = $2 where id = $3",
        [newPaid, newStatus, form.bill_id],
      );
    }

    return paymentResult.rows[0]?.id;
  });
}

export async function updatePayment(app: FastifyInstance, id: string, companyId: string, patch: PaymentPatch) {
  return withTransaction(app, async (client) => {
    const existingResult = await client.query(
      "select * from payments where id = $1 and company_id = $2 for update",
      [id, companyId],
    );
    if (!existingResult.rowCount) {
      throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
    }
    const existing = existingResult.rows[0];

    const newAmount = patch.amount ?? Number(existing.amount ?? 0);
    const newTds = patch.tds_amount ?? Number(existing.tds_amount ?? 0);
    const newNet = newAmount - newTds;
    const oldNet = Number(existing.net_paid ?? 0);

    await client.query(
      `
        update payments
        set date = $1,
            payment_mode = $2,
            reference_number = $3,
            narration = $4,
            amount = $5,
            tds_amount = $6,
            net_paid = $7
        where id = $8
      `,
      [
        patch.date ?? existing.date,
        patch.payment_mode ?? existing.payment_mode,
        patch.reference_number ?? existing.reference_number ?? null,
        patch.narration ?? existing.narration ?? null,
        newAmount,
        newTds,
        newNet,
        id,
      ],
    );

    if (existing.bill_id && newNet !== oldNet) {
      const billResult = await client.query(
        `
          select paid_amount, total_amount, due_date
          from bills
          where id = $1 and company_id = $2
          for update
        `,
        [existing.bill_id, companyId],
      );
      if (billResult.rowCount) {
        const bill = billResult.rows[0];
        const newPaid = Math.max(0, Number(bill.paid_amount ?? 0) + (newNet - oldNet));
        const newStatus = calculateBillStatus(
          Number(bill.total_amount ?? 0),
          newPaid,
          (bill.due_date as string | undefined) ?? undefined,
        );
        await client.query(
          "update bills set paid_amount = $1, status = $2 where id = $3",
          [newPaid, newStatus, existing.bill_id],
        );
      }
    }
  });
}

export async function deletePayment(app: FastifyInstance, id: string, companyId: string) {
  return withTransaction(app, async (client) => {
    const existingResult = await client.query(
      "select * from payments where id = $1 and company_id = $2 for update",
      [id, companyId],
    );
    if (!existingResult.rowCount) {
      throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
    }
    const existing = existingResult.rows[0];

    await client.query("delete from payments where id = $1", [id]);

    if (existing.bill_id) {
      const billResult = await client.query(
        `
          select paid_amount, total_amount, due_date
          from bills
          where id = $1 and company_id = $2
          for update
        `,
        [existing.bill_id, companyId],
      );
      if (billResult.rowCount) {
        const bill = billResult.rows[0];
        const newPaid = Math.max(0, Number(bill.paid_amount ?? 0) - Number(existing.net_paid ?? 0));
        const newStatus = calculateBillStatus(
          Number(bill.total_amount ?? 0),
          newPaid,
          (bill.due_date as string | undefined) ?? undefined,
        );
        await client.query(
          "update bills set paid_amount = $1, status = $2 where id = $3",
          [newPaid, newStatus, existing.bill_id],
        );
      }
    }
  });
}

export async function createInvoice(
  app: FastifyInstance,
  companyId: string,
  userId: string,
  form: NewInvoiceForm,
  companyState?: string,
) {
  return withTransaction(app, async (client) => {
    const gst = calculateInvoiceTotals(form.line_items, form.place_of_supply, companyState);
    const fiscalYear = getFiscalYear(form.date);

    let invoiceId: string | null = null;
    let invoiceNumber: string | null = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      invoiceNumber = form.status !== "Draft" ? await getNextNumber(client, companyId, "invoice", fiscalYear) : null;
      const result = await client.query<{ id: string }>(
        `
          insert into invoices (
            company_id,
            invoice_number,
            date,
            due_date,
            customer_id,
            customer_name,
            customer_gstin,
            place_of_supply,
            payment_terms,
            reference_number,
            gst_type,
            gst_rate,
            taxable_amount,
            cgst_amount,
            sgst_amount,
            igst_amount,
            gst_amount,
            total_amount,
            received_amount,
            status,
            notes,
            shipping_address,
            delivery_note,
            dispatched_through,
            motor_vehicle_no,
            destination,
            terms_of_delivery,
            buyers_order_no,
            created_by,
            prepared_by_name
          )
          values (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
            $11, $12, $13, $14, $15, $16, $17, $18, 0, $19,
            $20, $21, $22, $23, $24, $25, $26, $27, $28, $29
          )
          on conflict do nothing
          returning id
        `,
        [
          companyId,
          invoiceNumber,
          form.date,
          form.due_date ?? null,
          form.customer_id ?? null,
          form.customer_name,
          form.customer_gstin ?? null,
          form.place_of_supply,
          form.payment_terms ?? null,
          form.reference_number ?? null,
          gst.gst_type,
          computeDefaultGstRate(form.line_items) ?? form.gst_rate ?? 18,
          gst.taxable_amount,
          gst.cgst_amount,
          gst.sgst_amount,
          gst.igst_amount,
          gst.gst_amount,
          gst.total_amount,
          form.status ?? "Pending",
          form.notes ?? null,
          form.shipping_address ?? null,
          form.delivery_note ?? null,
          form.dispatched_through ?? null,
          form.motor_vehicle_no ?? null,
          form.destination ?? null,
          form.terms_of_delivery ?? null,
          form.buyers_order_no ?? null,
          userId,
          form.prepared_by_name ?? null,
        ],
      );
      if (result.rowCount) {
        invoiceId = result.rows[0].id;
        break;
      }
    }

    if (!invoiceId) {
      throw new AppError(409, "INVOICE_NUMBER_CONFLICT", `Could not create invoice after retrying the next sequence number.`);
    }

    await insertInvoiceLineItems(client, invoiceId, form.line_items);
    return invoiceId;
  });
}

export async function updateInvoiceFull(
  app: FastifyInstance,
  invoiceId: string,
  companyId: string,
  userId: string,
  form: NewInvoiceForm,
  companyState?: string,
) {
  return withTransaction(app, async (client) => {
    if (!form.line_items.length) {
      throw new AppError(400, "INVALID_LINE_ITEMS", "Invoices must contain at least one line item.");
    }

    const existingResult = await client.query(
      "select status from invoices where id = $1 and company_id = $2 for update",
      [invoiceId, companyId],
    );
    if (!existingResult.rowCount) {
      throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
    }

    const gst = calculateInvoiceTotals(form.line_items, form.place_of_supply, companyState);

    await client.query(
      `
        update invoices
        set date = $1,
            due_date = $2,
            customer_id = $3,
            customer_name = $4,
            customer_gstin = $5,
            place_of_supply = $6,
            payment_terms = $7,
            reference_number = $8,
            gst_type = $9,
            gst_rate = $10,
            taxable_amount = $11,
            cgst_amount = $12,
            sgst_amount = $13,
            igst_amount = $14,
            gst_amount = $15,
            total_amount = $16,
            notes = $17,
            shipping_address = $18,
            delivery_note = $19,
            dispatched_through = $20,
            motor_vehicle_no = $21,
            destination = $22,
            terms_of_delivery = $23,
            buyers_order_no = $24,
            prepared_by_name = $25,
            updated_by = $26
        where id = $27
      `,
      [
        form.date,
        form.due_date ?? null,
        form.customer_id ?? null,
        form.customer_name,
        form.customer_gstin ?? null,
        form.place_of_supply,
        form.payment_terms ?? null,
        form.reference_number ?? null,
        gst.gst_type,
        computeDefaultGstRate(form.line_items) ?? form.gst_rate ?? 18,
        gst.taxable_amount,
        gst.cgst_amount,
        gst.sgst_amount,
        gst.igst_amount,
        gst.gst_amount,
        gst.total_amount,
        form.notes ?? null,
        form.shipping_address ?? null,
        form.delivery_note ?? null,
        form.dispatched_through ?? null,
        form.motor_vehicle_no ?? null,
        form.destination ?? null,
        form.terms_of_delivery ?? null,
        form.buyers_order_no ?? null,
        form.prepared_by_name ?? null,
        userId,
        invoiceId,
      ],
    );

    await client.query("delete from invoice_line_items where invoice_id = $1", [invoiceId]);
    await insertInvoiceLineItems(client, invoiceId, form.line_items);
  });
}

export async function approveInvoice(app: FastifyInstance, invoiceId: string, companyId: string) {
  return withTransaction(app, async (client) => {
    const invoiceResult = await client.query(
      "select invoice_number, date, fiscal_year from invoices where id = $1 and company_id = $2 for update",
      [invoiceId, companyId],
    );
    if (!invoiceResult.rowCount) {
      throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
    }
    const invoice = invoiceResult.rows[0];

    if (invoice.invoice_number) {
      await client.query("update invoices set status = 'Pending' where id = $1", [invoiceId]);
      return;
    }

    const fiscalYear = (invoice.fiscal_year as string | null) ?? getFiscalYear(invoice.date as string);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const nextNumber = await getNextNumber(client, companyId, "invoice", fiscalYear);
      const result = await client.query(
        `
          update invoices as i
          set status = 'Pending',
              invoice_number = $2
          where i.id = $1
            and not exists (
              select 1
              from invoices other
              where other.company_id = $3
                and other.fiscal_year = i.fiscal_year
                and other.invoice_number = $2
                and other.id <> i.id
            )
          returning id
        `,
        [invoiceId, nextNumber, companyId],
      );
      if (result.rowCount) {
        return;
      }
    }

    throw new AppError(409, "INVOICE_NUMBER_CONFLICT", "Could not allocate a unique invoice number for approval.");
  });
}

export async function deleteInvoice(app: FastifyInstance, invoiceId: string, companyId: string) {
  return withTransaction(app, async (client) => {
    await client.query("delete from invoice_line_items where invoice_id = $1", [invoiceId]);
    const result = await client.query("delete from invoices where id = $1 and company_id = $2 returning id", [invoiceId, companyId]);
    if (!result.rowCount) {
      throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
    }
  });
}

export async function bulkDeleteInvoices(app: FastifyInstance, invoiceIds: string[], companyId: string) {
  return withTransaction(app, async (client) => {
    await client.query("delete from invoice_line_items where invoice_id = any($1::uuid[])", [invoiceIds]);
    await client.query("delete from invoices where company_id = $1 and id = any($2::uuid[])", [companyId, invoiceIds]);
  });
}

export async function createCreditNote(
  app: FastifyInstance,
  companyId: string,
  userId: string,
  form: NewCreditNoteForm,
  companyState?: string,
) {
  return withTransaction(app, async (client) => {
    const gst = calculateInvoiceTotals(form.line_items, form.place_of_supply, companyState);
    const creditNoteNumber = await getNextNumber(client, companyId, "credit_note", getFiscalYear(form.date));

    const invoiceResult = await client.query(
      `
        select received_amount, credited_amount, total_amount, due_date, status
        from invoices
        where id = $1 and company_id = $2
        for update
      `,
      [form.invoice_id, companyId],
    );
    if (!invoiceResult.rowCount) {
      throw new AppError(404, "INVOICE_NOT_FOUND", "The linked invoice could not be found.");
    }
    const invoice = invoiceResult.rows[0];
    const invoiceBalance = Math.max(
      0,
      Number(invoice.total_amount ?? 0) -
        Number(invoice.received_amount ?? 0) -
        Number(invoice.credited_amount ?? 0),
    );

    if (gst.total_amount > invoiceBalance) {
      throw new AppError(
        400,
        "CREDIT_NOTE_EXCEEDS_INVOICE_BALANCE",
        "Credit note total cannot exceed the remaining invoice balance.",
      );
    }

    const creditNoteResult = await client.query<{ id: string }>(
      `
        insert into credit_notes (
          company_id,
          credit_note_number,
          date,
          invoice_id,
          invoice_number,
          customer_name,
          customer_gstin,
          place_of_supply,
          reason,
          gst_type,
          taxable_amount,
          cgst_amount,
          sgst_amount,
          igst_amount,
          gst_amount,
          total_amount,
          notes,
          created_by
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15, $16, $17, $18
        )
        returning id
      `,
      [
        companyId,
        creditNoteNumber,
        form.date,
        form.invoice_id,
        form.invoice_number,
        form.customer_name,
        form.customer_gstin ?? null,
        form.place_of_supply,
        form.reason ?? null,
        gst.gst_type,
        gst.taxable_amount,
        gst.cgst_amount,
        gst.sgst_amount,
        gst.igst_amount,
        gst.gst_amount,
        gst.total_amount,
        form.notes ?? null,
        userId,
      ],
    );
    const creditNoteId = creditNoteResult.rows[0]?.id;
    if (!creditNoteId) {
      throw new AppError(500, "CREDIT_NOTE_CREATE_FAILED", "Could not create the credit note.");
    }

    await insertCreditNoteLineItems(client, creditNoteId, form.line_items);

    const newCredited = Number(invoice.credited_amount ?? 0) + gst.total_amount;
    const newStatus = calculateInvoiceStatus(
      Number(invoice.total_amount ?? 0),
      Number(invoice.received_amount ?? 0),
      (invoice.due_date as string | undefined) ?? undefined,
      invoice.status,
      newCredited,
    );
    await client.query(
      "update invoices set credited_amount = $1, status = $2 where id = $3",
      [newCredited, newStatus, form.invoice_id],
    );

    return creditNoteId;
  });
}

export async function updateCreditNote(
  app: FastifyInstance,
  creditNoteId: string,
  companyId: string,
  form: NewCreditNoteForm,
  companyState?: string,
) {
  return withTransaction(app, async (client) => {
    const existingResult = await client.query(
      `
        select invoice_id, total_amount
        from credit_notes
        where id = $1 and company_id = $2
        for update
      `,
      [creditNoteId, companyId],
    );
    if (!existingResult.rowCount) {
      throw new AppError(404, "CREDIT_NOTE_NOT_FOUND", "Credit note not found.");
    }

    const existing = existingResult.rows[0];
    if (existing.invoice_id !== form.invoice_id) {
      throw new AppError(
        400,
        "CREDIT_NOTE_INVOICE_IMMUTABLE",
        "A credit note cannot be moved to another invoice. Delete it and create a new one instead.",
      );
    }

    const invoiceResult = await client.query(
      `
        select received_amount, credited_amount, total_amount, due_date, status
        from invoices
        where id = $1 and company_id = $2
        for update
      `,
      [form.invoice_id, companyId],
    );
    if (!invoiceResult.rowCount) {
      throw new AppError(404, "INVOICE_NOT_FOUND", "The linked invoice could not be found.");
    }

    const invoice = invoiceResult.rows[0];
    const oldCreditTotal = Number(existing.total_amount ?? 0);
    const creditedWithoutCurrent = Math.max(0, Number(invoice.credited_amount ?? 0) - oldCreditTotal);
    const gst = calculateInvoiceTotals(form.line_items, form.place_of_supply, companyState);
    const invoiceBalance = Math.max(
      0,
      Number(invoice.total_amount ?? 0) -
        Number(invoice.received_amount ?? 0) -
        creditedWithoutCurrent,
    );

    if (gst.total_amount > invoiceBalance) {
      throw new AppError(
        400,
        "CREDIT_NOTE_EXCEEDS_INVOICE_BALANCE",
        "Credit note total cannot exceed the remaining invoice balance.",
      );
    }

    await client.query(
      `
        update credit_notes
        set date = $1,
            invoice_number = $2,
            customer_name = $3,
            customer_gstin = $4,
            place_of_supply = $5,
            reason = $6,
            gst_type = $7,
            taxable_amount = $8,
            cgst_amount = $9,
            sgst_amount = $10,
            igst_amount = $11,
            gst_amount = $12,
            total_amount = $13,
            notes = $14,
            updated_at = now()
        where id = $15 and company_id = $16
      `,
      [
        form.date,
        form.invoice_number,
        form.customer_name,
        form.customer_gstin ?? null,
        form.place_of_supply,
        form.reason ?? null,
        gst.gst_type,
        gst.taxable_amount,
        gst.cgst_amount,
        gst.sgst_amount,
        gst.igst_amount,
        gst.gst_amount,
        gst.total_amount,
        form.notes ?? null,
        creditNoteId,
        companyId,
      ],
    );

    await client.query("delete from credit_note_line_items where credit_note_id = $1", [creditNoteId]);
    await insertCreditNoteLineItems(client, creditNoteId, form.line_items);

    const newCredited = creditedWithoutCurrent + gst.total_amount;
    const newStatus = calculateInvoiceStatus(
      Number(invoice.total_amount ?? 0),
      Number(invoice.received_amount ?? 0),
      (invoice.due_date as string | undefined) ?? undefined,
      invoice.status,
      newCredited,
    );
    await client.query(
      "update invoices set credited_amount = $1, status = $2 where id = $3",
      [newCredited, newStatus, form.invoice_id],
    );
  });
}

export async function deleteCreditNote(app: FastifyInstance, creditNoteId: string, companyId: string, invoiceId: string, _amount: number) {
  return withTransaction(app, async (client) => {
    const creditNoteResult = await client.query(
      `
        select invoice_id, total_amount
        from credit_notes
        where id = $1 and company_id = $2
        for update
      `,
      [creditNoteId, companyId],
    );
    if (!creditNoteResult.rowCount) {
      throw new AppError(404, "CREDIT_NOTE_NOT_FOUND", "Credit note not found.");
    }

    const creditNote = creditNoteResult.rows[0];
    if (creditNote.invoice_id !== invoiceId) {
      throw new AppError(400, "CREDIT_NOTE_INVOICE_MISMATCH", "Credit note does not belong to this invoice.");
    }

    const invoiceResult = await client.query(
      `
        select received_amount, credited_amount, total_amount, due_date, status
        from invoices
        where id = $1 and company_id = $2
        for update
      `,
      [invoiceId, companyId],
    );
    if (!invoiceResult.rowCount) {
      throw new AppError(404, "INVOICE_NOT_FOUND", "The linked invoice could not be found.");
    }

    const deleted = await client.query(
      "delete from credit_notes where id = $1 and company_id = $2 returning id",
      [creditNoteId, companyId],
    );
    if (!deleted.rowCount) {
      throw new AppError(404, "CREDIT_NOTE_NOT_FOUND", "Credit note not found.");
    }

    const invoice = invoiceResult.rows[0];
    const newCredited = Math.max(0, Number(invoice.credited_amount ?? 0) - Number(creditNote.total_amount ?? 0));
    const newStatus = calculateInvoiceStatus(
      Number(invoice.total_amount ?? 0),
      Number(invoice.received_amount ?? 0),
      (invoice.due_date as string | undefined) ?? undefined,
      invoice.status,
      newCredited,
    );
    await client.query(
      "update invoices set credited_amount = $1, status = $2 where id = $3",
      [newCredited, newStatus, invoiceId],
    );
  });
}
