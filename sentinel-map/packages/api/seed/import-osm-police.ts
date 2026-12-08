/**
 * Bulk-import police & sheriff stations from OpenStreetMap via the Overpass
 * API, for a given bounding box.
 *
 * Usage:
 *   ts-node seed/import-osm-police.ts <minLat> <minLon> <maxLat> <maxLon>
 *
 * Example (roughly the Chicago area):
 *   ts-node seed/import-osm-police.ts 41.6 -87.9 42.1 -87.5
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
// Overridable because overpass-api.de bans IPs/networks outright (not a
// rate limit - a flat "You are permanently banned" response) and that's
// final: there's no retry or backoff that fixes it, only querying a
// different Overpass instance. Public mirrors on independent
// infrastructure: https://overpass.kumi.systems/api/interpreter,
// https://overpass.osm.ch/api/interpreter,
// https://overpass.openstreetmap.ru/api/interpreter.
const OVERPASS_URL = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function main() {
  const [minLat, minLon, maxLat, maxLon] = process.argv.slice(2).map(Number);
  if ([minLat, minLon, maxLat, maxLon].some((n) => Number.isNaN(n))) {
    console.error(
      "Usage: ts-node seed/import-osm-police.ts <minLat> <minLon> <maxLat> <maxLon>"
    );
    process.exit(1);
  }

  const query = `
    [out:json][timeout:60];
    (
      node["amenity"="police"](${minLat},${minLon},${maxLat},${maxLon});
      way["amenity"="police"](${minLat},${minLon},${maxLat},${maxLon});
    );
    out center tags;
  `;

  console.log("Querying Overpass API...");
  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: query,
  });

  if (!res.ok) {
    throw new Error(`Overpass request failed: ${res.status} ${res.statusText}`);
  }

  // Read as text first, not res.json() directly - if something between this
  // machine and overpass-api.de (an antivirus, a corporate TLS-inspecting
  // proxy, a VPN client) is intercepting the request, the body might not be
  // real Overpass output at all. Printing it beats guessing.
  const contentType = res.headers.get("content-type");
  const raw = await res.text();
  let data: { elements?: OverpassElement[]; remark?: string };
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(
      `Overpass response wasn't valid JSON (HTTP ${res.status}, content-type: ${contentType}). ` +
        `First 500 characters of the actual response body:\n${raw.slice(0, 500)}`
    );
  }
  // Overpass's public instance sometimes answers a soft error (query
  // rejected, server overloaded, rate-limited) with HTTP 200 and a body
  // that has no "elements" array at all, just a "remark" explaining why -
  // surface that instead of crashing on `.length` of undefined with no clue
  // what went wrong. Usually transient: wait a bit and rerun the same
  // command, or try a smaller bounding box.
  if (!data.elements) {
    throw new Error(
      `Overpass returned no "elements" field${data.remark ? ` (remark: ${data.remark})` : ""}. ` +
        `HTTP ${res.status}, content-type: ${contentType}. Full response body:\n${raw.slice(0, 1000)}`
    );
  }
  console.log(`Got ${data.elements.length} elements from OSM.`);

  let imported = 0;
  for (const el of data.elements) {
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

  console.log(`Imported ${imported} facilities.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
