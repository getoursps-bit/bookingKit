// The standalone server leaves SIGTERM to the app (NEXT_MANUAL_SIG_HANDLE=true
// in the image), so the container contract's clean shutdown lives here: close
// the database pool, then exit 0.
import { closePool } from "./core/platform/db";
import { log } from "./core/platform/log";

let stopping = false;

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "web stopping");
  // Give requests already in flight a moment to finish.
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  await closePool().catch(() => undefined);
  process.exit(0);
}

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

// The main language (setup page) before the first request.
void import("./core/platform/main-language").then(({ loadMainLocale }) => loadMainLocale());

// While nobody has an account, print the setup page and its code (D12), so
// whoever starts the server can finish the setup in the browser.
void (async () => {
  try {
    const { setupCode, setupOpen } = await import("./core/platform/setup");
    const { getConfig } = await import("./core/platform/config");
    if (await setupOpen()) {
      const page = new URL("/admin/setup", getConfig().APP_BASE_URL).toString();
      log.warn({ setupPage: page, setupCode: setupCode() }, `setup is open: ${page} code ${setupCode()}`);
    }
  } catch (error) {
    log.warn({ err: error }, "could not check whether setup is open");
  }
})();
