import type { NextRequest } from "next/server";
import { clientAddress, csrfOk, next, readForm } from "@/core/booking/http";
import { hit } from "@/core/platform/rateLimits";
import { setupCodeOk, setupOpen } from "@/core/platform/setup";
import { runSetup, SetupInput } from "@/core/website/setup";

export const dynamic = "force-dynamic";

/** The setup page's form (D11, D12): the code, then the business, its look and the owner's email; on to the owner's invitation. */
export async function POST(request: NextRequest) {
  const form = await readForm(request);
  if (!csrfOk(request, form)) return next(request, "/admin/setup?error=Code", {}, 403);
  if (!(await setupOpen())) return next(request, "/admin/login", {}, 404);
  // Ten tries a quarter hour per address: the code is short enough to type.
  if (!(await hit(`setup:${clientAddress(request)}`, 15, 10))) return next(request, "/admin/setup?error=Locked", {}, 429);
  if (!setupCodeOk(form.code ?? "")) return next(request, "/admin/setup?error=Code", {}, 401);

  const input = SetupInput.safeParse({
    name: form.name ?? "",
    phone: form.phone ?? "",
    city: form.city ?? "",
    address: form.address ?? "",
    language: form.language,
    type: form.type,
    colour: form.colour,
    mark: form.mark,
    email: form.email ?? "",
  });
  if (!input.success) return next(request, "/admin/setup?error=Invalid", {}, 400);
  const done = await runSetup(input.data);
  if (!done) return next(request, "/admin/setup?error=Closed", {}, 409);
  return next(request, done.invite);
}
