import { SEEDED as content } from "../../db/seed/structure";

/**
 * A seeded service's id. Each test schema is new and the seed adds the
 * services in file order, so the ids count from 1 in that order.
 */
export function seededServiceId(key: string): number {
  const index = content.services.findIndex((service) => service.key === key);
  if (index < 0) throw new Error(`No seeded service "${key}"`);
  return index + 1;
}

/**
 * The service of a test booking: a small dog's care where the client has the
 * kit's grooming services, else the client's longest service that books online
 * (the tests' times assume about an hour or more).
 */
function longestOnline(): number {
  const online = content.services.filter((service) => service.bookable_online);
  const longest = online.reduce((a, b) => (b.duration_min > a.duration_min ? b : a));
  return content.services.indexOf(longest) + 1;
}
const USUAL_SERVICE = content.services.some((service) => service.key === "dog_small")
  ? seededServiceId("dog_small")
  : longestOnline();

const dog = { species: "dog", name: "בדיקה", vetName: "מרפאת בדיקה", vaccinesConfirmed: true } as const;

/** One booking line for a small adult dog, as the details step sends it. Made-up names only. */
export function dogWith(overrides: Record<string, unknown> = {}) {
  return { serviceId: USUAL_SERVICE, details: { pets: { ...dog, ...overrides } } };
}

/** The usual line of a test booking. A client without the pets extension ignores the pet details. */
export const testDog = dogWith();
