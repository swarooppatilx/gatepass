// Grants a role to an existing user. Roles can't be set through the public API by design.
//   npm run admin:promote -- you@example.com            (local D1, admin)
//   npm run admin:promote -- you@example.com admin --remote
import { execFileSync } from "node:child_process";

const [email, role = "admin", target = "--local"] = process.argv.slice(2);
const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/; // strict on purpose: the value is inlined into SQL below
if (!email || !EMAIL.test(email) || !["admin", "staff", "user"].includes(role) || !["--local", "--remote"].includes(target)) {
  console.error("usage: npm run admin:promote -- <email> [admin|staff|user] [--local|--remote]");
  process.exit(1);
}

const sql = `UPDATE user SET role = '${role}' WHERE email = '${email.toLowerCase()}' RETURNING email, role`;
const out = execFileSync("npx", ["wrangler", "d1", "execute", "tickets", target, "--json", "--command", sql], { encoding: "utf8" });
const rows = JSON.parse(out)[0]?.results ?? [];
if (rows.length === 0) {
  console.error(`No user with email ${email}. Register first, then run this again.`);
  process.exit(1);
}
console.log(`${rows[0].email} is now ${rows[0].role} (${target.slice(2)})`);
