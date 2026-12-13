// Imported, not read from disk, so the bundled release script carries it.
import data from "./data.json" with { type: "json" };
import types from "./types.json" with { type: "json" };
import { startingServices } from "../../src/brand";

/** The shape of data.json: the business's starting content without its text. */
export type SeedData = {
  services: { key: string; duration_min: number; price_from_agorot: number; bookable_online: boolean }[];
  products: { key: string; price_agorot: number }[];
  opening_hours: { weekday: number; opens: string | null; closes: string | null; closed: boolean }[];
  message_templates: { key: string; channel: string; provider_template?: string; category?: string }[];
};

/**
 * data.json with its type said out loud. Read it from here, never from the
 * file: a client with no products has an empty list there, and TypeScript
 * would otherwise take that list to hold nothing at all.
 */
export const SEED: SeedData = data;

export type BusinessType = keyof typeof types.types;
export const BUSINESS_TYPES = Object.keys(types.types) as BusinessType[];

/** One business type's starting content: its services, the standard hours, no products; the templates stay. */
export function typeSeed(type: BusinessType, base: SeedData = SEED): SeedData {
  return { ...base, services: types.types[type].services, products: [], opening_hours: types.hours };
}

/** What the seed adds: the business type's content when client.json names one (startingServices), else data.json. */
export const SEEDED: SeedData = startingServices ? typeSeed(startingServices) : SEED;
