/**
 * Gets what every fund holds from the fund houses' monthly portfolio files.
 *
 *   npm run holdings                 last month
 *   npm run holdings -- 2026-10      a month of your choice
 *   npm run holdings -- --house=sbi  only some fund houses
 *   npm run holdings -- --offline    read the files already downloaded, request nothing but AMFI's list
 *
 * The spreadsheet reader in vendor/ comes from an MIT licensed project (see vendor/LICENSE).
 * This script says plainly that it is a script. A site that refuses it, or whose rules disallow
 * robots, is left alone: put its file in work/raw/<month>/<fund house>/ and run again.
 */
const fs = require("fs"), path = require("path");
const WORK = path.join(__dirname, "work");
process.env.MFDATA_ROOT = WORK;
fs.mkdirSync(WORK, { recursive: true });
fs.copyFileSync(path.join(__dirname, "vendor", "fund-houses.json"), path.join(WORK, "fund-houses.json"));

const F = require("./vendor/src/core"), RT = require("./vendor/src/runtime"), H = require("./vendor/src/houses");
const A = require("./vendor/src/amfi"), fetcher = require("./vendor/src/fetch"), reader = require("./vendor/src/read");

/** Downloaded by hand. Found by checking each site; do not work around these. */
const BY_HAND = {
  "hdfc": "refuses automated requests",
  "tata": "refuses automated requests",
  "edelweiss": "refuses automated requests",
  "whiteoak-capital": "refuses automated requests",
  "mirae-asset": "its site rules disallow robots",
  "mahindra-manulife": "asks a person to confirm a disclaimer first",
};

const get = (url) => RT.UrlFetchApp.fetch(url, { headers: { "User-Agent": F.FH_UA }, muteHttpExceptions: true });

const robots = {};
/** Follows the site's robots.txt rules for any robot. */
function robotsAllow(address) {
  const url = new URL(address);
  if (robots[url.origin] === undefined) {
    let text = "";
    try { const res = get(url.origin + "/robots.txt"); if (res.getResponseCode() === 200) text = res.getContentText(); } catch { text = ""; }
    const rules = [];
    let agents = [], inRules = false;
    for (const line of text.split(/\r?\n/)) {
      const m = line.replace(/#.*/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
      if (!m) continue;
      const key = m[1].toLowerCase();
      if (key === "user-agent") {
        if (inRules) { agents = []; inRules = false; }
        agents.push(m[2].toLowerCase());
      } else if (key === "allow" || key === "disallow") {
        inRules = true;
        if (agents.includes("*") && m[2]) rules.push({ allow: key === "allow", path: m[2] });
      }
    }
    robots[url.origin] = rules;
  }
  const target = decodeURI(url.pathname) + url.search;
  let best = { length: -1, allow: true };
  for (const rule of robots[url.origin]) {
    const pattern = rule.path.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*").replace(/\\\$$/, "$");
    if (new RegExp("^" + pattern).test(target) && (rule.path.length > best.length || (rule.path.length === best.length && rule.allow))) best = { length: rule.path.length, allow: rule.allow };
  }
  return best.allow;
}

/** Why a fund house should not be requested at all, or "". */
function offLimits(house) {
  if (BY_HAND[house.id]) return BY_HAND[house.id];
  const page = String(house.page).split(/\s+/).find((t) => /^https?:\/\//i.test(t)) || house.site;
  const fixed = /^https?:\/\//i.test(house.format) ? house.format.split(/[{|]/)[0].trim() : "";
  try {
    for (const address of [page, house.site, fixed].filter(Boolean)) if (!robotsAllow(address)) return "its site rules disallow robots";
    if (page) {
      const code = get(page).getResponseCode();
      if (code === 401 || code === 403 || code === 429) return `refused this script (HTTP ${code})`;
    }
  } catch (error) {
    return "";
  }
  return "";
}

async function main() {
  const args = process.argv.slice(2);
  const offline = args.includes("--offline");
  const noBrowser = args.includes("--no-browser");
  const only = args.find((a) => a.startsWith("--house="))?.slice(8).split(",");
  const asked = args.find((a) => /^\d{4}-\d{2}$/.test(a));
  const month = asked ? F.fhParseKey_(asked) : F.fhPrevMonth_(F.fhMonthOf_(new Date()));
  const key = F.fhKey_(month);

  const all = H.load();
  for (const id of Object.keys(BY_HAND)) if (!all.some((h) => h.id === id)) throw new Error(`No fund house called "${id}"`);
  const houses = only ? all.filter((h) => only.includes(h.id)) : all;
  RT.timeoutSec = 90;

  const funds = A.refreshFunds((line) => console.log(line));
  const context = { mf: A.matchModel(funds), caps: {} };

  const outFile = path.join(WORK, "out", `${key}.json`);
  const saved = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : { month: key, schemes: [], houses: {} };
  let session = null;

  for (const house of houses) {
    const dir = reader.houseDir(key, house.id);
    const status = { name: house.name, how: "", note: "", files: 0, schemes: 0, rejected: 0 };
    // Reading files already here says nothing new about how they got here.
    const before = saved.houses[house.id];
    if (offline && before) Object.assign(status, { how: before.how, note: before.note });
    try {
      if (!offline) {
        const have = reader.readManifest(dir);
        const done = have && have.status === "OK" && have.files.length;
        const blocked = done ? "" : offLimits(house);
        if (done) status.how = have.files.some((f) => f.via === "browser") ? "browser" : "script";
        else if (blocked) { status.how = "by hand"; status.note = blocked; }
        else {
          RT.trace = [];
          const result = fetcher.fetchHouse(house, month, {});
          const refused = RT.trace.find((r) => r.code === 401 || r.code === 403 || r.code === 429);
          RT.trace = null;
          if (result.status === "OK" || result.status === "SKIPPED") status.how = "script";
          // A refusal is final. The browser is only for pages that need clicking.
          else if (refused) { status.how = "by hand"; status.note = `refused a request (HTTP ${refused.code})`; }
          else if (!noBrowser && house.browser) {
            const browser = require("./vendor/src/browser");
            session = session || (await browser.start({ headless: true }));
            if (session.error) status.note = session.error;
            else {
              const tried = await browser.fetchHouse(session, house, month, result.dir, result.man);
              if (tried.status === "OK" || tried.status === "PARTIAL") status.how = "browser";
              else status.note = tried.detail;
            }
          } else status.note = result.detail;
        }
      }
      status.files = reader.filesIn(dir).length;
      if (status.files) {
        if (!status.how || status.how === "by hand") Object.assign(status, { how: "file added by hand", note: "" });
        const got = reader.readHouse(house, key, context);
        // A portfolio that does not add up to about 100% is not trusted, and the saved one is kept.
        const good = got.schemes.filter((s) => s.total >= 95 && s.total <= 105);
        status.schemes = good.length;
        status.rejected = got.schemes.length - good.length + got.notSaved.length;
        if (good.length) {
          saved.schemes = saved.schemes.filter((s) => s.house !== house.id).concat(good.map((s) => ({
            house: house.id, houseName: house.name, id: s.id, name: s.name, amfiCodes: s.amfiCodes, total: s.total, source: s.source,
            holdings: s.holdings.map((h) => ({ name: h.name, isin: h.isin, industry: h.industry, asset: h.asset, weight: h.weight })),
          })));
        }
      }
    } catch (error) {
      status.note = String(error && error.message || error).slice(0, 200);
    }
    saved.houses[house.id] = status;
    console.log(`${house.name.padEnd(38).slice(0, 38)} ${(status.how || "not fetched").padEnd(19)} ${String(status.files).padStart(4)} files ${String(status.schemes).padStart(5)} schemes  ${status.note}`);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(saved));
  }
  if (session && session.close) await session.close();
  const codes = new Set(saved.schemes.flatMap((s) => s.amfiCodes));
  console.log(`\n${key}: ${saved.schemes.length} portfolios covering ${codes.size} fund codes. Saved to ${path.relative(process.cwd(), outFile)}`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
