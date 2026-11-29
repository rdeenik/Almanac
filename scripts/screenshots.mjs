// Screenshot set for visual review: partner and seller portals at steps 1-3, the seller chat before and after
// "Create quote", and the Almanac components page, each at 1440 and 400 px wide. Headless Chrome over the
// DevTools protocol; no extra dependencies.
//
//   node scripts/screenshots.mjs [--base local|live] [--out <dir>] [--set portals|platform]
//
// --set platform shoots the Almanac public pages and the admin instead (the admin only locally, where the
// dev bypass signs you in; live it is behind Cloudflare Access).
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const base = opt("--base", "local");
const set = opt("--set", "portals");
const out = resolve(opt("--out", "screenshots"));
const U = base === "live"
  ? { partner: "https://partner-portal.rdeenik.workers.dev", seller: "https://seller-portal.rdeenik.workers.dev", almanac: "https://almanac-registry.rdeenik.workers.dev" }
  : { partner: "http://localhost:8801", seller: "http://localhost:8802", almanac: "http://localhost:8787", admin: "http://localhost:8788" };
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync(out, { recursive: true });

const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "shots-"))}`, "--hide-scrollbars", "--no-first-run", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 150 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); } catch { await sleep(200); }
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
const waitFor = async (expr, ms = 10000) => { for (let t = 0; t < ms; t += 200) { if (await evaluate(`!!(${expr})`)) return true; await sleep(200); } throw new Error(`timed out waiting for ${expr}`); };

async function shot(name, width) {
  await sleep(400);
  const height = await evaluate("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)");
  await send("Emulation.setDeviceMetricsOverride", { width, height: Math.min(Math.max(height, 700), 2400), deviceScaleFactor: 1, mobile: width < 600 });
  await sleep(300);
  const { result } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  writeFileSync(join(out, `${name}-${width}.png`), Buffer.from(result.data, "base64"));
  console.log(`saved ${name}-${width}.png`);
}
async function open(url, width, ready) {
  await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
  await send("Page.navigate", { url });
  await waitFor("document.readyState === 'complete'");
  await waitFor(ready);
  // Fonts loaded before the picture.
  await evaluate("document.fonts.ready.then(() => true)");
}
const click = (selectorExpr) => evaluate(`(${selectorExpr})?.click() ?? true`);

await send("Page.enable");
await send("Runtime.enable");
const PLATFORM_PAGES = [
  ["almanac-home", "/", "document.querySelector('dl dd')"],
  ["almanac-services", "/services", "document.querySelector('main a[href^=\"/services/\"]')"],
  ["almanac-service", "/services/sales.quote", "document.querySelector('main h1')"],
  ["almanac-components", "/components", "document.querySelector('.gallery-cell .ep-surface')"],
  ["almanac-design", "/design", "document.querySelector('main table')"],
  ["almanac-packages", "/packages", "document.querySelector('main pre')"],
  ["almanac-skills", "/skills", "document.querySelector('main a[download]')"],
];
const ADMIN_PAGES = ["/", "/services", "/apps", "/apps/portal.partner", "/builders", "/domains", "/credentials", "/audit"];
for (const width of [1440, 400]) {
  if (set === "platform") {
    for (const [name, path, ready] of PLATFORM_PAGES) { await open(`${U.almanac}${path}`, width, ready); await shot(name, width); }
    if (U.admin) for (const path of ADMIN_PAGES) { await open(`${U.admin}${path}`, width, "document.querySelector('main')"); await shot(`admin${path.replace(/\//g, "-").replace(/-$/, "") || "-overview"}`, width); }
    continue;
  }
  for (const portal of ["partner", "seller"]) {
    for (const step of [1, 2, 3]) {
      await open(`${U[portal]}/quote/Q-1042?step=${step}`, width, "document.querySelector('.ep-stepper, .ep2-stepper')");
      await shot(`${portal}-step${step}`, width);
    }
  }
  // Seller chat: send the sizing request, then create the quote. At 400 px the chat panel sits below the page.
  await open(`${U.seller}/`, width, "document.querySelector('.chat-form input')");
  await evaluate(`(() => { const i = document.querySelector('.chat-form input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'Size 350 TB for VMware, 3 years'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await click("document.querySelector('.chat-form button')");
  await waitFor("document.querySelector('.chat-agent .ep-table, .chat-agent .ep2-table')");
  await shot("seller-chat", width);
  await click("[...document.querySelectorAll('.chat-agent button')].find((b) => b.textContent.includes('Create quote'))");
  await waitFor("[...document.querySelectorAll('.chat-agent button')].some((b) => b.textContent.includes('Open quote'))");
  await shot("seller-chat-created", width);
  await open(`${U.almanac}/components`, width, "document.querySelector('.gallery-cell .ep-surface')");
  await shot("almanac-components", width);
}
ws.close();
chrome.kill();
