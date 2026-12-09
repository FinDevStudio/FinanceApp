// Runs a job on your running app:  npm run job -- gold --dry
// Reads CRON_SECRET and APP_URL from .env or .env.local.
import { existsSync, readFileSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && !(match[1] in process.env)) process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

const [job, ...flags] = process.argv.slice(2);
if (!job || !process.env.CRON_SECRET) {
  console.error(job ? "Add CRON_SECRET (16 or more characters) to .env" : "Usage: npm run job -- nav|gold|ipo|ipo_gmp|backfill|email [--dry]");
  process.exit(2);
}
const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const response = await fetch(`${base}/api/cron/${job}${flags.includes("--dry") ? "?dry=1" : ""}`, {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
});
console.log(await response.text());
process.exit(response.ok ? 0 : 1);
