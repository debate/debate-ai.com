"use client";

import { useEffect, useMemo, useState } from "react";
import { ComposableMap, Geographies, Geography, Marker } from "react-simple-maps/core";
import type { UpcomingTournament } from "../client";
import { TOP_FORMATS, type TopFormat } from "../top-formats";
import { US_STATES, normalizeUsState, type UsStateCode } from "../us-states";
import {
  aggregateHeatmapData,
  bubbleRadius,
  heatmapCityLabel,
  loadCityCoordinates,
  stateFill,
} from "./aggregate";

/** us-atlas states-10m TopoJSON (CDN). */
export const GEO_URL = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";

const NAME_TO_CODE = new Map<string, UsStateCode>(
  (Object.entries(US_STATES) as Array<[UsStateCode, string]>).map(([code, name]) => [name.toLowerCase(), code]),
);

function stateCodeFromGeo(geo: { properties?: { name?: string | null; id?: string | number | null } | null }): UsStateCode | null {
  const name = typeof geo.properties?.name === "string" ? geo.properties.name.trim() : "";
  if (name) return NAME_TO_CODE.get(name.toLowerCase()) ?? null;
  const id = geo.properties?.id;
  return normalizeUsState(id == null ? null : String(id));
}

/**
 * US heatmap of recent and upcoming tournaments: state choropleth from summed
 * school/team counts, city markers sized by `sqrt(value/max)`. Format chips
 * narrow which events count. Clicking a state toggles it in the picker.
 */
export function TournamentHeatmap({
  tourns,
  selected,
  onToggleState,
  geoUrl = GEO_URL,
}: {
  tourns: readonly UpcomingTournament[];
  selected: readonly string[];
  onToggleState?: (code: string) => void;
  geoUrl?: string;
}) {
  const [format, setFormat] = useState<TopFormat | null>(null);
  const [gazetteer, setGazetteer] = useState<Record<string, Record<string, [number, number]>>>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadCityCoordinates().then((data) => {
      if (cancelled) return;
      setGazetteer(data);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const data = useMemo(
    () => aggregateHeatmapData(tourns, { format, gazetteer }),
    [tourns, format, gazetteer],
  );
  const chosen = useMemo(() => new Set(selected), [selected]);

  return (
    <div className="mt-3 space-y-2 rounded-md border bg-background p-2 sm:p-3" data-tournament-heatmap="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Recent &amp; upcoming · marker size scales with teams (registered schools)
        </p>
        <div role="group" aria-label="Filter heatmap by format" className="flex flex-wrap gap-1">
          <FormatChip label="All formats" pressed={format === null} onClick={() => setFormat(null)} />
          {TOP_FORMATS.map((f) => (
            <FormatChip key={f.id} label={f.label} pressed={format === f.id} onClick={() => setFormat(f.id)} />
          ))}
        </div>
      </div>
      <div className="relative w-full overflow-hidden rounded-md bg-[#f4f7fb]">
        {!ready ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Loading map…</p>
        ) : data.cities.length === 0 && data.maxStateValue === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">No placed US tournaments match this format.</p>
        ) : (
          <ComposableMap
            projection="geoAlbersUsa"
            projectionConfig={{ scale: 1000 }}
            width={800}
            height={500}
            className="mx-auto h-auto w-full max-w-3xl"
            role="img"
            aria-label="US map of tournament locations sized by team count"
          >
            <Geographies geography={geoUrl}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  const code = stateCodeFromGeo(geo);
                  const total = code ? data.stateTotals.get(code) : undefined;
                  const pressed = code != null && chosen.has(code);
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      fill={pressed ? "#1d4f7a" : stateFill(total, data.maxStateValue)}
                      stroke={pressed ? "#0f2f4a" : "#ffffff"}
                      strokeWidth={pressed ? 1 : 0.5}
                      tabIndex={code && onToggleState ? 0 : undefined}
                      style={{
                        outline: "none",
                        cursor: code && onToggleState ? "pointer" : "default",
                      }}
                      onClick={() => {
                        if (code && onToggleState) onToggleState(code);
                      }}
                      onKeyDown={(e) => {
                        if (!code || !onToggleState) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onToggleState(code);
                        }
                      }}
                    />
                  );
                })
              }
            </Geographies>
            {data.cities.map((city) => (
              <Marker key={city.id} coordinates={city.coordinates}>
                <circle
                  r={bubbleRadius(city.value, data.maxCityValue)}
                  fill="#c45c26"
                  fillOpacity={0.72}
                  stroke="#fff"
                  strokeWidth={0.75}
                >
                  <title>{heatmapCityLabel(city)}</title>
                </circle>
              </Marker>
            ))}
          </ComposableMap>
        )}
      </div>
    </div>
  );
}

function FormatChip({
  label,
  pressed,
  onClick,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`rounded-md border px-2 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
        pressed ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent"
      }`}
    >
      {label}
    </button>
  );
}
