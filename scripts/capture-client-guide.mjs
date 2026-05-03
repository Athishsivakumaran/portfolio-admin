import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const outputDir = path.join(repoRoot, "docs", "client-guide", "assets");
const screenshotDir = path.join(outputDir, "screenshots");
const videoDir = path.join(outputDir, "videos");

function parseEnv(raw) {
  return Object.fromEntries(
    raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const index = line.indexOf("=");
        return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
      }),
  );
}

async function loadEnv(relativePath) {
  return parseEnv(await fs.readFile(path.join(repoRoot, relativePath), "utf8"));
}

function resolveEnvPath(envKey, fallbackPath) {
  const override = process.env[envKey]?.trim();
  return override && override.length > 0 ? override : fallbackPath;
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function getSession(env, email, password) {
  const client = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    throw new Error(`Failed to sign in ${email}: ${error?.message ?? "missing session"}`);
  }
  return data.session;
}

function getSessionStorageKey(supabaseUrl) {
  const ref = new URL(supabaseUrl).hostname.split(".")[0];
  return `sb-${ref}-auth-token`;
}

async function createContext(playwright, config, session) {
  const browser = await playwright.chromium.launch({
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1512, height: 982 },
    deviceScaleFactor: 1,
    recordVideo: {
      dir: videoDir,
      size: { width: 1280, height: 800 },
    },
  });

  return { browser, context };
}

async function bootstrapCapturedSession(page, config, session) {
  await page.goto(config.baseUrl, { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ({ storageKey, sessionData }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(sessionData));
    },
    {
      storageKey: getSessionStorageKey(config.supabaseUrl),
      sessionData: session,
    },
  );
}

async function captureAdminScreens(playwright, config, session, companyId) {
  const { browser, context } = await createContext(playwright, config, session);
  const page = await context.newPage();
  await bootstrapCapturedSession(page, config, session);
  await page.goto(`${config.baseUrl}/admin`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=All Businesses");
  await page.screenshot({
    path: path.join(screenshotDir, "admin-overview.png"),
    clip: { x: 0, y: 0, width: 1512, height: 430 },
  });

  await page.click("text=Add Business");
  await page.waitForSelector("text=Business Name");
  await page.fill('input[placeholder="Acme Pvt Ltd"]', "Northwind Advisory LLP");
  await page.fill('input[placeholder="Rajesh Kumar"]', "Anita Iyer");
  await page.fill('input[placeholder="Retail / SaaS / …"]', "Advisory");
  await page.fill('input[placeholder="contact@business.com"]', "anita@northwind.example");
  await page.screenshot({
    path: path.join(screenshotDir, "admin-add-business-modal.png"),
    fullPage: false,
  });
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForTimeout(300);

  await page
    .locator("tr", { hasText: companyId.name })
    .getByRole("button", { name: "View" })
    .click();
  await page.waitForURL(`**/admin/${companyId.id}`);
  await page.waitForSelector("text=Team Members");
  await page.screenshot({
    path: path.join(screenshotDir, "admin-business-detail.png"),
    clip: { x: 0, y: 0, width: 1512, height: 760 },
  });

  await page.click("text=Invite User");
  await page.waitForSelector("text=Invite Business User");
  await page.fill('input[placeholder="Ananya Sharma"]', "Kiran Rao");
  await page.fill('input[placeholder="ananya@client.com"]', "kiran@aster.example");
  await page.selectOption("select", "viewer");
  await page.screenshot({
    path: path.join(screenshotDir, "admin-invite-user-modal.png"),
    fullPage: false,
  });
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForTimeout(300);

  await page.getByRole("button", { name: "Edit" }).first().click();
  await page.waitForSelector("text=Edit Team Member");
  await page.screenshot({
    path: path.join(screenshotDir, "admin-edit-user-modal.png"),
    fullPage: false,
  });
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForTimeout(300);

  await page.goto(`${config.baseUrl}/admin/gst`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=GST Overview");
  await page.screenshot({ path: path.join(screenshotDir, "admin-gst.png"), fullPage: false });

  await page.goto(`${config.baseUrl}/admin/access-requests`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Access Requests");
  await page.screenshot({
    path: path.join(screenshotDir, "admin-access-requests.png"),
    fullPage: false,
  });

  await page.goto(`${config.baseUrl}/admin`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await page.mouse.wheel(0, 650);
  await page.waitForTimeout(700);

  await context.close();

  const videos = await fs.readdir(videoDir);
  const latest = videos
    .map((file) => ({ file, time: fs.stat(path.join(videoDir, file)).then((stat) => stat.mtimeMs) }));
  const resolved = await Promise.all(latest.map(async ({ file, time }) => ({ file, time: await time })));
  const newest = resolved.sort((a, b) => b.time - a.time)[0]?.file;
  if (newest) {
    await fs.rename(path.join(videoDir, newest), path.join(videoDir, "admin-walkthrough.webm")).catch(() => null);
  }

  await browser.close();
}

async function captureOwnerScreens(playwright, config, session) {
  const { browser, context } = await createContext(playwright, config, session);
  const page = await context.newPage();
  await bootstrapCapturedSession(page, config, session);
  await page.goto(`${config.baseUrl}/dashboard`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Dashboard");
  await page.screenshot({ path: path.join(screenshotDir, "app-dashboard.png"), fullPage: false });

  await page.goto(`${config.baseUrl}/sales`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=No invoices found", { state: "detached", timeout: 15000 }).catch(() => null);
  await page.waitForSelector("text=Invoice");
  await page.screenshot({ path: path.join(screenshotDir, "app-sales.png"), fullPage: false });

  await page.goto(`${config.baseUrl}/purchases`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Purchases");
  await page.screenshot({ path: path.join(screenshotDir, "app-purchases.png"), fullPage: false });

  await page.goto(`${config.baseUrl}/reports`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Reports");
  await page.screenshot({ path: path.join(screenshotDir, "app-reports.png"), fullPage: false });

  await page.goto(`${config.baseUrl}/settings`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Company Settings");
  await page.screenshot({ path: path.join(screenshotDir, "app-settings.png"), fullPage: false });

  await page.goto(`${config.baseUrl}/sales`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await page.mouse.wheel(0, 450);
  await page.waitForTimeout(700);

  await context.close();

  const videos = await fs.readdir(videoDir);
  const latest = videos
    .map((file) => ({ file, time: fs.stat(path.join(videoDir, file)).then((stat) => stat.mtimeMs) }));
  const resolved = await Promise.all(latest.map(async ({ file, time }) => ({ file, time: await time })));
  const candidates = resolved.sort((a, b) => b.time - a.time).map((entry) => entry.file);
  const ownerVideo = candidates.find((file) => file !== "admin-walkthrough.webm");
  if (ownerVideo) {
    await fs.rename(path.join(videoDir, ownerVideo), path.join(videoDir, "operations-walkthrough.webm")).catch(() => null);
  }

  await browser.close();
}

const backendEnvFile = resolveEnvPath("BACKEND_ENV_FILE", "apps/backend/.env");
const frontendEnvFile = resolveEnvPath("FRONTEND_ENV_FILE", "apps/frontend/.env");
const backendEnv = await loadEnv(backendEnvFile);
const frontendEnv = await loadEnv(frontendEnvFile);

const config = {
  baseUrl: "http://localhost:3000",
  supabaseUrl: backendEnv.SUPABASE_URL,
  anonKey: backendEnv.SUPABASE_ANON_KEY,
};

const adminSession = await getSession(backendEnv, "client-admin-demo@profitkeeper.app", "DemoPass_20260503!");
const ownerSession = await getSession(backendEnv, "aster-owner-demo@profitkeeper.app", "DemoPass_20260503!");

await ensureDir(screenshotDir);
await ensureDir(videoDir);

const seedDataPath = path.join(repoRoot, ".client-demo-seed.json");
let seedData = null;
try {
  seedData = JSON.parse(await fs.readFile(seedDataPath, "utf8"));
} catch {
  seedData = null;
}

const companyId = seedData?.companies?.aster
  ? { id: seedData.companies.aster, name: "Aster Consulting LLP" }
  : { id: "5ce8944a-6ffe-49ba-80db-eecf5e816f9b", name: "Aster Consulting LLP" };

const playwright = await import("playwright-core");

await captureAdminScreens(playwright, config, adminSession, companyId);
await captureOwnerScreens(playwright, config, ownerSession);

console.log(
  JSON.stringify(
    {
      ok: true,
      screenshots: await fs.readdir(screenshotDir),
      videos: await fs.readdir(videoDir),
      backendEnvFile,
      frontendEnvFile,
      frontendBaseUrl: config.baseUrl,
      apiBaseUrl: frontendEnv.NEXT_PUBLIC_API_URL,
    },
    null,
    2,
  ),
);
