import { getConfig } from "../../config";
import type { Driver } from "../types";
import { cloudApiDriver } from "./messaging-meta";

const KAPSO = "https://api.kapso.ai/meta/whatsapp/v24.0";

/**
 * WhatsApp through Kapso (T34, Q25). Kapso takes Meta's Cloud API requests
 * unchanged, signed with the project's API key; the templates are approved in
 * the Kapso account. Sending only: Kapso's incoming-message callbacks are not
 * wired yet, so the auto reply needs the meta driver for now. With
 * KAPSO_SANDBOX=true (Kapso's shared test number) messages go as plain text,
 * which reaches only a phone that has activated the sandbox chat.
 */
export function createKapso(): Driver {
  const config = getConfig();
  return cloudApiDriver({
    url: `${KAPSO}/${config.KAPSO_PHONE_NUMBER_ID}/messages`,
    headers: { "X-API-Key": config.KAPSO_API_KEY ?? "" },
    textOnly: config.KAPSO_SANDBOX === "true",
  });
}
