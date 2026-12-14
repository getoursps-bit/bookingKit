import { readFileSync } from "node:fs";
import net from "node:net";
import { describe, expect, it, vi } from "vitest";
import {
  COMPOSE_FILE,
  composePort,
  databaseAddress,
  ensureDatabase,
  isLocalDevDatabase,
  reachable,
} from "../../scripts/dev-database";

describe("pnpm dev database check", () => {
  it("reads the published Postgres port from the compose file", () => {
    expect(composePort(readFileSync(COMPOSE_FILE, "utf8"))).toBe(5435);
    expect(composePort('ports:\n  - "6000:5432"')).toBe(6000);
    expect(composePort("no ports here")).toBeNull();
  });

  it("reads host and port from a postgres address", () => {
    expect(databaseAddress("postgres://user:secret@localhost:5435/postgres")).toEqual({ host: "localhost", port: 5435 });
    expect(databaseAddress("postgresql://db.example.com/app")).toEqual({ host: "db.example.com", port: 5432 });
    expect(databaseAddress("postgres://u:p@[::1]:5435/x")).toEqual({ host: "::1", port: 5435 });
    expect(databaseAddress("mysql://localhost:3306/x")).toBeNull();
    expect(databaseAddress("not a url")).toBeNull();
  });

  it("only treats localhost on the compose port as the local dev database", () => {
    expect(isLocalDevDatabase({ host: "localhost", port: 5435 }, 5435)).toBe(true);
    expect(isLocalDevDatabase({ host: "127.0.0.1", port: 5435 }, 5435)).toBe(true);
    expect(isLocalDevDatabase({ host: "::1", port: 5435 }, 5435)).toBe(true);
    expect(isLocalDevDatabase({ host: "localhost", port: 5432 }, 5435)).toBe(false);
    expect(isLocalDevDatabase({ host: "db.example.com", port: 5435 }, 5435)).toBe(false);
    expect(isLocalDevDatabase({ host: "localhost", port: 5435 }, null)).toBe(false);
  });

  it("tells an open port from a closed one", async () => {
    const server = net.createServer().listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address() as net.AddressInfo;
    expect(await reachable("127.0.0.1", port)).toBe(true);
    await new Promise((resolve) => server.close(resolve));
    expect(await reachable("127.0.0.1", port)).toBe(false);
  });

  it("starts without a database address", async () => {
    expect(await ensureDatabase(undefined)).toBe(true);
    expect(await ensureDatabase("")).toBe(true);
  });

  it("stops, without touching it, when another database is down", async () => {
    const log = { info: vi.fn(), error: vi.fn() };
    // Port 1 on this machine: local host, but not the compose port, and closed.
    expect(await ensureDatabase("postgres://user:secret@127.0.0.1:1/x", log)).toBe(false);
    expect(log.info).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalledOnce();
    expect(log.error.mock.calls[0]?.[0]).toContain("127.0.0.1:1");
    expect(log.error.mock.calls[0]?.[0]).not.toContain("secret");
  });
});
