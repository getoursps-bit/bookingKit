// Creates a staff account and prints the code to add to an authenticator app.
// Usage: pnpm staff:create <email> [--role=owner|manager|reception|viewer]
// (the password is read from STAFF_PASSWORD or typed in, never passed on the
// command line where shell history keeps it). A new account is an owner unless
// --role says otherwise; running it again for an existing email resets the
// password and key and keeps the role unless --role is given. Other people are
// usually invited from the owner area's team page instead.
import { createInterface } from "node:readline/promises";
import { closePool } from "../src/core/platform/db";
import { hashPassword, MIN_PASSWORD_LENGTH, businessName, newTotpSecret, saveStaff } from "../src/core/platform/staff/auth";
import { isRole, ROLES } from "../src/core/platform/staff/permissions";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const email = args.find((arg) => !arg.startsWith("--"))?.trim().toLowerCase();
  const roleArg = args.find((arg) => arg.startsWith("--role="))?.slice("--role=".length);
  const usage = `Usage: pnpm staff:create <email> [--role=${ROLES.join("|")}]`;
  if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error(usage);
  if (roleArg !== undefined && !isRole(roleArg)) throw new Error(usage);
  const role = isRole(roleArg) ? roleArg : undefined;
  let password = process.env.STAFF_PASSWORD;
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    password = await rl.question(`Password (at least ${MIN_PASSWORD_LENGTH} characters): `);
    rl.close();
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`The password must have at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  const totp = newTotpSecret(email, await businessName());
  await saveStaff(email, await hashPassword(password), totp.secret, undefined, role);
  console.log(`Staff account ready: ${email}${role ? ` (${role})` : ""}`);
  console.log("Add this to an authenticator app (scan as a link or type the key):");
  console.log(`  key: ${totp.secret}`);
  console.log(`  link: ${totp.uri}`);
}

main()
  .catch((error: unknown) => {
    console.error((error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => closePool());
