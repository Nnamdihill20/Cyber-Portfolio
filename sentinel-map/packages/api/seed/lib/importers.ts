/**
 * Shared "OSM elements -> database rows" logic for the OSM seed scripts.
 * Pulled out of import-osm-police.ts/import-alpr-from-osm.ts once
 * import-nationwide.ts needed the exact same per-element mapping, just run
 * once per state instead of once per bounding box.
 */
import { PrismaClient, AlprVendor } from "@prisma/client";
import type { OverpassElement } from "./overpass";

export const prisma = new PrismaClient();

/** Imports police/sheriff station elements as Facility rows. Returns the count imported. */
export async function importPoliceElements(elements: OverpassElement[]): Promise<number> {
  let imported = 0;
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat === undefined || lon === undefined) continue;

    const name = el.tags?.name ?? "Unnamed police station";
    const isSheriff = /sheriff/i.test(name);

    await prisma.facility.create({
      data: {
        latitude: lat,
        longitude: lon,
        name,
        type: isSheriff ? "SHERIFF_OFFICE" : "POLICE_STATION",
        jurisdiction: isSheriff ? "COUNTY" : "MUNICIPAL",
        address: el.tags?.["addr:full"] ?? el.tags?.["addr:street"],
        phone: el.tags?.phone,
        source: "osm_overpass",
        lastVerifiedAt: new Date(),
      },
    });
    imported++;
  }
  return imported;
}

// Matches free-text `manufacturer` tag values (contributors don't use a
// controlled vocabulary) onto our enum. Order matters where one name could
// be a substring of another's variant spelling - most specific first.
const VENDOR_PATTERNS: Array<[RegExp, AlprVendor]> = [
  [/flock/i, "FLOCK"],
  [/vigilant|motorola/i, "MOTOROLA_VIGILANT"],
  [/genetec/i, "GENETEC"],
  [/rekor/i, "REKOR"],
  [/neology|pips/i, "NEOLOGY"],
  [/elsag|leonardo/i, "ELSAG"],
  [/jenoptik/i, "JENOPTIK"],
  [/coban/i, "COBAN"],
];

function detectVendor(manufacturer: string | undefined): AlprVendor {
  if (!manufacturer) return "UNKNOWN";
  for (const [pattern, vendor] of VENDOR_PATTERNS) {
    if (pattern.test(manufacturer)) return vendor;
  }
  return "OTHER"; // tagged with a manufacturer, just not one of our known enum values
}

/** Imports ALPR-tagged elements as AlprCamera rows. Returns the count imported. */
export async function importAlprElements(elements: OverpassElement[]): Promise<number> {
  let imported = 0;
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat === undefined || lon === undefined) continue;

    const tags = el.tags ?? {};
    const vendor = detectVendor(tags.manufacturer);
    // surveillance:zone (parking/traffic/town/etc.) is a real OSM tag but
    // doesn't map cleanly onto our ownerType enum (POLICE_DEPT/HOA/PRIVATE_
    // BUSINESS/TOLL_AUTHORITY) without guessing - recorded in notes instead
    // of asserting an ownerType we don't actually have evidence for.
    const zone = tags["surveillance:zone"];

    await prisma.alprCamera.create({
      data: {
        latitude: lat,
        longitude: lon,
        vendor,
        ownerName: tags.operator,
        source: "osm_overpass",
        sourceDataset: "openstreetmap_alpr_tags",
        confidence: "VERIFIED", // sourced from a public, independently-checkable dataset - see docs/DATA_SOURCES.md
        notes: zone ? `OSM surveillance:zone=${zone}` : undefined,
        lastVerifiedAt: new Date(),
      },
    });
    imported++;
  }
  return imported;
}
