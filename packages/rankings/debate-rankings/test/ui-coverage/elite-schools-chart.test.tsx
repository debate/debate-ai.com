// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { NdtSchoolHistory } from "../../src/sync/ndt-school-history";
import { click, flush, mount, type Mounted } from "../helpers/mount";

const m = vi.hoisted(() => ({
  history: null as unknown,
  fetchElite: vi.fn(),
}));

vi.mock("recharts", async () => {
  const React = await import("react");
  const DataContext = React.createContext<Record<string, number>[]>([]);
  return {
    LineChart: ({ data, children }: { data: Record<string, number>[]; children: ReactNode }) => (
      <DataContext.Provider value={data}>
        <svg>{children}</svg>
      </DataContext.Provider>
    ),
    CartesianGrid: () => null,
    Tooltip: () => null,
    Legend: () => null,
    XAxis: () => null,
    YAxis: ({ ticks, tickFormatter }: { ticks: number[]; tickFormatter: (n: number) => string }) => (
      <g data-testid="y-axis">{ticks.map((t) => tickFormatter(t)).join(",")}</g>
    ),
    ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
    Line: (props: {
      dataKey: string;
      strokeWidth: number;
      strokeOpacity: number;
      strokeDasharray?: string;
      onMouseEnter: () => void;
      dot: (p: { cx?: number; cy?: number; index?: number; payload?: { year: number } }) => ReactNode;
    }) => {
      const data = React.useContext(DataContext);
      const seriesIndex = Number(props.dataKey.slice(1));
      return (
        <g
          data-line={props.dataKey}
          data-width={props.strokeWidth}
          data-opacity={props.strokeOpacity}
          data-dash={props.strokeDasharray}
        >
          <path data-hover-line={props.dataKey} onMouseEnter={props.onMouseEnter} />
          {props.dot({ index: 0 })}
          {data.map((row, index) => (
            <g key={index} data-point={`${props.dataKey}:${row.year}`} data-value={row[props.dataKey]}>
              {props.dot({ cx: 500 - seriesIndex * 480, cy: index === 0 ? 40 : 300, index, payload: { year: row.year } })}
            </g>
          ))}
        </g>
      );
    },
  };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("../../src/leaderboard/lib/school-art-settings", () => ({ useSchoolLogo: () => undefined, useShowSchoolLogos: () => false }));
vi.mock("../../src/leaderboard/profile/ndtHistory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/profile/ndtHistory")>()),
  useNdtHistory: () => m.history,
}));
vi.mock("../../src/school-elite", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/school-elite")>()),
  fetchSchoolElite: m.fetchElite,
}));

import {
  EliteSchoolsBumpChart,
  HsEliteSchoolsSection,
  NdtEliteSchoolsChart,
  NdtEliteSchoolsSection,
  type EliteChartCopy,
} from "../../src/leaderboard/profile/NdtEliteSchoolsChart";
import { ELITE_RANK_FLOOR, type EliteSchoolsChart } from "../../src/leaderboard/profile/ndtEliteSchools";
import ndtHistory from "../../data/ndt-school-history.json";

const copy: EliteChartCopy = {
  id: "t-title",
  title: "Top schools",
  intro: "Intro text",
  rankOf: "NDT schools",
  seasonLabel: "this NDT",
  window: 4,
  empty: "Nothing this year.",
  titles: "NDT titles",
  name: (school) => `Name of ${school.school}`,
  href: (school) => `/schools/${school.school}`,
};

const manyAccomplishments = Array.from({ length: 12 }, (_, i) => ({ kind: "elim" as const, label: `Elim ${i}` }));

const chart: EliteSchoolsChart = {
  firstYear: 2023,
  lastYear: 2024,
  rankFromYear: 2020,
  schools: [
    {
      school: "Alpha",
      decadeRank: 1,
      total: 90,
      seasons: [
        { year: 2023, rank: 2, windowPoints: 20, seasonPoints: 5, accomplishments: [{ kind: "title", label: "NDT champion: A & B" }, { kind: "speaker", label: "1st speaker" }] },
        { year: 2024, rank: 1, windowPoints: 30, seasonPoints: 0, accomplishments: [] },
      ],
    },
    {
      school: "Beta",
      handle: "beta",
      decadeRank: 2,
      total: 50,
      seasons: [
        { year: 2023, rank: 90, windowPoints: 2, seasonPoints: 1, accomplishments: manyAccomplishments },
        { year: 2024, rank: 3, windowPoints: 8, seasonPoints: 4, accomplishments: [{ kind: "copeland", label: "Copeland winner" }] },
      ],
    },
  ],
};

let view: Mounted | null = null;
beforeEach(() => {
  m.history = null;
  m.fetchElite.mockReset();
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 600 });
});
afterEach(async () => {
  await view?.unmount();
  view = null;
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

const chips = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('[role="group"] button')];
const circle = (root: HTMLElement, key: string) =>
  root.querySelector(`[data-point="${key}"] circle.cursor-pointer`) as SVGCircleElement;
const fire = (el: Element, type: string) =>
  flush(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  });

describe("EliteSchoolsBumpChart", () => {
  it("renders nothing when there are no schools", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={{ ...chart, schools: [] }} copy={copy} />);
    expect(view.container.innerHTML).toBe("");
  });

  it("labels the section and numbered chips, with rank ticks for a short list", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} className="mine" />);
    const section = view.container.querySelector("section") as HTMLElement;
    expect(section.getAttribute("aria-labelledby")).toBe("t-title");
    expect(section.className).toContain("mine");
    expect(view.container.querySelector("h2")?.textContent).toBe("Top schools");
    expect(chips(view.container).map((c) => c.getAttribute("aria-label"))).toEqual(["1. Name of Alpha", "2. Name of Beta"]);
    expect(view.container.querySelector('[data-testid="y-axis"]')?.textContent).toBe(`#1,#5,#10,#15,#20,${ELITE_RANK_FLOOR}+`);
    expect(view.container.textContent).toContain(`Filled points are NDT titles. Ranks ${ELITE_RANK_FLOOR} and lower sit on the bottom line.`);
    expect(view.container.querySelector('a[href^="/schools/"]')).toBeNull();
  });

  it("charts every season and caps ranks at the floor", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} />);
    expect(view.container.querySelectorAll("[data-point]")).toHaveLength(4);
    expect(view.container.querySelector('[data-point="s1:2023"]')?.getAttribute("data-value")).toBe(String(ELITE_RANK_FLOOR));
    expect(view.container.querySelector('[data-point="s1:2024"]')?.getAttribute("data-value")).toBe("3");
    expect(view.container.querySelector('[data-line="s0"]')?.getAttribute("data-dash")).toBeNull();
  });

  it("dims other lines and links to the school while a chip is hovered, focused or pinned", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} />);
    const [alpha, beta] = chips(view.container);
    await fire(alpha, "mouseover");
    expect(alpha.className).not.toContain("opacity-40");
    expect(beta.className).toContain("opacity-40");
    expect(view.container.querySelector('[data-line="s1"]')?.getAttribute("data-opacity")).toBe("0.12");
    expect(view.container.querySelector('[data-line="s0"]')?.getAttribute("data-width")).toBe("3");
    expect(view.container.querySelector("a")?.getAttribute("href")).toBe("/schools/Alpha");
    expect(view.container.querySelector("a")?.textContent).toBe("Open Name of Alpha");

    await fire(alpha, "mouseout");
    expect(view.container.querySelector("a")).toBeNull();

    await flush(() => {
      beta.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(view.container.querySelector("a")?.getAttribute("href")).toBe("/schools/Beta");
    await flush(() => {
      beta.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(view.container.querySelector("a")).toBeNull();

    await click(beta);
    expect(beta.getAttribute("aria-pressed")).toBe("true");
    expect(beta.className).toContain("bg-muted");
    expect(view.container.querySelector("a")?.textContent).toBe("Open Name of Beta");
    await click(beta);
    expect(beta.getAttribute("aria-pressed")).toBe("false");
    expect(view.container.querySelector("a")).toBeNull();
  });

  it("follows a school when its line is hovered", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} />);
    await fire(view.container.querySelector('[data-hover-line="s1"]')!, "mouseover");
    expect(view.container.querySelector("a")?.textContent).toBe("Open Name of Beta");
  });

  it("opens a tooltip for a point on the right, above it in the lower half, listing accomplishments", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} />);
    expect(view.container.querySelector(".pointer-events-none")).toBeNull();
    await fire(circle(view.container, "s0:2024"), "mouseover");
    const tip = view.container.querySelector(".pointer-events-none") as HTMLElement;
    expect(tip.style.transform).toBe("translateY(calc(-100% - 10px))");
    expect(tip.style.left).toBe("232px");
    expect(tip.textContent).toContain("Name of Alpha");
    expect(tip.textContent).toContain("2024");
    expect(tip.textContent).toContain("#1 of NDT schools · 0 pts this NDT, 30 over 4 seasons");
    expect(tip.textContent).toContain("Nothing this year.");
  });

  it("places a left-side point's tooltip to its right and below the point, with a capped accomplishments list", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} />);
    await click(circle(view.container, "s1:2023"));
    const tip = view.container.querySelector(".pointer-events-none") as HTMLElement;
    expect(tip.style.left).toBe("32px");
    expect(tip.style.transform).toBe("translateY(10px)");
    expect(tip.querySelectorAll("li")).toHaveLength(11);
    expect(tip.textContent).toContain("+2 more");
    expect(tip.textContent).toContain("Elim 9");
    expect(tip.textContent).not.toContain("Elim 10");
  });

  it("marks title and copeland rows and shows their icons", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} />);
    await fire(circle(view.container, "s0:2023"), "mouseover");
    const rows = [...(view.container.querySelectorAll(".pointer-events-none li") as NodeListOf<HTMLElement>)];
    expect(rows.map((r) => r.textContent)).toEqual(["🏆NDT champion: A & B", "🎤1st speaker"]);
    expect(rows[0].className).toContain("font-medium");
    expect(rows[1].className).not.toContain("font-medium");
  });

  it("closes the tooltip on a tap away from the points or when the pointer leaves", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} />);
    const wrap = view.container.querySelector(".relative") as HTMLElement;
    await fire(circle(view.container, "s0:2023"), "mouseover");
    expect(view.container.querySelector(".pointer-events-none")).not.toBeNull();
    await click(circle(view.container, "s0:2023"));
    expect(view.container.querySelector(".pointer-events-none")).not.toBeNull();
    await click(wrap);
    expect(view.container.querySelector(".pointer-events-none")).toBeNull();

    await fire(circle(view.container, "s0:2023"), "mouseover");
    await fire(wrap, "mouseout");
    expect(view.container.querySelector(".pointer-events-none")).toBeNull();
  });

  it("hides a dimmed school's hit targets while another is in focus", async () => {
    view = await mount(<EliteSchoolsBumpChart chart={chart} copy={copy} />);
    expect(circle(view.container, "s1:2024")).not.toBeNull();
    await fire(chips(view.container)[0], "mouseover");
    expect(circle(view.container, "s1:2024")).toBeNull();
    expect(circle(view.container, "s0:2024")).not.toBeNull();
  });

  it("labels each rank with a ticked axis and a taller chart for a full Top 20", async () => {
    const twenty: EliteSchoolsChart = {
      ...chart,
      schools: Array.from({ length: 20 }, (_, i) => ({ ...chart.schools[0], school: `S${i}`, decadeRank: i + 1 })),
    };
    view = await mount(<EliteSchoolsBumpChart chart={twenty} copy={copy} />);
    const ticks = view.container.querySelector('[data-testid="y-axis"]')?.textContent ?? "";
    expect(ticks.split(",")).toHaveLength(21);
    expect(ticks.endsWith(`#20,${ELITE_RANK_FLOOR}+`)).toBe(true);
    expect(view.container.querySelector('[data-slot="chart"]')?.className).toContain("h-[460px]");
    expect(view.container.querySelector('[data-line="s12"]')?.getAttribute("data-dash")).toBe("6 3");
  });
});

describe("NdtEliteSchoolsChart and section", () => {
  it("builds the NDT chart from a history and names its decade", async () => {
    view = await mount(<NdtEliteSchoolsChart history={ndtHistory as unknown as NdtSchoolHistory[]} className="ndt" />);
    const section = view.container.querySelector("section") as HTMLElement;
    expect(section.className).toContain("ndt");
    expect(section.querySelector("h2")?.textContent).toBe("Top 20: the top college programs of the last decade");
    expect(chips(view.container)).toHaveLength(20);
    expect(section.textContent).toContain("The twenty schools with the most NDT points");
    await fire(chips(view.container)[0], "mouseover");
    expect(view.container.querySelector("a")?.getAttribute("href")).toMatch(/^\/\S+/);
  });

  it("shows a loading note until the history arrives", async () => {
    view = await mount(<NdtEliteSchoolsSection className="load" />);
    expect(view.container.textContent).toBe("Loading the top 20 chart...");
    expect(view.container.firstElementChild?.className).toContain("load");
    m.history = ndtHistory;
    await view.rerender(<NdtEliteSchoolsSection />);
    expect(view.container.querySelector("section")).not.toBeNull();
  });
});

describe("HsEliteSchoolsSection", () => {
  it("shows a loading note, then the event's chart with handle-based links", async () => {
    let resolve!: (value: EliteSchoolsChart) => void;
    m.fetchElite.mockReturnValue(new Promise<EliteSchoolsChart>((r) => (resolve = r)));
    view = await mount(<HsEliteSchoolsSection event="Public Forum" className="hs" />);
    expect(view.container.textContent).toBe("Loading the top 20 chart...");
    await flush(() => resolve(chart));
    expect(view.container.querySelector("h2")?.textContent).toContain("top high school PF programs");
    expect(m.fetchElite).toHaveBeenCalledWith("Public Forum");
    await fire(chips(view.container)[1], "mouseover");
    expect(view.container.querySelector("a")?.getAttribute("href")).toBe("/@beta");
    await fire(chips(view.container)[0], "mouseover");
    expect(view.container.querySelector("a")?.getAttribute("href")).toMatch(/^\/.*alpha/i);
  });

  it("shows the Policy chart without a heading or intro, at two-thirds height", async () => {
    m.fetchElite.mockResolvedValue(chart);
    view = await mount(<HsEliteSchoolsSection event="Policy" />);
    expect(view.container.querySelector("h2")).toBeNull();
    expect(view.container.textContent).not.toContain("Tournament of Champions finishes");
    expect(view.container.textContent).not.toContain("top high school Policy programs");
    expect(chips(view.container).length).toBeGreaterThan(0);
    const chartClass = view.container.querySelector('[data-slot="chart"]')?.className ?? "";
    expect(chartClass).toContain("h-[307px]");
    expect(chartClass).toContain("sm:h-[347px]");
    expect(chartClass).not.toContain("h-[460px]");
  });

  it("renders nothing when the chart fails to load", async () => {
    m.fetchElite.mockRejectedValue(new Error("down"));
    view = await mount(<HsEliteSchoolsSection event="Policy" />);
    await flush();
    expect(view.container.innerHTML).toBe("");
  });

  it("reloads when the event changes, showing the loading note for the new event", async () => {
    m.fetchElite.mockImplementation((event: string) =>
      event === "Policy" ? Promise.resolve(chart) : new Promise(() => {}),
    );
    view = await mount(<HsEliteSchoolsSection event="Policy" />);
    expect(view.container.querySelector("section")?.getAttribute("aria-label")).toContain("Policy");
    await view.rerender(<HsEliteSchoolsSection event="Lincoln-Douglas" />);
    expect(view.container.textContent).toBe("Loading the top 20 chart...");
    expect(m.fetchElite).toHaveBeenLastCalledWith("Lincoln-Douglas");
  });
});
