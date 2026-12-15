import { getConfig } from "../../config";
import type { Driver, OutgoingMessage, SendResult } from "../types";
import { DEFAULT_LOCALE } from "@/i18n/locales";

const GRAPH = "https://graph.facebook.com/v21.0";
// Meta error codes that mean this number cannot get WhatsApp messages, so the
// next channel should be tried instead of retrying.
const NOT_REACHABLE = new Set([131026, 131047, 131051, 131021, 470]);

/**
 * Where to send a WhatsApp Cloud API request and how to sign it in. `textOnly`
 * sends the finished text instead of the approved template, for a test number
 * that has none of our templates (WhatsApp allows it inside a chat the
 * recipient opened).
 */
export type CloudApi = { url: string; headers: Record<string, string>; textOnly?: boolean };

/** Sends approved template messages through Meta's WhatsApp Cloud API. */
export function createMeta(): Driver {
  const config = getConfig();
  return cloudApiDriver({
    url: `${GRAPH}/${config.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    headers: { Authorization: `Bearer ${config.WHATSAPP_API_TOKEN}` },
  });
}

/**
 * A driver for any service that takes Meta's WhatsApp Cloud API requests as
 * they are (Meta itself, Kapso): only the address and the sign-in differ.
 */
export function cloudApiDriver(api: CloudApi): Driver {
  return {
    async send(message: OutgoingMessage): Promise<SendResult> {
      const template = api.textOnly ? null : message.providerTemplate;
      if (!template && !api.textOnly && message.kind !== "auto_reply") {
        return { ok: false, error: "no approved template", retry: false };
      }
      const components: unknown[] = [];
      if (message.params?.length) {
        components.push({ type: "body", parameters: message.params.map((text) => ({ type: "text", text })) });
      }
      if (message.buttonParam) {
        components.push({
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [{ type: "text", text: message.buttonParam }],
        });
      }
      let response: Response;
      try {
        response = await fetch(api.url, {
          method: "POST",
          headers: { ...api.headers, "Content-Type": "application/json" },
          // A template when one is approved; plain text only for the reply inside
          // a chat the customer opened (WhatsApp allows that for 24 hours).
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: message.to.replace(/^\+/, ""),
            ...(template
              ? {
                  type: "template",
                  template: { name: template, language: { code: message.locale ?? DEFAULT_LOCALE }, components },
                }
              : { type: "text", text: { body: message.body } }),
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (error) {
        return { ok: false, error: `whatsapp request failed: ${(error as Error).name}`, retry: true };
      }
      const body = (await response.json().catch(() => ({}))) as {
        messages?: { id: string }[];
        error?: { code?: number; message?: string };
      };
      if (response.ok && body.messages?.[0]) return { ok: true, providerRef: body.messages[0].id, costAgorot: 0 };
      const code = body.error?.code ?? response.status;
      return {
        ok: false,
        error: `whatsapp ${response.status} code ${code}`,
        retry: !NOT_REACHABLE.has(code) && (response.status === 429 || response.status >= 500),
      };
    },
  };
}
