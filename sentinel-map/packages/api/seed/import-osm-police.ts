/**
 * Bulk-import police & sheriff stations from OpenStreetMap via the Overpass
 * API, for a given bounding box.
 *
 * Usage:
 *   ts-node seed/import-osm-police.ts <minLat> <minLon> <maxLat> <maxLon>
 *
 * Example (roughly the Chicago area):
 *   ts-node seed/import-osm-police.ts 41.6 -87.9 42.1 -87.5
 *
 * Every public Overpass mirror can be unreliable at once (outright bans,
 * rate limits, a backend outage on one specific mirror) - when none of them
 * work, run the same query at https://overpass-turbo.eu in a regular
 * browser instead (same query language, a GUI, and no server-to-server
 * fetch to get blocked), export the result as "raw OSM data" (the Overpass
 * JSON format, the same {elements: [...]} shape this script already
 * parses), save it, and import that file directly instead of hitting the
 * network at all:
 *   ts-node seed/import-osm-police.ts --file path/to/export.json
 *
 * For all 50 states at once, see seed/import-nationwide.ts instead.
 */
import "dotenv/config";
import { queryOverpass, loadElementsFromFile } from "./lib/overpass";
import { importPoliceElements, prisma } from "./lib/importers";

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function policeQuery(minLat: number, minLon: number, maxLat: number, maxLon: number): string {
  return `
    [out:json][timeout:60];
    (
      node["amenity"="police"](${minLat},${minLon},${maxLat},${maxLon});
      way["amenity"="police"](${minLat},${minLon},${maxLat},${maxLon});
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
        "Usage: ts-node seed/import-osm-police.ts <minLat> <minLon> <maxLat> <maxLon>\n" +
          "   or: ts-node seed/import-osm-police.ts --file path/to/export.json"
      );
      process.exit(1);
    }
    console.log("Querying Overpass API...");
    elements = await queryOverpass(policeQuery(minLat, minLon, maxLat, maxLon));
    console.log(`Got ${elements.length} elements from OSM.`);
  }

  const imported = await importPoliceElements(elements);
  console.log(`Imported ${imported} facilities.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
