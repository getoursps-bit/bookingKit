import { ping } from "@/core/platform/db";
import { log } from "@/core/platform/log";

export const dynamic = "force-dynamic";

/**
 * Answers 200 once Postgres responds, 503 otherwise. The server's deploy tool
 * polls this path. `version` is the commit the image was built from (build
 * argument COMMIT), so anyone can see which delivery is running.
 */
const version = process.env.APP_COMMIT || "unknown";

export async function GET(): Promise<Response> {
  try {
    await ping();
    return Response.json({ status: "ok", version }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    log.warn({ err: error }, "health check failed");
    return Response.json({ status: "unavailable", version }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
