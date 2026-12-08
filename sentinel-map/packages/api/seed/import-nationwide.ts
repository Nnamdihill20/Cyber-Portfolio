/**
 * Seed police/sheriff facilities OR ALPR cameras for all 50 US states - one
 * Overpass query per state, with a pause between each, rather than a
 * single nationwide query. A country-sized bbox in one request is much
 * more likely to hit a public mirror's query-size/time limits than 50
 * state-sized ones, and if one state's query fails (a timeout, a rate
 * limit), the other 49 aren't lost with it.
 *
 * Usage:
 *   ts-node seed/import-nationwide.ts police
 *   ts-node seed/import-nationwide.ts cameras
 *   ts-node seed/import-nationwide.ts police --delay-ms 10000
 *   ts-node seed/import-nationwide.ts cameras --only IL,WI,IN   # retry just these
 *
 * This can take a while - 50 states x (query time + the delay between
 * them) easily adds up to 15-30+ minutes, more for `cameras` since ALPR
 * tagging is denser in some states than others. Progress and a final
 * per-state summary print as it goes; if some states fail (a mirror
 * outage, a rate limit mid-run), the summary lists them and the exact
 * --only command to retry just those.
 *
 * Every state's query goes through the same OVERPASS_URL (see
 * seed/lib/overpass.ts) as the single-bbox scripts - if every public
 * mirror is unreliable, there's no bulk equivalent of the --file fallback
 * (that would mean 50 manual overpass-turbo.eu exports); instead, retry
 * the specific failed states here, or seed them one at a time with
 * import-osm-police.ts/import-alpr-from-osm.ts --file using that state's
 * bbox from seed/data/us-state-bboxes.ts.
 */
import "dotenv/config";
import { queryOverpass } from "./lib/overpass";
import { importPoliceElements, importAlprElements, prisma } from "./lib/importers";
import { US_STATE_BBOXES, type StateBBox } from "./data/us-state-bboxes";

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// A bare `TypeError: fetch failed` (the only message undici gives for a
// connection-level failure - DNS, refused, timeout, TLS) hides the actual
// reason in `.cause`, which `.message` alone doesn't include. Walk the
// cause chain so a state's failure in the summary says *why*, not just
// that something failed.
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const parts = [err.message.split("\n")[0]];
  let cause = (err as { cause?: unknown }).cause;
  while (cause) {
    const causeMessage = cause instanceof Error ? cause.message.split("\n")[0] : String(cause);
    parts.push(causeMessage);
    cause = cause instanceof Error ? (cause as { cause?: unknown }).cause : undefined;
  }
  return parts.join(" -> cause: ");
}

// Generous timeout (180s) relative to the single-bbox scripts' 60s/120s -
// a full state is a much bigger area than one metro, and this is a one-off
// bulk job where waiting longer per request is cheap compared to the query
// simply failing.
function policeQuery(b: StateBBox): string {
  return `
    [out:json][timeout:180];
    (
      node["amenity"="police"](${b.minLat},${b.minLon},${b.maxLat},${b.maxLon});
      way["amenity"="police"](${b.minLat},${b.minLon},${b.maxLat},${b.maxLon});
    );
    out center tags;
  `;
}

function alprQuery(b: StateBBox): string {
  return `
    [out:json][timeout:180];
    (
      node["man_made"="surveillance"]["surveillance:type"="ALPR"](${b.minLat},${b.minLon},${b.maxLat},${b.maxLon});
      way["man_made"="surveillance"]["surveillance:type"="ALPR"](${b.minLat},${b.minLon},${b.maxLat},${b.maxLon});
    );
    out center tags;
  `;
}

interface StateResult {
  state: StateBBox;
  imported?: number;
  error?: string;
}

async function main() {
  const type = process.argv[2];
  if (type !== "police" && type !== "cameras") {
    console.error(
      "Usage: ts-node seed/import-nationwide.ts <police|cameras> [--delay-ms 8000] [--only IL,WI]"
    );
    process.exit(1);
  }

  const delayMs = Number(getArg("delay-ms") ?? 8000);
  const onlyArg = getArg("only");
  const only = onlyArg ? new Set(onlyArg.split(",").map((s) => s.trim().toUpperCase())) : undefined;
  const states = only ? US_STATE_BBOXES.filter((s) => only.has(s.abbr)) : US_STATE_BBOXES;

  if (states.length === 0) {
    console.error(`No states matched --only ${onlyArg} (expected two-letter abbreviations, e.g. IL,WI).`);
    process.exit(1);
  }

  console.log(
    `Seeding ${type} for ${states.length} state${states.length === 1 ? "" : "s"}, ` +
      `${delayMs}ms between each. This can take a while.`
  );

  const results: StateResult[] = [];

  for (const [i, state] of states.entries()) {
    console.log(`\n[${i + 1}/${states.length}] ${state.name} (${state.abbr})`);
    try {
      const query = type === "police" ? policeQuery(state) : alprQuery(state);
      const elements = await queryOverpass(query);
      console.log(`  got ${elements.length} elements`);
      const imported =
        type === "police" ? await importPoliceElements(elements) : await importAlprElements(elements);
      console.log(`  imported ${imported}`);
      results.push({ state, imported });
    } catch (err) {
      const message = describeError(err);
      console.error(`  FAILED: ${message}`);
      results.push({ state, error: message });
    }

    if (i < states.length - 1) {
      await sleep(delayMs);
    }
  }

  const succeeded = results.filter((r) => r.imported !== undefined);
  const failed = results.filter((r) => r.error !== undefined);
  const totalImported = succeeded.reduce((sum, r) => sum + (r.imported ?? 0), 0);

  console.log(`\n==== Summary ====`);
  console.log(`${succeeded.length}/${results.length} states succeeded, ${totalImported} total rows imported.`);
  if (failed.length > 0) {
    const abbrs = failed.map((r) => r.state.abbr).join(",");
    console.log(`Failed: ${failed.map((r) => `${r.state.abbr} (${r.error})`).join("; ")}`);
    console.log(`Retry just those with: --only ${abbrs}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
