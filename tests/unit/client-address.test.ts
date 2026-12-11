import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { clientAddress } from "@/core/booking/http";

const ask = (headers: Record<string, string>) => clientAddress(new NextRequest("http://localhost/", { headers }));

describe("clientAddress (the rate-limit key)", () => {
  it("takes Cloudflare's header first", () => {
    expect(ask({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1, 192.0.2.9" })).toBe(
      "203.0.113.7",
    );
  });

  it("never trusts the first X-Forwarded-For entry, which the visitor can write", () => {
    expect(ask({ "x-forwarded-for": "1.2.3.4, 192.0.2.9" })).toBe("192.0.2.9");
    expect(ask({ "x-forwarded-for": "192.0.2.9" })).toBe("192.0.2.9");
  });

  it("falls back to X-Real-IP, then to one shared key", () => {
    expect(ask({ "x-real-ip": "192.0.2.10" })).toBe("192.0.2.10");
    expect(ask({})).toBe("unknown");
  });
});
