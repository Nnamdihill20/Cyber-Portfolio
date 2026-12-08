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
 * fetch to get blocked), export the result as "raw OSM data" (the Overpass
 * JSON format, the same {elements: [...]} shape this script already
 * parses), save it, and import that file directly instead of hitting the
 * network at all:
 *   ts-node seed/import-alpr-from-osm.ts --file path/to/export.json
 *
 * For all 50 states at once, see seed/import-nationwide.ts instead.
 */
import "dotenv/config";
import { queryOverpass, loadElementsFromFile } from "./lib/overpass";
import { importAlprElements, prisma } from "./lib/importers";

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function alprQuery(minLat: number, minLon: number, maxLat: number, maxLon: number): string {
  return `
    [out:json][timeout:120];
    (
      node["man_made"="surveillance"]["surveillance:type"="ALPR"](${minLat},${minLon},${maxLat},${maxLon});
      way["man_made"="surveillance"]["surveillance:type"="ALPR"](${minLat},${minLon},${maxLat},${maxLon});
    );
    out center tags;
  `;
}

async function main() {
  const file = getArg("file");
  let elements;

  if (file) {
    // Bypass the network entirely - see the usage comment at the top of
    // this file for how to get this export from overpass-turbo.eu.
    elements = loadElementsFromFile(file);
    console.log(`Read ${elements.length} elements from ${file}.`);
  } else {
    const [minLat, minLon, maxLat, maxLon] = process.argv.slice(2).map(Number);
    if ([minLat, minLon, maxLat, maxLon].some((n) => Number.isNaN(n))) {
      console.error(
        "Usage: ts-node seed/import-alpr-from-osm.ts <minLat> <minLon> <maxLat> <maxLon>\n" +
          "   or: ts-node seed/import-alpr-from-osm.ts --file path/to/export.json"
      );
      process.exit(1);
    }
    console.log("Querying Overpass API for ALPR-tagged nodes...");
    elements = await queryOverpass(alprQuery(minLat, minLon, maxLat, maxLon));
    console.log(`Got ${elements.length} ALPR-tagged elements from OSM.`);
  }

  const imported = await importAlprElements(elements);
  console.log(`Imported ${imported} ALPR cameras.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
