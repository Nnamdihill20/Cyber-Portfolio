/**
 * Shared Overpass API client for the OSM seed scripts (import-osm-police.ts,
 * import-alpr-from-osm.ts, import-nationwide.ts). Pulled out once all three
 * needed the exact same fetch/error-handling logic.
 *
 * Every failure mode here was hit for real while building this: an outright
 * IP ban from overpass-api.de, a 429 from sending no User-Agent, a backend
 * outage on a mirror, and a non-JSON HTML error page with the real message
 * buried past a few hundred characters of boilerplate. Each check below
 * exists because of one of those, not speculatively.
 */
import fs from "fs";

export interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

// Overridable: overpass-api.de can ban an IP/network outright ("You are
// permanently banned"), which no retry fixes - only pointing at a different
// Overpass instance does. Public mirrors on independent infrastructure:
// https://overpass.kumi.systems/api/interpreter,
// https://overpass.osm.ch/api/interpreter (note: this one returned 0
// results for a Chicago bbox in testing - it may only carry a regional/
// European extract, not a full planet file),
// https://overpass.openstreetmap.ru/api/interpreter.
export const OVERPASS_URL = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";

// Overpass's non-JSON error responses are an HTML page where
// `<strong style="color:#FF0000">Error</strong>` is just a red "Error"
// label - the actual message is the text that follows it (e.g. "Error:
// runtime error: Query timed out..."), not the label itself. Grab
// everything from where that tag closes onward, strip tags, and collapse
// whitespace rather than trying to match the exact surrounding markup,
// which varies.
function extractOverpassHtmlError(html: string): string | undefined {
  const markerIdx = html.indexOf("color:#FF0000");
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

/** Runs one Overpass QL query against OVERPASS_URL and returns its elements. */
export async function queryOverpass(query: string): Promise<OverpassElement[]> {
  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain",
      // Overpass's own fair-use policy asks for this, and its rate limiter
      // hits requests with no User-Agent (or a generic runtime default like
      // Node's) harder than ones that identify the app - see
      // https://dev.overpass-api.de/overpass-doc/en/preface/commons.html
      "User-Agent": "SentinelMap-SeedScript/1.0 (+https://github.com/Nnamdihill20/Cyber-Portfolio)",
    },
    body: query,
  });

  if (!res.ok) {
    // 429 here means this instance's rate limiter sees too many concurrent/
    // recent queries from this IP - not banned, just needs a gap between
    // requests. Retry-After (seconds), when the server sends one, says
    // exactly how long; otherwise a server message in the body (Overpass
    // includes one on most 4xx/5xx) is the next best thing.
    const retryAfter = res.headers.get("retry-after");
    const body = await res.text().catch(() => "");
    throw new Error(
      `Overpass request failed: ${res.status} ${res.statusText}` +
        (retryAfter ? ` (retry after ${retryAfter}s)` : "") +
        (body ? `\n${body.slice(0, 500)}` : "")
    );
  }

  // Read as text first, not res.json() directly - if something between this
  // machine and the Overpass instance (an antivirus, a corporate TLS-
  // inspecting proxy, a VPN client) is intercepting the request, the body
  // might not be real Overpass output at all. Printing it beats guessing.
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
  // Overpass's public instances sometimes answer a soft error (query
  // rejected, server overloaded, rate-limited) with HTTP 200 and a body
  // that has no "elements" array at all, just a "remark" explaining why -
  // surface that instead of crashing on `.length` of undefined with no clue
  // what went wrong. Usually transient: wait a bit and rerun, or try a
  // smaller bounding box.
  if (!data.elements) {
    throw new Error(
      `Overpass returned no "elements" field${data.remark ? ` (remark: ${data.remark})` : ""}. ` +
        `HTTP ${res.status}, content-type: ${contentType}. Full response body:\n${raw.slice(0, 1000)}`
    );
  }
  return data.elements;
}

/**
 * Reads a local Overpass JSON export (the "raw OSM data" download from
 * https://overpass-turbo.eu - same {elements: [...]} shape queryOverpass
 * returns) instead of making a network request at all. The fallback for
 * when every public mirror is down, banned, or rate-limited at once: a
 * regular browser hitting overpass-turbo.eu is a different request path
 * than this script's server-to-server fetch, so it isn't subject to the
 * same blocks.
 */
export function loadElementsFromFile(file: string): OverpassElement[] {
  const raw = fs.readFileSync(file, "utf-8");
  const data = JSON.parse(raw) as { elements?: OverpassElement[] };
  if (!data.elements) {
    throw new Error(`${file} has no "elements" array - is this a raw-data Overpass JSON export?`);
  }
  return data.elements;
}
