/**
 * Resolve a tournament city to `[longitude, latitude]` for map markers.
 * Looks up `us-cities-by-state.json` (GeoNames-derived US places), then
 * falls back to a state centroid so a placed US tournament still appears.
 */

import type { UsStateCode } from "../us-states";
import { US_STATES, normalizeUsState, usStateOf } from "../us-states";

/** Approximate geographic centers of US states / DC for fallback markers. */
export const STATE_CENTROIDS: Record<UsStateCode, [number, number]> = {
  AL: [-86.9023, 32.3182],
  AK: [-152.4044, 61.3707],
  AZ: [-111.4312, 33.7298],
  AR: [-92.3731, 34.9697],
  CA: [-119.4179, 36.7783],
  CO: [-105.3111, 39.0598],
  CT: [-72.7554, 41.5978],
  DE: [-75.5071, 39.3185],
  DC: [-77.0369, 38.9072],
  FL: [-81.5158, 27.6648],
  GA: [-83.5007, 32.1656],
  HI: [-157.4983, 19.8968],
  ID: [-114.4788, 44.2405],
  IL: [-89.3985, 40.6331],
  IN: [-86.2816, 39.8494],
  IA: [-93.6209, 42.0115],
  KS: [-98.4842, 38.5266],
  KY: [-84.6701, 37.6681],
  LA: [-91.9623, 31.1695],
  ME: [-69.4455, 44.6939],
  MD: [-76.6413, 39.0639],
  MA: [-71.5301, 42.2302],
  MI: [-84.5361, 43.3266],
  MN: [-94.6859, 46.7296],
  MS: [-89.6787, 32.7416],
  MO: [-92.2881, 38.4561],
  MT: [-110.4544, 46.8797],
  NE: [-99.9018, 41.4925],
  NV: [-117.0554, 38.8026],
  NH: [-71.5724, 43.1939],
  NJ: [-74.5210, 40.0583],
  NM: [-106.2485, 34.5199],
  NY: [-75.4652, 42.1657],
  NC: [-79.8064, 35.7596],
  ND: [-101.0020, 47.5515],
  OH: [-82.7649, 40.3888],
  OK: [-97.5084, 35.5653],
  OR: [-122.0709, 44.5720],
  PA: [-77.2098, 40.5908],
  RI: [-71.5118, 41.6809],
  SC: [-80.9450, 33.8569],
  SD: [-99.9018, 44.2998],
  TN: [-86.6923, 35.7478],
  TX: [-99.9018, 31.9686],
  UT: [-111.8624, 39.3210],
  VT: [-72.7107, 44.0459],
  VA: [-78.6569, 37.4316],
  WA: [-121.4905, 47.4009],
  WV: [-80.6227, 38.4912],
  WI: [-89.6165, 44.2685],
  WY: [-107.3025, 43.0759],
};

type CitiesByState = Record<string, Record<string, [number, number]>>;

let citiesByState: CitiesByState | null = null;
let citiesLoad: Promise<CitiesByState> | null = null;

/** Public URL of the gazetteer among the web app's static assets (ROOT_ASSETS). */
export const US_CITIES_ASSET_PATH = "/_data/us-cities-by-state.json";

/** Load the city gazetteer once; safe to call from the client on map open.
 *  Fetches the JSON from static assets so the ~532 KiB file is not a Worker
 *  module under Cloudflare's no_bundle upload cap. */
export function loadCityCoordinates(): Promise<CitiesByState> {
  if (citiesByState) return Promise.resolve(citiesByState);
  if (!citiesLoad) {
    citiesLoad = fetch(US_CITIES_ASSET_PATH)
      .then((response) => {
        if (!response.ok) throw new Error(`${US_CITIES_ASSET_PATH} answered ${response.status}`);
        return response.json() as Promise<CitiesByState>;
      })
      .then((data) => {
        citiesByState = data;
        return data;
      });
  }
  return citiesLoad;
}

/** Inject a gazetteer in tests so markers resolve without the full JSON. */
export function setCityCoordinatesForTests(data: CitiesByState | null): void {
  citiesByState = data;
  citiesLoad = data ? Promise.resolve(data) : null;
}

/** The city part of a Tabroom location: "Dallas" from "Dallas" or "Dallas, TX". */
export function cityNameOf(location: string | null | undefined): string | null {
  const raw = location?.trim();
  if (!raw) return null;
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  // Drop a trailing state/country token when present.
  if (parts.length > 1 && (normalizeUsState(parts[parts.length - 1]) || /^(usa|us|united states)$/i.test(parts[parts.length - 1]))) {
    parts.pop();
  }
  const city = parts.join(", ").trim();
  return city || null;
}

/**
 * `[lng, lat]` for a tournament's city when it can be placed in a US state.
 * Prefers a gazetteer hit for `city|state`, else the state centroid.
 */
export function coordinatesFor(
  t: { location?: string | null; state?: string | null; country?: string | null },
  gazetteer: CitiesByState = citiesByState ?? {},
): { city: string; state: UsStateCode; coordinates: [number, number] } | null {
  const state = usStateOf(t);
  if (!state) return null;
  const city = cityNameOf(t.location) ?? US_STATES[state];
  const hit = gazetteer[state]?.[city.toLowerCase()];
  return {
    city,
    state,
    coordinates: hit ?? STATE_CENTROIDS[state],
  };
}
