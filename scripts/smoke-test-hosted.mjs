import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const { Client } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function parseEnvFile(raw) {
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    env[key] = value;
  }
  return env;
}

async function loadEnv(relativePath) {
  const raw = await fs.readFile(path.join(repoRoot, relativePath), "utf8");
  return parseEnvFile(raw);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function createApiClient(token) {
  return {
    async request(method, pathname, body, expectedStatus = 200) {
      const headers = {
        Accept: "application/json",
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";

      const response = await fetch(`${backendEnv.baseUrl}${pathname}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });

      const text = await response.text();
      let parsed = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }

      if (response.status !== expectedStatus) {
        throw new Error(
          `${method} ${pathname} expected ${expectedStatus} but got ${response.status}: ${text.slice(0, 500)}`,
        );
      }

      if (parsed && parsed.ok === false) {
        throw new Error(`${method} ${pathname} returned app error ${parsed.error?.code}: ${parsed.error?.message}`);
      }

      return parsed?.data;
    },
  };
}

function currentFiscalYear(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

async function ensureBucket(adminClient, bucketName) {
  const { data, error } = await adminClient.storage.listBuckets();
  if (error) throw error;
  if (data.some((bucket) => bucket.name === bucketName || bucket.id === bucketName)) return;
  const { error: createError } = await adminClient.storage.createBucket(bucketName, {
    public: true,
  });
  if (createError && !/already exists/i.test(createError.message)) throw createError;
}

async function ensureAuthUser(adminClient, dbClient, { email, password, fullName }) {
  const lookup = await dbClient.query(
    "select id::text from auth.users where lower(email) = lower($1) limit 1",
    [email],
  );

  let userId = lookup.rows[0]?.id ?? null;

  if (!userId) {
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, name: fullName },
    });
    if (error || !data.user) {
      throw new Error(`Failed to create auth user ${email}: ${error?.message ?? "unknown error"}`);
    }
    userId = data.user.id;
  } else {
    const { error } = await adminClient.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, name: fullName },
      ban_duration: "none",
    });
    if (error) {
      throw new Error(`Failed to update auth user ${email}: ${error.message}`);
    }
  }

  return userId;
}

async function upsertAdminProfile(dbClient, { userId, email, fullName }) {
  await dbClient.query(
    `
      insert into public.user_profiles (
        id,
        company_id,
        full_name,
        email,
        role,
        status,
        invited_at,
        activated_at,
        disabled_at,
        updated_at
      )
      values ($1, null, $2, $3, 'admin', 'active', now(), now(), null, now())
      on conflict (id) do update
      set
        company_id = null,
        full_name = excluded.full_name,
        email = excluded.email,
        role = 'admin',
        status = 'active',
        activated_at = coalesce(user_profiles.activated_at, now()),
        disabled_at = null,
        updated_at = now()
    `,
    [userId, fullName, email],
  );
}

async function signIn(anonClient, { email, password }) {
  const { data, error } = await anonClient.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.session?.access_token) {
    throw new Error(`Failed to sign in ${email}: ${error?.message ?? "missing session"}`);
  }
  return data.session.access_token;
}

const backendFileEnv = await loadEnv("apps/backend/.env");
const frontendFileEnv = await loadEnv("apps/frontend/.env");

const backendEnv = {
  baseUrl: "http://localhost:4000",
  supabaseUrl: backendFileEnv.SUPABASE_URL,
  anonKey: backendFileEnv.SUPABASE_ANON_KEY,
  serviceRoleKey: backendFileEnv.SUPABASE_SERVICE_ROLE_KEY,
  databaseUrl: backendFileEnv.DATABASE_URL,
};

const adminClient = createClient(backendEnv.supabaseUrl, backendEnv.serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

const anonClient = createClient(backendEnv.supabaseUrl, backendEnv.anonKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

const dbClient = new Client({
  connectionString: backendEnv.databaseUrl,
  ssl: { rejectUnauthorized: false },
});

const timestamp = Date.now();
const suffix = `${new Date().toISOString().slice(0, 10)}-${timestamp}`;
const password = `SmokePass_${timestamp}`;
const emails = {
  admin: `smoke-admin-${suffix}@example.com`,
  owner: `smoke-owner-${suffix}@example.com`,
  viewer: `smoke-viewer-${suffix}@example.com`,
  stray: `smoke-stray-${suffix}@example.com`,
};

const today = new Date().toISOString().slice(0, 10);
const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const fiscalYear = currentFiscalYear(new Date());
const gstPeriod = today.slice(0, 7);
const tinyPngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAukB9Wn8mH0AAAAASUVORK5CYII=";

const summary = [];
function record(step, detail) {
  summary.push({ step, detail });
  console.log(`✓ ${step}${detail ? ` — ${detail}` : ""}`);
}

try {
  await dbClient.connect();
  await ensureBucket(adminClient, "company-logos");
  record("bucket", "company-logos ready");

  const adminId = await ensureAuthUser(adminClient, dbClient, {
    email: emails.admin,
    password,
    fullName: "Smoke Admin",
  });
  await upsertAdminProfile(dbClient, {
    userId: adminId,
    email: emails.admin,
    fullName: "Smoke Admin",
  });
  record("admin user", adminId);

  await ensureAuthUser(adminClient, dbClient, {
    email: emails.owner,
    password,
    fullName: "Smoke Owner",
  });
  await ensureAuthUser(adminClient, dbClient, {
    email: emails.viewer,
    password,
    fullName: "Smoke Viewer",
  });
  await ensureAuthUser(adminClient, dbClient, {
    email: emails.stray,
    password,
    fullName: "Smoke Stray",
  });
  record("auth users", "owner, viewer, and stray created");

  const anonymousApi = await createApiClient(null);
  const providers = await anonymousApi.request("GET", "/api/v1/auth/providers");
  assert(providers.email === true, "Expected email auth provider to be enabled");
  assert(providers.google === false, "Expected google auth provider to be disabled in current env");
  record("auth providers", JSON.stringify(providers));

  const strayToken = await signIn(anonClient, { email: emails.stray, password });
  const strayResponse = await fetch(`${backendEnv.baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${strayToken}` },
  });
  const strayJson = await strayResponse.json();
  assert(strayResponse.status === 403, "Expected unprovisioned user to be blocked");
  assert(strayJson.error?.code === "ACCOUNT_NOT_PROVISIONED", "Expected ACCOUNT_NOT_PROVISIONED for stray user");
  record("unprovisioned block", strayJson.error.code);

  const adminToken = await signIn(anonClient, { email: emails.admin, password });
  const adminApi = await createApiClient(adminToken);
  const adminMe = await adminApi.request("GET", "/api/v1/auth/me");
  assert(adminMe.role === "admin", "Expected admin role on /auth/me");
  record("admin auth", adminMe.email);

  const company = await adminApi.request("POST", "/api/v1/admin/companies", {
    name: `Smoke Demo ${suffix}`,
    owner_name: "Smoke Owner",
    business_type: "Services",
    gstin: null,
    state: "Tamil Nadu",
    phone: "9876543210",
    email: emails.owner,
  }, 201);

  const companyId = company.company.id;
  record("admin create company", companyId);

  const stats = await adminApi.request("GET", "/api/v1/admin/company-stats");
  assert(stats.some((row) => row.company.id === companyId), "Expected new company in admin stats");
  record("admin company stats", `${stats.length} companies`);

  const gstOverview = await adminApi.request("GET", `/api/v1/admin/gst?period=${gstPeriod}`);
  assert(Array.isArray(gstOverview), "Expected GST overview array");
  record("admin gst overview", `${gstOverview.length} rows for ${gstPeriod}`);

  const usersBefore = await adminApi.request("GET", `/api/v1/admin/companies/${companyId}/users`);
  assert(usersBefore.some((user) => user.email === emails.owner), "Expected owner user to be provisioned");
  record("admin company users", `${usersBefore.length} initial user(s)`);

  const viewerInvite = await adminApi.request(
    "POST",
    `/api/v1/admin/companies/${companyId}/users`,
    {
      fullName: "Smoke Viewer",
      email: emails.viewer,
      role: "viewer",
    },
    201,
  );
  assert(viewerInvite.user.email === emails.viewer, "Expected viewer invite to succeed");
  record("admin add viewer", viewerInvite.user.id);

  const viewerToken = await signIn(anonClient, { email: emails.viewer, password });
  const viewerApi = await createApiClient(viewerToken);
  const viewerMe = await viewerApi.request("GET", "/api/v1/auth/me");
  assert(viewerMe.role === "viewer", "Expected viewer role before update");
  record("viewer auth", viewerMe.email);

  const viewerWriteRes = await fetch(`${backendEnv.baseUrl}/api/v1/customers/upsert`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${viewerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      companyId,
      draft: {
        name: "Blocked Viewer Customer",
      },
    }),
  });
  assert(viewerWriteRes.status === 403, "Expected viewer write to be forbidden");
  record("viewer blocked write", String(viewerWriteRes.status));

  await adminApi.request("PATCH", `/api/v1/admin/companies/${companyId}/users/${viewerInvite.user.id}`, {
    status: "disabled",
  });
  const disabledViewerResponse = await fetch(`${backendEnv.baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${viewerToken}` },
  });
  const disabledViewerJson = await disabledViewerResponse.json();
  assert(disabledViewerResponse.status === 403, "Expected disabled viewer to be blocked");
  assert(disabledViewerJson.error?.code === "ACCOUNT_DISABLED", "Expected ACCOUNT_DISABLED for disabled viewer");
  record("disabled user blocked", disabledViewerJson.error.code);

  await adminApi.request("PATCH", `/api/v1/admin/companies/${companyId}/users/${viewerInvite.user.id}`, {
    status: "active",
    role: "accountant",
  });
  const accountantToken = await signIn(anonClient, { email: emails.viewer, password });
  const accountantApi = await createApiClient(accountantToken);
  const accountantMe = await accountantApi.request("GET", "/api/v1/auth/me");
  assert(accountantMe.role === "accountant", "Expected viewer to become accountant");
  record("accountant auth", accountantMe.role);

  await adminApi.request("PATCH", "/api/v1/admin/gst/status", {
    companyId,
    period: gstPeriod,
    field: "gstr1_status",
    value: "Filed",
  });
  record("admin gst status update", "gstr1_status -> Filed");

  const ownerToken = await signIn(anonClient, { email: emails.owner, password });
  const ownerApi = await createApiClient(ownerToken);
  const ownerMe = await ownerApi.request("GET", "/api/v1/auth/me");
  assert(ownerMe.role === "owner", "Expected owner role on /auth/me");
  record("owner auth", ownerMe.email);

  const companyMe = await ownerApi.request("GET", "/api/v1/company/me");
  assert(companyMe.company.id === companyId, "Expected owner to resolve company");
  record("company me", companyMe.company.name);

  const logoUpload = await ownerApi.request("POST", "/api/v1/settings/company-logo", {
    fileName: "smoke-logo.png",
    contentType: "image/png",
    base64Data: tinyPngBase64,
  });
  assert(typeof logoUpload.logoUrl === "string" && logoUpload.logoUrl.length > 0, "Expected company logo URL");
  record("company logo upload", logoUpload.path);

  const numbering = await ownerApi.request(
    "GET",
    `/api/v1/settings/numbering?companyId=${companyId}&fiscalYear=${fiscalYear}`,
  );
  assert(Array.isArray(numbering.rows), "Expected numbering rows");
  assert(numbering.rows.length >= 5, "Expected default numbering settings for all document types");
  record("numbering fetch", `${numbering.rows.length} rows`);

  const collisions = await ownerApi.request("POST", "/api/v1/settings/numbering/collisions", {
    companyId,
    fiscalYear,
    rows: numbering.rows,
  });
  assert(typeof collisions.invoice === "boolean", "Expected numbering collision map");
  await ownerApi.request("PUT", "/api/v1/settings/numbering", {
    companyId,
    rows: numbering.rows,
  });
  record("numbering save", "round-trip ok");

  const customer = await ownerApi.request("POST", "/api/v1/customers/upsert", {
    companyId,
    draft: {
      name: `Smoke Customer ${suffix}`,
      state: "Tamil Nadu",
      email: `customer-${suffix}@example.com`,
      phone: "9000000001",
      payment_terms_days: 15,
    },
  });
  const customers = await ownerApi.request("GET", `/api/v1/customers?companyId=${companyId}`);
  assert(customers.some((row) => row.id === customer.id), "Expected created customer in list");
  record("customers", `${customers.length} active`);

  const vendor = await ownerApi.request("POST", "/api/v1/vendors/upsert", {
    companyId,
    draft: {
      name: `Smoke Vendor ${suffix}`,
      state: "Tamil Nadu",
      email: `vendor-${suffix}@example.com`,
      phone: "9000000002",
      payment_terms_days: 7,
    },
  });
  const vendors = await ownerApi.request("GET", `/api/v1/vendors?companyId=${companyId}`);
  assert(vendors.some((row) => row.id === vendor.id), "Expected created vendor in list");
  record("vendors", `${vendors.length} active`);

  const invoice = await ownerApi.request("POST", "/api/v1/invoices", {
    companyId,
    companyState: "Tamil Nadu",
    form: {
      customer_name: customer.name,
      customer_id: customer.id,
      customer_email: customer.email,
      invoice_number: "",
      date: today,
      due_date: nextWeek,
      payment_terms: "Net 7",
      place_of_supply: "Tamil Nadu",
      reference_number: `INV-${timestamp}`,
      line_items: [
        {
          description: "Smoke invoice item",
          quantity: 2,
          rate: 500,
          amount: 1000,
          gst_rate: 18,
        },
      ],
      notes: "Smoke invoice",
      shipping_address: "123 Test Street",
      bank_details: "Test Bank",
      status: "Draft",
      prepared_by_name: "Smoke Owner",
    },
  }, 201);
  const invoiceId = invoice.id;
  record("invoice create", invoiceId);

  const invoiceList = await ownerApi.request(
    "GET",
    `/api/v1/invoices?companyId=${companyId}&status=All&page=1&pageSize=25&sortField=date&sortDirection=desc`,
  );
  assert(invoiceList.invoices.some((row) => row.id === invoiceId), "Expected invoice in invoice list");
  await ownerApi.request("GET", `/api/v1/invoices/${invoiceId}`);
  await ownerApi.request("GET", `/api/v1/invoices/${invoiceId}/summary`);
  await ownerApi.request("GET", `/api/v1/invoices/${invoiceId}/pdf-data`);
  const approvedInvoice = await ownerApi.request("POST", `/api/v1/invoices/${invoiceId}/approve`, { companyId });
  await ownerApi.request("PATCH", `/api/v1/invoices/${invoiceId}/received`, { companyId, received: 50 });
  record("invoice routes", "list/get/summary/pdf/approve/received ok");

  const receipt = await ownerApi.request("POST", "/api/v1/receipts", {
    companyId,
    form: {
      receipt_type: "invoice",
      date: today,
      customer_id: customer.id,
      customer_name: customer.name,
      invoice_id: invoiceId,
      narration: "Smoke receipt",
      amount: 200,
      payment_mode: "UPI",
      reference_number: `RCPT-${timestamp}`,
      tds_amount: 0,
    },
  }, 201);
  await ownerApi.request("PATCH", `/api/v1/receipts/${receipt.id}`, {
    companyId,
    patch: {
      amount: 225,
      narration: "Smoke receipt updated",
      payment_mode: "NEFT",
    },
  });
  const receipts = await ownerApi.request("GET", `/api/v1/receipts?companyId=${companyId}`);
  assert(receipts.some((row) => row.id === receipt.id), "Expected receipt in list");
  record("receipts", `${receipts.length} total`);

  const bill = await ownerApi.request("POST", "/api/v1/bills", {
    companyId,
    form: {
      vendor_id: vendor.id,
      vendor_name: vendor.name,
      date: today,
      due_date: nextWeek,
      gl_account: "Office Expenses",
      gst_type: "CGST+SGST",
      gst_rate: 18,
      taxable_amount: 1000,
      notes: "Smoke bill",
    },
  }, 201);
  const billId = bill.id;
  const bills = await ownerApi.request("GET", `/api/v1/bills?companyId=${companyId}`);
  assert(bills.some((row) => row.id === billId), "Expected bill in list");
  await ownerApi.request("GET", `/api/v1/bills/${billId}/summary`);
  await ownerApi.request("PATCH", `/api/v1/bills/${billId}/paid`, {
    companyId,
    paid: 100,
  });
  record("bills", `${bills.length} total`);

  const payment = await ownerApi.request("POST", "/api/v1/payments", {
    companyId,
    form: {
      payment_type: "bill",
      date: today,
      vendor_id: vendor.id,
      vendor_name: vendor.name,
      bill_id: billId,
      narration: "Smoke payment",
      amount: 150,
      payment_mode: "UPI",
      reference_number: `PAY-${timestamp}`,
      tds_amount: 0,
    },
  }, 201);
  await ownerApi.request("PATCH", `/api/v1/payments/${payment.id}`, {
    companyId,
    patch: {
      amount: 175,
      narration: "Smoke payment updated",
      payment_mode: "NEFT",
    },
  });
  const payments = await ownerApi.request("GET", `/api/v1/payments?companyId=${companyId}`);
  assert(payments.some((row) => row.id === payment.id), "Expected payment in list");
  record("payments", `${payments.length} total`);

  const creditNote = await ownerApi.request("POST", "/api/v1/credit-notes", {
    companyId,
    companyState: "Tamil Nadu",
    form: {
      invoice_id: invoiceId,
      invoice_number: approvedInvoice.invoice_number,
      date: today,
      customer_name: customer.name,
      place_of_supply: "Tamil Nadu",
      reason: "Smoke credit note",
      line_items: [
        {
          description: "Credit line",
          quantity: 1,
          rate: 100,
          amount: 100,
          gst_rate: 18,
        },
      ],
      notes: "Smoke credit note",
    },
  }, 201);
  const creditNotes = await ownerApi.request("GET", `/api/v1/credit-notes?companyId=${companyId}`);
  assert(creditNotes.some((row) => row.id === creditNote.id), "Expected credit note in list");
  record("credit notes", `${creditNotes.length} total`);

  const entries = await adminApi.request("GET", `/api/v1/admin/entries?companyId=${companyId}`);
  assert(entries.entries.length >= 4, "Expected admin entries for created accounting records");
  record("admin entries", `${entries.entries.length} rows`);

  await adminApi.request("PATCH", `/api/v1/admin/entries/invoice/${invoiceId}`, {
    notes: "Admin updated note",
  });
  await adminApi.request("PATCH", `/api/v1/admin/entries/receipt/${receipt.id}`, {
    amount: 250,
    notes: "Admin receipt note",
  });
  await adminApi.request("PATCH", `/api/v1/admin/entries/payment/${payment.id}`, {
    amount: 190,
    notes: "Admin payment note",
  });
  await adminApi.request("GET", `/api/v1/admin/companies/${companyId}`);
  record("admin company detail", companyId);

  await ownerApi.request("DELETE", `/api/v1/credit-notes/${creditNote.id}`, {
    companyId,
    invoiceId,
    amount: Number(creditNote.total_amount ?? 0),
  });
  await ownerApi.request("DELETE", `/api/v1/receipts/${receipt.id}`, { companyId });
  await ownerApi.request("DELETE", `/api/v1/payments/${payment.id}`, { companyId });
  await ownerApi.request("DELETE", `/api/v1/customers/${customer.id}`, { companyId });
  await ownerApi.request("DELETE", `/api/v1/vendors/${vendor.id}`, { companyId });
  record("delete flows", "credit note, receipt, payment, customer, vendor");

  const result = {
    ok: true,
    companyId,
    invoiceId,
    billId,
    emails,
    summary,
    frontendBaseUrl: frontendFileEnv.NEXT_PUBLIC_API_URL ? "http://localhost:3000" : "http://localhost:3000",
  };

  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error("SMOKE_TEST_FAILED");
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
} finally {
  await dbClient.end().catch(() => null);
}
