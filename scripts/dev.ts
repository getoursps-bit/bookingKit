// `pnpm dev`: starts `next dev` on the PORT from the shell or `.env.local`
// (else 3000). `next dev` picks its port before it reads `.env.local`, so a
// PORT there is otherwise ignored, and redirects to APP_BASE_URL then go to
// another port. Next.js still loads every other setting from the file itself.
// First it checks the database and starts the local one if it is down
// (scripts/dev-database.ts).
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { ensureDatabase } from "./dev-database";

const file: Record<string, string | undefined> = existsSync(".env.local")
  ? parseEnv(readFileSync(".env.local", "utf8"))
  : {};
const port = process.env.PORT || file.PORT || "3000";

if (!(await ensureDatabase(process.env.DATABASE_URL || file.DATABASE_URL))) process.exit(1);

const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", port, ...process.argv.slice(2)], {
  stdio: "inherit",
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => (signal ? process.kill(process.pid, signal) : process.exit(code ?? 0)));
