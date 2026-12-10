// Creates an admin, or makes an existing account one:  npm run make-admin -- you@example.com
// The password is typed here and sent only to your Supabase project. It is never saved in a file.
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && !(match[1] in process.env)) process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

const email = process.argv[2]?.trim().toLowerCase();
const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!email?.includes("@")) { console.error("Usage: npm run make-admin -- you@example.com"); process.exit(2); }
if (!url || !key) { console.error("Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env"); process.exit(2); }

function askHidden(question) {
  const input = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    // The question is printed first; after that nothing typed is shown.
    process.stdout.write(question);
    input._writeToOutput = () => {};
    input.question("", (answer) => { input.close(); process.stdout.write("\n"); resolve(answer); });
  });
}

const db = createClient(url, key, { auth: { persistSession: false } });
let existing;
for (let page = 1; !existing; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (error) { console.error(error.message); process.exit(1); }
  existing = data.users.find((user) => user.email?.toLowerCase() === email);
  if (data.users.length < 200) break;
}

const password = await askHidden(existing ? "New password (press Enter to keep the current one): " : "Password (8 or more characters): ");
if ((!existing || password) && password.length < 8) { console.error("The password needs at least 8 characters. Nothing was changed."); process.exit(1); }

const fields = { email_confirm: true, app_metadata: { ...existing?.app_metadata, role: "admin" }, ...(password && { password }) };
const { error } = existing ? await db.auth.admin.updateUserById(existing.id, fields) : await db.auth.admin.createUser({ email, ...fields });
if (error) { console.error(error.message); process.exit(1); }
console.log(`${email} is now an admin. Sign out and in again if already signed in.`);
