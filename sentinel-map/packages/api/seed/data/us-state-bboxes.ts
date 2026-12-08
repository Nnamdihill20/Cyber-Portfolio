/**
 * Approximate bounding boxes for the 50 US states, for use with
 * seed/import-nationwide.ts. These are deliberately generous rectangles
 * around each state's real (irregular) shape, not survey-grade borders -
 * fine for Overpass bbox filtering, where slightly over-including beats
 * missing real coverage.
 *
 * Two known simplifications, both inherent to using a single rectangular
 * box per state rather than a real polygon:
 *  - Alaska's box covers the mainland and most of the Aleutian chain but
 *    stops short of the antimeridian (180th meridian) crossing - a handful
 *    of the westernmost Aleutian islands are excluded rather than dealing
 *    with a bbox that wraps from +180 to -180.
 *  - Neighboring states' boxes overlap a little near shared borders (since
 *    a rectangle around one state's irregular shape necessarily extends
 *    into the next), so a facility/camera right on a state line can be
 *    imported twice, once per state's query. Not deduplicated here.
 */
export interface StateBBox {
  name: string;
  abbr: string;
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

export const US_STATE_BBOXES: StateBBox[] = [
  { name: "Alabama", abbr: "AL", minLat: 30.1, minLon: -88.5, maxLat: 35.1, maxLon: -84.9 },
  { name: "Alaska", abbr: "AK", minLat: 51.2, minLon: -179.0, maxLat: 71.4, maxLon: -129.9 },
  { name: "Arizona", abbr: "AZ", minLat: 31.3, minLon: -114.9, maxLat: 37.1, maxLon: -109.0 },
  { name: "Arkansas", abbr: "AR", minLat: 33.0, minLon: -94.7, maxLat: 36.6, maxLon: -89.6 },
  { name: "California", abbr: "CA", minLat: 32.5, minLon: -124.5, maxLat: 42.1, maxLon: -114.1 },
  { name: "Colorado", abbr: "CO", minLat: 36.9, minLon: -109.1, maxLat: 41.1, maxLon: -102.0 },
  { name: "Connecticut", abbr: "CT", minLat: 40.9, minLon: -73.8, maxLat: 42.1, maxLon: -71.8 },
  { name: "Delaware", abbr: "DE", minLat: 38.4, minLon: -75.8, maxLat: 39.9, maxLon: -75.0 },
  { name: "Florida", abbr: "FL", minLat: 24.4, minLon: -87.7, maxLat: 31.1, maxLon: -79.9 },
  { name: "Georgia", abbr: "GA", minLat: 30.3, minLon: -85.7, maxLat: 35.1, maxLon: -80.7 },
  { name: "Hawaii", abbr: "HI", minLat: 18.9, minLon: -160.3, maxLat: 22.3, maxLon: -154.7 },
  { name: "Idaho", abbr: "ID", minLat: 41.9, minLon: -117.3, maxLat: 49.1, maxLon: -111.0 },
  { name: "Illinois", abbr: "IL", minLat: 36.9, minLon: -91.6, maxLat: 42.6, maxLon: -87.0 },
  { name: "Indiana", abbr: "IN", minLat: 37.7, minLon: -88.1, maxLat: 41.8, maxLon: -84.7 },
  { name: "Iowa", abbr: "IA", minLat: 40.3, minLon: -96.7, maxLat: 43.6, maxLon: -90.1 },
  { name: "Kansas", abbr: "KS", minLat: 36.9, minLon: -102.1, maxLat: 40.1, maxLon: -94.5 },
  { name: "Kentucky", abbr: "KY", minLat: 36.4, minLon: -89.6, maxLat: 39.2, maxLon: -81.9 },
  { name: "Louisiana", abbr: "LA", minLat: 28.8, minLon: -94.1, maxLat: 33.1, maxLon: -88.7 },
  { name: "Maine", abbr: "ME", minLat: 42.9, minLon: -71.2, maxLat: 47.5, maxLon: -66.8 },
  { name: "Maryland", abbr: "MD", minLat: 37.8, minLon: -79.5, maxLat: 39.8, maxLon: -75.0 },
  { name: "Massachusetts", abbr: "MA", minLat: 41.1, minLon: -73.6, maxLat: 42.9, maxLon: -69.8 },
  { name: "Michigan", abbr: "MI", minLat: 41.6, minLon: -90.5, maxLat: 48.3, maxLon: -82.1 },
  { name: "Minnesota", abbr: "MN", minLat: 43.4, minLon: -97.3, maxLat: 49.4, maxLon: -89.4 },
  { name: "Mississippi", abbr: "MS", minLat: 30.1, minLon: -91.7, maxLat: 35.0, maxLon: -88.0 },
  { name: "Missouri", abbr: "MO", minLat: 35.9, minLon: -95.9, maxLat: 40.7, maxLon: -89.0 },
  { name: "Montana", abbr: "MT", minLat: 44.3, minLon: -116.1, maxLat: 49.1, maxLon: -104.0 },
  { name: "Nebraska", abbr: "NE", minLat: 39.9, minLon: -104.1, maxLat: 43.1, maxLon: -95.3 },
  { name: "Nevada", abbr: "NV", minLat: 34.9, minLon: -120.1, maxLat: 42.1, maxLon: -114.0 },
  { name: "New Hampshire", abbr: "NH", minLat: 42.6, minLon: -72.6, maxLat: 45.4, maxLon: -70.6 },
  { name: "New Jersey", abbr: "NJ", minLat: 38.9, minLon: -75.6, maxLat: 41.4, maxLon: -73.8 },
  { name: "New Mexico", abbr: "NM", minLat: 31.2, minLon: -109.2, maxLat: 37.1, maxLon: -102.9 },
  { name: "New York", abbr: "NY", minLat: 40.4, minLon: -79.9, maxLat: 45.1, maxLon: -71.7 },
  { name: "North Carolina", abbr: "NC", minLat: 33.7, minLon: -84.4, maxLat: 36.7, maxLon: -75.3 },
  { name: "North Dakota", abbr: "ND", minLat: 45.9, minLon: -104.1, maxLat: 49.1, maxLon: -96.4 },
  { name: "Ohio", abbr: "OH", minLat: 38.3, minLon: -85.0, maxLat: 42.0, maxLon: -80.4 },
  { name: "Oklahoma", abbr: "OK", minLat: 33.5, minLon: -103.1, maxLat: 37.1, maxLon: -94.3 },
  { name: "Oregon", abbr: "OR", minLat: 41.9, minLon: -124.7, maxLat: 46.3, maxLon: -116.3 },
  { name: "Pennsylvania", abbr: "PA", minLat: 39.6, minLon: -80.6, maxLat: 42.4, maxLon: -74.6 },
  { name: "Rhode Island", abbr: "RI", minLat: 41.1, minLon: -71.9, maxLat: 42.1, maxLon: -71.1 },
  { name: "South Carolina", abbr: "SC", minLat: 32.0, minLon: -83.5, maxLat: 35.3, maxLon: -78.4 },
  { name: "South Dakota", abbr: "SD", minLat: 42.4, minLon: -104.1, maxLat: 46.1, maxLon: -96.3 },
  { name: "Tennessee", abbr: "TN", minLat: 34.9, minLon: -90.4, maxLat: 36.8, maxLon: -81.6 },
  { name: "Texas", abbr: "TX", minLat: 25.6, minLon: -106.8, maxLat: 36.6, maxLon: -93.4 },
  { name: "Utah", abbr: "UT", minLat: 36.9, minLon: -114.2, maxLat: 42.1, maxLon: -108.9 },
  { name: "Vermont", abbr: "VT", minLat: 42.6, minLon: -73.5, maxLat: 45.1, maxLon: -71.4 },
  { name: "Virginia", abbr: "VA", minLat: 36.5, minLon: -83.8, maxLat: 39.5, maxLon: -75.1 },
  { name: "Washington", abbr: "WA", minLat: 45.4, minLon: -124.9, maxLat: 49.1, maxLon: -116.9 },
  { name: "West Virginia", abbr: "WV", minLat: 37.1, minLon: -82.7, maxLat: 40.7, maxLon: -77.6 },
  { name: "Wisconsin", abbr: "WI", minLat: 42.4, minLon: -93.0, maxLat: 47.4, maxLon: -86.2 },
  { name: "Wyoming", abbr: "WY", minLat: 40.9, minLon: -111.2, maxLat: 45.1, maxLon: -104.0 },
];
