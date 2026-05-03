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
    env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return env;
}

async function loadEnv(relativePath) {
  const raw = await fs.readFile(path.join(repoRoot, relativePath), "utf8");
  return parseEnvFile(raw);
}

async function pathExists(relativePath) {
  try {
    await fs.access(path.join(repoRoot, relativePath));
    return true;
  } catch {
    return false;
  }
}

function resolveEnvPath(envKey, fallbackPath) {
  const override = process.env[envKey]?.trim();
  return override && override.length > 0 ? override : fallbackPath;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function currentFiscalYear(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

function currentPeriod(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

async function createApiClient(baseUrl, token) {
  return {
    async request(method, pathname, body, expectedStatus = 200) {
      const headers = { Accept: "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";

      const response = await fetch(`${baseUrl}${pathname}`, {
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
        throw new Error(`${method} ${pathname} expected ${expectedStatus}, got ${response.status}: ${text.slice(0, 400)}`);
      }

      if (parsed && parsed.ok === false) {
        throw new Error(`${method} ${pathname} returned ${parsed.error?.code}: ${parsed.error?.message}`);
      }

      return parsed?.data;
    },
  };
}

async function ensureBucket(adminClient, bucketName) {
  const { data, error } = await adminClient.storage.listBuckets();
  if (error) throw error;
  if (data.some((bucket) => bucket.name === bucketName || bucket.id === bucketName)) return;
  const { error: createError } = await adminClient.storage.createBucket(bucketName, { public: true });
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
    if (error) throw new Error(`Failed to update auth user ${email}: ${error.message}`);
  }

  return userId;
}

async function ensureOrMigrateAuthUser(adminClient, dbClient, { email, aliases = [], password, fullName }) {
  const allEmails = [email, ...aliases].map((entry) => entry.toLowerCase());
  const lookup = await dbClient.query(
    "select id::text, email from auth.users where lower(email) = any($1::text[]) order by case when lower(email) = $2 then 0 else 1 end limit 1",
    [allEmails, email.toLowerCase()],
  );

  const existing = lookup.rows[0] ?? null;
  if (!existing) {
    return ensureAuthUser(adminClient, dbClient, { email, password, fullName });
  }

  const userId = existing.id;
  const { error } = await adminClient.auth.admin.updateUserById(userId, {
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, name: fullName },
    ban_duration: "none",
  });
  if (error) throw new Error(`Failed to update auth user ${email}: ${error.message}`);

  await dbClient.query(
    `
      update public.user_profiles
      set
        email = $2,
        full_name = $3,
        updated_at = now()
      where id = $1
    `,
    [userId, email, fullName],
  );

  return userId;
}

async function upsertAdminProfile(dbClient, { userId, email, fullName }) {
  await dbClient.query(
    `
      insert into public.user_profiles (
        id, company_id, full_name, email, role, status, invited_at, activated_at, disabled_at, updated_at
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

async function resetCompanyData(dbClient, companyId) {
  await dbClient.query(
    `
      delete from credit_note_line_items
      where credit_note_id in (
        select id from credit_notes where company_id = $1
      )
    `,
    [companyId],
  );
  await dbClient.query("delete from credit_notes where company_id = $1", [companyId]);
  await dbClient.query("delete from receipts where company_id = $1", [companyId]);
  await dbClient.query("delete from payments where company_id = $1", [companyId]);
  await dbClient.query(
    `
      delete from invoice_line_items
      where invoice_id in (
        select id from invoices where company_id = $1
      )
    `,
    [companyId],
  );
  await dbClient.query("delete from invoices where company_id = $1", [companyId]);
  await dbClient.query("delete from bills where company_id = $1", [companyId]);
  await dbClient.query("delete from customers where company_id = $1", [companyId]);
  await dbClient.query("delete from vendors where company_id = $1", [companyId]);
  await dbClient.query("delete from gst_filings where company_id = $1", [companyId]);
}

async function cleanupLegacySmokeDemoData(dbClient) {
  const result = await dbClient.query(
    `
      select id::text as id, email
      from companies
      where name ilike 'Smoke Demo %'
      order by created_at
    `,
  );

  if (result.rows.length === 0) return;

  const companyIds = result.rows.map((row) => row.id);

  for (const companyId of companyIds) {
    await resetCompanyData(dbClient, companyId);
  }

  await dbClient.query("delete from document_sequences where company_id = any($1::uuid[])", [companyIds]);
  await dbClient.query("delete from numbering_settings where company_id = any($1::uuid[])", [companyIds]);
  await dbClient.query("delete from user_profiles where company_id = any($1::uuid[])", [companyIds]);
  await dbClient.query("delete from companies where id = any($1::uuid[])", [companyIds]);
  await dbClient.query("delete from auth.users where lower(email) like 'smoke-%'");
}

async function signIn(anonClient, { email, password }) {
  const { data, error } = await anonClient.auth.signInWithPassword({ email, password });
  if (error || !data.session?.access_token) {
    throw new Error(`Failed to sign in ${email}: ${error?.message ?? "missing session"}`);
  }
  return data.session.access_token;
}

async function generateMagicLink(adminClient, email, redirectTo) {
  const { data, error } = await adminClient.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo },
  });
  if (error) throw error;
  return data.properties?.action_link ?? null;
}

async function findCompanyIdByName(dbClient, name) {
  const result = await dbClient.query(
    "select id::text from companies where name = $1 order by created_at desc limit 1",
    [name],
  );
  return result.rows[0]?.id ?? null;
}

async function createCompany(adminApi, dbClient, definition) {
  const existingId = await findCompanyIdByName(dbClient, definition.name);
  if (existingId) {
    await dbClient.query(
      `
        update companies
        set
          owner_name = $2,
          business_type = $3,
          gstin = $4,
          state = $5,
          phone = $6,
          email = $7,
          updated_at = now()
        where id = $1
      `,
      [
        existingId,
        definition.ownerName,
        definition.businessType,
        definition.gstin,
        definition.state,
        definition.phone,
        definition.ownerEmail,
      ],
    );
    return existingId;
  }

  const created = await adminApi.request(
    "POST",
    "/api/v1/admin/companies",
    {
      name: definition.name,
      owner_name: definition.ownerName,
      business_type: definition.businessType,
      gstin: definition.gstin,
      state: definition.state,
      phone: definition.phone,
      email: definition.ownerEmail,
    },
    201,
  );
  return created.company.id;
}

async function ensureBusinessUser(adminApi, companyId, user) {
  const current = await adminApi.request("GET", `/api/v1/admin/companies/${companyId}/users`);
  const existing = current.find((entry) => entry.email.toLowerCase() === user.email.toLowerCase());

  if (!existing) {
    const invited = await adminApi.request(
      "POST",
      `/api/v1/admin/companies/${companyId}/users`,
      {
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
      201,
    );
    return invited.user.id;
  }

  const patch = {};
  if (existing.role !== user.role) patch.role = user.role;
  if (existing.status !== "active") patch.status = "active";
  if (Object.keys(patch).length > 0) {
    await adminApi.request("PATCH", `/api/v1/admin/companies/${companyId}/users/${existing.id}`, patch);
  }
  return existing.id;
}

async function ensureCustomer(api, companyId, name, email, state, phone) {
  const existing = await api.request("GET", `/api/v1/customers?companyId=${companyId}`);
  const match = existing.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
  if (match) return match;

  return api.request("POST", "/api/v1/customers/upsert", {
    companyId,
    draft: {
      name,
      email,
      state,
      phone,
      payment_terms_days: 15,
    },
  });
}

async function ensureVendor(api, companyId, name, email, state, phone) {
  const existing = await api.request("GET", `/api/v1/vendors?companyId=${companyId}`);
  const match = existing.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
  if (match) return match;

  return api.request("POST", "/api/v1/vendors/upsert", {
    companyId,
    draft: {
      name,
      email,
      state,
      phone,
      payment_terms_days: 10,
    },
  });
}

async function createDemoFinance({ api, companyId, companyState, customer, vendor, today, nextWeek, amounts }) {
  const invoice = await api.request(
    "POST",
    "/api/v1/invoices",
    {
      companyId,
      companyState,
      form: {
        customer_name: customer.name,
        customer_id: customer.id,
        customer_email: customer.email,
        invoice_number: "",
        date: today,
        due_date: nextWeek,
        payment_terms: "Net 7",
        place_of_supply: companyState,
        reference_number: `DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        line_items: [
          {
            description: amounts.invoiceDescription,
            quantity: 1,
            rate: amounts.invoiceTaxable,
            amount: amounts.invoiceTaxable,
            gst_rate: 18,
          },
        ],
        notes: amounts.invoiceNotes,
        shipping_address: `${companyState} warehouse`,
        bank_details: "ProfitKeeper Demo Bank",
        status: "Draft",
        prepared_by_name: "Client Admin Demo",
      },
    },
    201,
  );

  const approvedInvoice = await api.request("POST", `/api/v1/invoices/${invoice.id}/approve`, { companyId });

  const receipt = await api.request(
    "POST",
    "/api/v1/receipts",
    {
      companyId,
      form: {
        receipt_type: "invoice",
        date: today,
        customer_id: customer.id,
        customer_name: customer.name,
        invoice_id: invoice.id,
        narration: amounts.receiptNarration,
        amount: amounts.receiptAmount,
        payment_mode: "NEFT",
        reference_number: `RCPT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        tds_amount: 0,
      },
    },
    201,
  );

  const bill = await api.request(
    "POST",
    "/api/v1/bills",
    {
      companyId,
      form: {
        vendor_id: vendor.id,
        vendor_name: vendor.name,
        date: today,
        due_date: nextWeek,
        gl_account: amounts.billAccount,
        gst_type: "CGST+SGST",
        gst_rate: 18,
        taxable_amount: amounts.billTaxable,
        notes: amounts.billNotes,
      },
    },
    201,
  );

  const payment = await api.request(
    "POST",
    "/api/v1/payments",
    {
      companyId,
      form: {
        payment_type: "bill",
        date: today,
        vendor_id: vendor.id,
        vendor_name: vendor.name,
        bill_id: bill.id,
        narration: amounts.paymentNarration,
        amount: amounts.paymentAmount,
        payment_mode: "UPI",
        reference_number: `PAY-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        tds_amount: 0,
      },
    },
    201,
  );

  const creditNote = amounts.creditTaxable
    ? await api.request(
        "POST",
        "/api/v1/credit-notes",
        {
          companyId,
          companyState,
          form: {
            invoice_id: invoice.id,
            invoice_number: approvedInvoice.invoice_number,
            date: today,
            customer_name: customer.name,
            place_of_supply: companyState,
            reason: amounts.creditReason,
            line_items: [
              {
                description: amounts.creditReason,
                quantity: 1,
                rate: amounts.creditTaxable,
                amount: amounts.creditTaxable,
                gst_rate: 18,
              },
            ],
            notes: amounts.creditReason,
          },
        },
        201,
      )
    : null;

  return {
    invoice,
    approvedInvoice,
    receipt,
    bill,
    payment,
    creditNote,
  };
}

async function ageCompanyActivity(dbClient, companyId, daysAgo) {
  const interval = `${daysAgo} days`;
  await dbClient.query("update invoices set updated_at = now() - $2::interval where company_id = $1", [companyId, interval]);
  await dbClient.query("update bills set updated_at = now() - $2::interval where company_id = $1", [companyId, interval]);
  await dbClient.query("update receipts set created_at = now() - $2::interval where company_id = $1", [companyId, interval]);
  await dbClient.query("update payments set created_at = now() - $2::interval where company_id = $1", [companyId, interval]);
}

async function seedAccessRequests(dbClient) {
  const demoRequests = [
    {
      requested_name: "Ritika Mehra",
      email: "ritika.mehra@nexusretail.example",
      phone: "9876501001",
      status: "open",
      reviewed_by: null,
      reviewed_at: null,
    },
    {
      requested_name: "Vikram Sethi",
      email: "vikram.sethi@urbanliving.example",
      phone: "9876501002",
      status: "open",
      reviewed_by: null,
      reviewed_at: null,
    },
    {
      requested_name: "Neeraj Bhat",
      email: "neeraj.bhat@easternmills.example",
      phone: "9876501003",
      status: "reviewed",
      reviewed_by: null,
      reviewed_at: new Date().toISOString(),
    },
  ];

  const legacyEmails = [
    "ritika.followup.demo@profitkeeper.app",
    "vikram.followup.demo@profitkeeper.app",
    "neeraj.followup.demo@profitkeeper.app",
  ];

  await dbClient.query(
    `delete from access_requests where lower(email) = any($1::text[])`,
    [[...legacyEmails, ...demoRequests.map((request) => request.email.toLowerCase())]],
  );

  for (const request of demoRequests) {
    await dbClient.query(
      `
        insert into access_requests (
          requested_name,
          email,
          phone,
          status,
          reviewed_by,
          reviewed_at,
          created_at,
          updated_at
        )
        values ($1, $2, $3, $4, $5, $6, now(), now())
      `,
      [
        request.requested_name,
        request.email,
        request.phone,
        request.status,
        request.reviewed_by,
        request.reviewed_at,
      ],
    );
  }
}

const preferredBackendEnv = (await pathExists("apps/backend/.env.demo")) ? "apps/backend/.env.demo" : "apps/backend/.env";
const backendEnvFile = resolveEnvPath("BACKEND_ENV_FILE", preferredBackendEnv);
const backendFileEnv = await loadEnv(backendEnvFile);
const frontendAppUrl = process.env.DEMO_FRONTEND_BASE_URL?.trim() || backendFileEnv.APP_URL || "http://localhost:3000";
const backendEnv = {
  baseUrl: process.env.DEMO_BACKEND_BASE_URL?.trim() || `http://localhost:${backendFileEnv.PORT || "4000"}`,
  supabaseUrl: backendFileEnv.SUPABASE_URL,
  anonKey: backendFileEnv.SUPABASE_ANON_KEY,
  serviceRoleKey: backendFileEnv.SUPABASE_SERVICE_ROLE_KEY,
  databaseUrl: backendFileEnv.DATABASE_URL,
  pgSsl: backendFileEnv.PGSSL === "true",
};

const adminClient = createClient(backendEnv.supabaseUrl, backendEnv.serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const anonClient = createClient(backendEnv.supabaseUrl, backendEnv.anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const dbClient = new Client({
  connectionString: backendEnv.databaseUrl,
  ssl: backendEnv.pgSsl ? { rejectUnauthorized: false } : false,
});

const password = "DemoPass_20260503!";
const fiscalYear = currentFiscalYear();
const gstPeriod = currentPeriod();
const today = new Date().toISOString().slice(0, 10);
const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const accounts = {
  admin: {
    email: "portfolio.admin@profitkeeper.example",
    aliases: ["client-admin-demo@profitkeeper.app"],
    fullName: "Portfolio Admin",
  },
  asterOwner: {
    email: "neha.sharma@asterconsulting.example",
    aliases: ["aster-owner-demo@profitkeeper.app"],
    fullName: "Neha Sharma",
  },
  asterAccountant: {
    email: "arjun.mehta@asterconsulting.example",
    aliases: ["aster-accountant-demo@profitkeeper.app"],
    fullName: "Arjun Mehta",
  },
  asterViewer: {
    email: "kavya.rao@asterconsulting.example",
    aliases: ["aster-viewer-demo@profitkeeper.app"],
    fullName: "Kavya Rao",
  },
  blueOwner: {
    email: "rohit.jain@bluepeaktraders.example",
    aliases: ["bluepeak-owner-demo@profitkeeper.app"],
    fullName: "Rohit Jain",
  },
  cedarOwner: {
    email: "meera.pillai@cedarmanufacturing.example",
    aliases: ["cedar-owner-demo@profitkeeper.app"],
    fullName: "Meera Pillai",
  },
};

const companies = [
  {
    key: "aster",
    name: "Aster Consulting LLP",
    ownerName: accounts.asterOwner.fullName,
    ownerEmail: accounts.asterOwner.email,
    businessType: "Consulting",
    gstin: "29AAICA1234B1ZX",
    state: "Karnataka",
    phone: "9876500001",
  },
  {
    key: "bluepeak",
    name: "BluePeak Traders",
    ownerName: accounts.blueOwner.fullName,
    ownerEmail: accounts.blueOwner.email,
    businessType: "Wholesale",
    gstin: "27AACCB2345D1ZQ",
    state: "Maharashtra",
    phone: "9876500002",
  },
  {
    key: "cedar",
    name: "Cedar Manufacturing Co",
    ownerName: accounts.cedarOwner.fullName,
    ownerEmail: accounts.cedarOwner.email,
    businessType: "Manufacturing",
    gstin: "33AACCC3456E1ZR",
    state: "Tamil Nadu",
    phone: "9876500003",
  },
];

try {
  await dbClient.connect();
  await cleanupLegacySmokeDemoData(dbClient);
  await ensureBucket(adminClient, "company-logos");

  const adminUserId = await ensureOrMigrateAuthUser(adminClient, dbClient, {
    email: accounts.admin.email,
    aliases: accounts.admin.aliases,
    password,
    fullName: accounts.admin.fullName,
  });
  await upsertAdminProfile(dbClient, {
    userId: adminUserId,
    email: accounts.admin.email,
    fullName: accounts.admin.fullName,
  });

  for (const account of Object.values(accounts)) {
    if (account.email === accounts.admin.email) continue;
    await ensureOrMigrateAuthUser(adminClient, dbClient, {
      email: account.email,
      aliases: account.aliases,
      password,
      fullName: account.fullName,
    });
  }

  const adminToken = await signIn(anonClient, { email: accounts.admin.email, password });
  const adminApi = await createApiClient(backendEnv.baseUrl, adminToken);
  const me = await adminApi.request("GET", "/api/v1/auth/me");
  assert(me.role === "admin", "Demo admin was not provisioned correctly.");

  const companyIds = {};
  for (const definition of companies) {
    companyIds[definition.key] = await createCompany(adminApi, dbClient, definition);
    await resetCompanyData(dbClient, companyIds[definition.key]);
  }

  await ensureBusinessUser(adminApi, companyIds.aster, {
    fullName: accounts.asterAccountant.fullName,
    email: accounts.asterAccountant.email,
    role: "accountant",
  });
  await ensureBusinessUser(adminApi, companyIds.aster, {
    fullName: accounts.asterViewer.fullName,
    email: accounts.asterViewer.email,
    role: "viewer",
  });

  await adminApi.request("PATCH", "/api/v1/admin/gst/status", {
    companyId: companyIds.aster,
    period: gstPeriod,
    field: "gstr1_status",
    value: "Filed",
  });
  await adminApi.request("PATCH", "/api/v1/admin/gst/status", {
    companyId: companyIds.aster,
    period: gstPeriod,
    field: "gstr3b_status",
    value: "Pending",
  });
  await adminApi.request("PATCH", "/api/v1/admin/gst/status", {
    companyId: companyIds.bluepeak,
    period: gstPeriod,
    field: "gstr1_status",
    value: "Pending",
  });
  await adminApi.request("PATCH", "/api/v1/admin/gst/status", {
    companyId: companyIds.cedar,
    period: gstPeriod,
    field: "gstr3b_status",
    value: "Overdue",
  });

  const asterOwnerToken = await signIn(anonClient, { email: accounts.asterOwner.email, password });
  const asterOwnerApi = await createApiClient(backendEnv.baseUrl, asterOwnerToken);
  const asterCustomer = await ensureCustomer(
    asterOwnerApi,
    companyIds.aster,
    "Nimbus Retail Pvt Ltd",
    "ap@nimbus-retail.example",
    "Karnataka",
    "9001001001",
  );
  const asterVendor = await ensureVendor(
    asterOwnerApi,
    companyIds.aster,
    "Metro Supply House",
    "finance@metrosupply.example",
    "Karnataka",
    "9001001002",
  );
  const asterFlows = await createDemoFinance({
    api: asterOwnerApi,
    companyId: companyIds.aster,
    companyState: "Karnataka",
    customer: asterCustomer,
    vendor: asterVendor,
    today,
    nextWeek,
    amounts: {
      invoiceDescription: "Monthly bookkeeping retainer",
      invoiceTaxable: 125000,
      invoiceNotes: "Monthly bookkeeping and MIS support",
      receiptNarration: "Retainer payment received",
      receiptAmount: 98000,
      billAccount: "Software & tools",
      billTaxable: 18000,
      billNotes: "Annual SaaS renewal",
      paymentNarration: "Software vendor settlement",
      paymentAmount: 12000,
      creditTaxable: 5000,
      creditReason: "Service quality adjustment",
    },
  });

  const blueOwnerToken = await signIn(anonClient, { email: accounts.blueOwner.email, password });
  const blueOwnerApi = await createApiClient(backendEnv.baseUrl, blueOwnerToken);
  const blueCustomer = await ensureCustomer(
    blueOwnerApi,
    companyIds.bluepeak,
    "Summit Bazaar",
    "owner@summitbazaar.example",
    "Maharashtra",
    "9002002001",
  );
  const blueVendor = await ensureVendor(
    blueOwnerApi,
    companyIds.bluepeak,
    "Parcel Logistics Co",
    "ops@parcellogistics.example",
    "Maharashtra",
    "9002002002",
  );
  await createDemoFinance({
    api: blueOwnerApi,
    companyId: companyIds.bluepeak,
    companyState: "Maharashtra",
    customer: blueCustomer,
    vendor: blueVendor,
    today,
    nextWeek,
    amounts: {
      invoiceDescription: "Electronics distribution batch",
      invoiceTaxable: 48000,
      invoiceNotes: "Trading cycle dispatch invoice",
      receiptNarration: "Partial collection received",
      receiptAmount: 25000,
      billAccount: "Freight",
      billTaxable: 18000,
      billNotes: "Dispatch charges",
      paymentNarration: "Freight vendor payment",
      paymentAmount: 22000,
      creditTaxable: 0,
      creditReason: "",
    },
  });

  const cedarOwnerToken = await signIn(anonClient, { email: accounts.cedarOwner.email, password });
  const cedarOwnerApi = await createApiClient(backendEnv.baseUrl, cedarOwnerToken);
  const cedarCustomer = await ensureCustomer(
    cedarOwnerApi,
    companyIds.cedar,
    "Industrial Works India",
    "procurement@industrialworks.example",
    "Tamil Nadu",
    "9003003001",
  );
  const cedarVendor = await ensureVendor(
    cedarOwnerApi,
    companyIds.cedar,
    "Prime Raw Materials",
    "sales@primeraw.example",
    "Tamil Nadu",
    "9003003002",
  );
  await createDemoFinance({
    api: cedarOwnerApi,
    companyId: companyIds.cedar,
    companyState: "Tamil Nadu",
    customer: cedarCustomer,
    vendor: cedarVendor,
    today,
    nextWeek,
    amounts: {
      invoiceDescription: "Custom fabrication order",
      invoiceTaxable: 30000,
      invoiceNotes: "Fabrication order under follow-up",
      receiptNarration: "Initial receipt received",
      receiptAmount: 8000,
      billAccount: "Raw materials",
      billTaxable: 52000,
      billNotes: "Inventory purchase",
      paymentNarration: "Supplier advance",
      paymentAmount: 41000,
      creditTaxable: 0,
      creditReason: "",
    },
  });
  await ageCompanyActivity(dbClient, companyIds.cedar, 21);
  await seedAccessRequests(dbClient);

  const magicLink = await generateMagicLink(adminClient, accounts.admin.email, `${frontendAppUrl}/auth/callback`);

  const result = {
    ok: true,
    backendEnvFile,
    demoAdmin: {
      email: accounts.admin.email,
      password,
      magicLink,
    },
    companies: companyIds,
    gstPeriod,
    fiscalYear,
    sampleRefs: {
      asterInvoiceId: asterFlows.invoice.id,
      asterBillId: asterFlows.bill.id,
    },
  };

  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error("DEMO_SEED_FAILED");
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
} finally {
  await dbClient.end().catch(() => null);
}
