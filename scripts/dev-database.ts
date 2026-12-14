// Before `pnpm dev` starts Next.js: is the database up? When it is the local
// development database (docker/compose.dev.yml) and it is down, start it, as
// `pnpm verify` does. Any other database is only reported, never touched.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import net from "node:net";

export const COMPOSE_FILE = "docker/compose.dev.yml";

export type DatabaseAddress = { host: string; port: number };

/** The host port the compose file publishes for Postgres (`"5435:5432"`), or null. */
export function composePort(compose: string): number | null {
  const match = /(\d+):5432\b/.exec(compose);
  return match ? Number(match[1]) : null;
}

/** Host and port of a postgres:// address, or null when it is not one. */
export function databaseAddress(url: string): DatabaseAddress | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") return null;
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!host) return null;
  return { host, port: parsed.port ? Number(parsed.port) : 5432 };
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/** True when the address is the local development database that the compose file runs. */
export function isLocalDevDatabase(address: DatabaseAddress, devPort: number | null): boolean {
  return devPort !== null && LOCAL_HOSTS.has(address.host) && address.port === devPort;
}

/** Whether something accepts connections at host:port within the timeout. */
export function reachable(host: string, port: number, timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

type Log = Pick<Console, "info" | "error">;

/**
 * Checks the database before `pnpm dev`. Returns false when dev should not
 * start. Prints only the host and port, never the rest of DATABASE_URL.
 */
export async function ensureDatabase(url: string | undefined, log: Log = console): Promise<boolean> {
  const address = url ? databaseAddress(url) : null;
  if (!address) return true;
  if (await reachable(address.host, address.port)) return true;

  const where = `${address.host}:${address.port}`;
  let compose = "";
  try {
    compose = readFileSync(COMPOSE_FILE, "utf8");
  } catch {
    // No compose file: treat the database as someone else's.
  }
  if (!isLocalDevDatabase(address, composePort(compose))) {
    log.error(`The database at ${where} is not reachable. Start it, or fix DATABASE_URL in .env.local.`);
    return false;
  }

  log.info(`The local database (${where}) is down; starting it...`);
  const started = spawnSync("docker", ["compose", "-f", COMPOSE_FILE, "up", "-d", "--wait", "postgres"], {
    stdio: "inherit",
  });
  if (started.status !== 0) {
    log.error(`Could not start the local database. Run: docker compose -f ${COMPOSE_FILE} up -d postgres`);
    return false;
  }
  return true;
}
