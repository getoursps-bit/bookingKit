import pg from "pg";
import { searchPathOption } from "../../src/core/platform/db-schema";
import { DEV_DATABASE_URL } from "../setup/dev-db";
import { APPROVAL } from "./client";

/**
 * The tests make their own staff accounts, so setup is marked done or the
 * login page would send them to it (T30). For a client with the approval
 * extension, the browser tests still book appointments that are confirmed at
 * once; the approval test switches approval on for itself. Same as
 * tests/setup/db.ts does for the unit tests.
 */
export default async function globalSetup() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL ?? DEV_DATABASE_URL, options: searchPathOption() });
  await client.connect();
  try {
    await client.query(`insert into settings (key, value) values ('setup.done', 'true') on conflict (key) do nothing`);
    if (APPROVAL) {
      await client.query(
        `insert into settings (key, value) values ('booking.approval', 'false') on conflict (key) do update set value = 'false'`,
      );
    }
  } finally {
    await client.end();
  }
}
