/**
 * Bulk-import ALPR cameras directly from OpenStreetMap via the Overpass
 * API, for a given bounding box.
 *
 * This is DeFlock's actual data source: DeFlock doesn't host its own
 * database - every camera on its map is an OSM node/way tagged
 * `man_made=surveillance` + `surveillance:type=ALPR` (documented at
 * https://wiki.openstreetmap.org/wiki/Tag:surveillance:type=ALPR), queried
 * live via Overpass, same as DeFlock's own site does. As of early 2026 that
 * registry had over 336,000 tagged cameras worldwide across every major
 * vendor - Flock, Motorola/Vigilant, Genetec, Axon, and others - each
 * (when contributors tagged it) carrying `manufacturer` and `operator`
 * sub-tags this script maps onto AlprVendor/ownerName below.
 *
 * Prefer this over a static CSV snapshot: this data changes constantly as
 * OSM contributors add/correct entries, so a downloaded-once file goes
 * stale immediately - this script gives you whatever's current, for
 * whatever area you ask it about, every time you run it.
 *
 * Usage:
 *   ts-node seed/import-alpr-from-osm.ts <minLat> <minLon> <maxLat> <maxLon>
 *
 * Example (roughly the Chicago area):
 *   ts-node seed/import-alpr-from-osm.ts 41.6 -87.9 42.1 -87.5
 *
 * A bounding box covering an entire state or the whole country works too,
 * but will take longer and return a lot more rows - Overpass's public
 * instance also rate-limits large/frequent queries, so avoid hammering it
 * with repeated huge requests (see https://overpass-api.de/ for their fair
 * use guidance, and consider a regional Overpass mirror or self-hosting
 * Overpass for heavy/repeated use).
 *
 * Every public Overpass mirror can be unreliable at once (outright bans,
 * rate limits, a backend outage on one specific mirror) - when none of them
 * work, run the same query at https://overpass-turbo.eu in a regular
 * browser instead (same query language, a GUI, and no server-to-server
 * fetch to get blocked), export the result as "raw data" (the Overpass
 * JSON format, the same {elements: [...]} shape this script already
 * parses), save it, and import that file directly instead of hitting the
 * network at all:
 *   ts-node seed/import-alpr-from-osm.ts --file path/to/export.json
 */
import "dotenv/config";
import fs from "fs";
import { PrismaClient, AlprVendor } from "@prisma/client";

const prisma = new PrismaClient();
// Overridable - see the matching comment in import-osm-police.ts.
// overpass-api.de can ban an IP/network outright ("You are permanently
// banned"), which no retry fixes - only pointing at a different Overpass
// instance does. Public mirrors on independent infrastructure:
// https://overpass.kumi.systems/api/interpreter,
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

// Overpass's non-JSON error responses are an HTML page where the red
// "Error" label is just that - a label - and the real message follows it.
// See the matching comment in import-osm-police.ts.
function extractOverpassHtmlError(html: string): string | undefined {
  const markerIdx = html.indexOf('color:#FF0000');
  if (markerIdx === -1) return undefined;
  const tagEnd = html.indexOf(">", markerIdx); // end of the opening <strong ...> tag itself
  const start = tagEnd === -1 ? markerIdx : tagEnd + 1;
  const snippet = html
    .slice(start, start + 1000)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `Overpass says: ${snippet}`;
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

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

async function fetchElementsFromOverpass(
  minLat: number,
  minLon: number,
  maxLat: number,
  maxLon: number
): Promise<OverpassElement[]> {
  const query = `
    [out:json][timeout:120];
    (
      node["man_made"="surveillance"]["surveillance:type"="ALPR"](${minLat},${minLon},${maxLat},${maxLon});
      way["man_made"="surveillance"]["surveillance:type"="ALPR"](${minLat},${minLon},${maxLat},${maxLon});
    );
    out center tags;
  `;

  console.log("Querying Overpass API for ALPR-tagged nodes...");
  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain",
      // See the matching comment in import-osm-police.ts - Overpass's fair-
      // use policy asks for a descriptive User-Agent and rate-limits
      // requests harder without one.
      "User-Agent": "SentinelMap-SeedScript/1.0 (+https://github.com/Nnamdihill20/Cyber-Portfolio)",
    },
    body: query,
  });

  if (!res.ok) {
    // See the matching comment in import-osm-police.ts - 429 means this
    // instance's rate limiter, not a ban; Retry-After (when sent) or the
    // response body usually says how long to wait.
    const retryAfter = res.headers.get("retry-after");
    const body = await res.text().catch(() => "");
    throw new Error(
      `Overpass request failed: ${res.status} ${res.statusText}` +
        (retryAfter ? ` (retry after ${retryAfter}s)` : "") +
        (body ? `\n${body.slice(0, 500)}` : "")
    );
  }

  // Read as text first, not res.json() directly - see the matching comment
  // in import-osm-police.ts: if something between this machine and
  // overpass-api.de is intercepting the request, the body might not be real
  // Overpass output at all, and printing it beats guessing.
  const contentType = res.headers.get("content-type");
  const raw = await res.text();
  let data: { elements?: OverpassElement[]; remark?: string };
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(
      `Overpass response wasn't valid JSON (HTTP ${res.status}, content-type: ${contentType}). ` +
        `${extractOverpassHtmlError(raw) ?? `First 2000 characters of the actual response body:\n${raw.slice(0, 2000)}`}`
    );
  }
  // Overpass can answer a soft error (busy/rate-limited/rejected query)
  // with HTTP 200 and no "elements" array, just a "remark" - surface it
  // instead of crashing on `.length` of undefined.
  if (!data.elements) {
    throw new Error(
      `Overpass returned no "elements" field${data.remark ? ` (remark: ${data.remark})` : ""}. ` +
        `HTTP ${res.status}, content-type: ${contentType}. Full response body:\n${raw.slice(0, 1000)}`
    );
  }
  console.log(`Got ${data.elements.length} ALPR-tagged elements from OSM.`);
  return data.elements;
}

async function main() {
  const file = getArg("file");
  let elements: OverpassElement[];

  if (file) {
    // Bypass the network entirely - see the usage comment at the top of
    // this file for how to get this export from overpass-turbo.eu.
    const raw = fs.readFileSync(file, "utf-8");
    const data = JSON.parse(raw) as { elements?: OverpassElement[] };
    if (!data.elements) {
      throw new Error(`${file} has no "elements" array - is this a raw-data Overpass JSON export?`);
    }
    console.log(`Read ${data.elements.length} elements from ${file}.`);
    elements = data.elements;
  } else {
    const [minLat, minLon, maxLat, maxLon] = process.argv.slice(2).map(Number);
    if ([minLat, minLon, maxLat, maxLon].some((n) => Number.isNaN(n))) {
      console.error(
        "Usage: ts-node seed/import-alpr-from-osm.ts <minLat> <minLon> <maxLat> <maxLon>\n" +
          "   or: ts-node seed/import-alpr-from-osm.ts --file path/to/export.json"
      );
      process.exit(1);
    }
    elements = await fetchElementsFromOverpass(minLat, minLon, maxLat, maxLon);
  }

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

  console.log(`Imported ${imported} ALPR cameras.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
