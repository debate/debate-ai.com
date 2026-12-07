"use client";

import { useEffect, useMemo, useState } from "react";
import { ComposableMap, Geographies, Geography, Marker } from "react-simple-maps/core";
import { tournamentHrefs } from "../../routes";
import type { UpcomingTournament } from "../client";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "../hover-card";
import { defaultLink, useOptionalTournaments, type LinkLike } from "../shared";
import { TOP_FORMATS, type TopFormat } from "../top-formats";
import { US_STATES, normalizeUsState, type UsStateCode } from "../us-states";
import {
  aggregateHeatmapData,
  bubbleRadius,
  heatmapCityLabel,
  heatmapTournamentHref,
  loadCityCoordinates,
  stateFill,
  type HeatmapCity,
  type HeatmapCityTournament,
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
 * narrow which events count. Clicking a state toggles it in the picker (selection
 * stays sticky until Clear states). Hovering a city bubble lists the tournaments
 * there; listed names (and single-tournament bubbles) link to invite/results.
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
  const ctx = useOptionalTournaments();
  const hrefs = ctx?.hrefs ?? tournamentHrefs("/tournament");
  const Link = ctx?.Link ?? defaultLink;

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
                <CityBubble
                  city={city}
                  radius={bubbleRadius(city.value, data.maxCityValue)}
                  hrefs={hrefs}
                  Link={Link}
                />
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

type HeatmapHrefs = { tournament: (id: number) => string; results: (id: number) => string };
type HeatmapLink = LinkLike;

/**
 * City marker: hover (and click-to-pin) lists tournaments at that spot. Does not
 * touch the States multi-select — only navigates via tournament/results links.
 */
function CityBubble({
  city,
  radius,
  hrefs,
  Link,
}: {
  city: HeatmapCity;
  radius: number;
  hrefs: HeatmapHrefs;
  Link: HeatmapLink;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const label = heatmapCityLabel(city);

  return (
    <HoverCard
      open={open}
      onOpenChange={(next) => {
        if (!next && pinned) return;
        setOpen(next);
      }}
      openDelay={120}
      closeDelay={120}
    >
      <HoverCardTrigger asChild>
        <circle
          r={radius}
          fill="#c45c26"
          fillOpacity={0.72}
          stroke="#fff"
          strokeWidth={0.75}
          role="button"
          tabIndex={0}
          aria-label={label}
          data-city-bubble={city.id}
          style={{ cursor: "pointer", outline: "none" }}
          onClick={(e) => {
            // Keep state selection sticky: bubble clicks never toggle states.
            e.stopPropagation();
            setPinned(true);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            e.stopPropagation();
            setPinned(true);
            setOpen((value) => !value);
          }}
        >
          <title>{label}</title>
        </circle>
      </HoverCardTrigger>
      <HoverCardContent
        className="w-72 p-0"
        side="top"
        align="center"
        data-city-bubble-panel={city.id}
        onPointerDown={(e) => {
          e.stopPropagation();
          setPinned(true);
        }}
        onPointerDownOutside={() => {
          setPinned(false);
          setOpen(false);
        }}
        onEscapeKeyDown={() => {
          setPinned(false);
          setOpen(false);
        }}
      >
        <CityTournamentList city={city} hrefs={hrefs} Link={Link} />
      </HoverCardContent>
    </HoverCard>
  );
}

function CityTournamentList({
  city,
  hrefs,
  Link,
}: {
  city: HeatmapCity;
  hrefs: HeatmapHrefs;
  Link: HeatmapLink;
}) {
  return (
    <div className="max-h-64 overflow-y-auto">
      <div className="border-b px-3 py-2">
        <p className="text-sm font-medium">
          {city.city}, {city.state}
        </p>
        <p className="text-xs text-muted-foreground">{heatmapCityLabel(city).split(": ")[1]}</p>
      </div>
      <ul className="py-1" data-city-tournament-list="">
        {city.items.map((item) => (
          <CityTournamentRow key={item.tournId} item={item} hrefs={hrefs} Link={Link} />
        ))}
      </ul>
    </div>
  );
}

function CityTournamentRow({
  item,
  hrefs,
  Link,
}: {
  item: HeatmapCityTournament;
  hrefs: HeatmapHrefs;
  Link: HeatmapLink;
}) {
  const href = heatmapTournamentHref(item, hrefs);
  const teams = `${item.schoolCount} ${item.schoolCount === 1 ? "team" : "teams"}`;
  return (
    <li>
      <Link
        href={href}
        className="block px-3 py-2 text-sm transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
        aria-label={`${item.name}${item.past ? " results" : ""}`}
        title={item.past ? "Open results" : "Open tournament"}
      >
        <span className="font-medium text-foreground">{item.name}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {[item.dates, teams, item.past ? "Results" : "Upcoming"].filter(Boolean).join(" · ")}
        </span>
      </Link>
    </li>
  );
}
