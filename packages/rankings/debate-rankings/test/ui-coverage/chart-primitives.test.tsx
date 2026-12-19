// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ReactNode } from "react";
import { mount, type Mounted } from "../helpers/mount";

vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import {
  ChartContainer,
  ChartLegendContent,
  ChartStyle,
  ChartTooltipContent,
  type ChartConfig,
} from "../../src/leaderboard/ui/charts/chart";

let view: Mounted | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

const config: ChartConfig = {
  aff: { label: "Affirmative", color: "#2563eb" },
  neg: { label: "Negative", theme: { light: "#dc2626", dark: "#f87171" } },
  plain: { label: "Plain" },
};

const inContainer = (child: ReactNode, cfg: ChartConfig = config) => (
  <ChartContainer config={cfg} id="c1" className="extra">
    <>{child}</>
  </ChartContainer>
);

describe("ChartContainer and ChartStyle", () => {
  it("scopes theme CSS variables to the chart id, with a dark variant", async () => {
    view = await mount(inContainer(<span id="child" />));
    const chart = view.container.querySelector("[data-slot=chart]") as HTMLElement;
    expect(chart.getAttribute("data-chart")).toBe("chart-c1");
    expect(chart.className).toContain("extra");
    const css = chart.querySelector("style")?.textContent ?? "";
    expect(css).toContain("[data-chart=chart-c1]");
    expect(css).toContain("--color-aff: #2563eb;");
    expect(css).toContain("--color-neg: #dc2626;");
    expect(css).toContain(".dark [data-chart=chart-c1]");
    expect(css).toContain("--color-neg: #f87171;");
    expect(css).not.toContain("--color-plain");
    expect(chart.querySelector("#child")).not.toBeNull();
  });

  it("derives an id when none is given and emits no style when nothing is colored", async () => {
    view = await mount(
      <ChartContainer config={{ plain: { label: "Plain" } }}>
        <span />
      </ChartContainer>,
    );
    const chart = view.container.querySelector("[data-slot=chart]") as HTMLElement;
    expect(chart.getAttribute("data-chart")).toMatch(/^chart-[^:]+$/);
    expect(chart.querySelector("style")).toBeNull();
  });

  it("skips a theme color that is missing for one mode", async () => {
    view = await mount(<ChartStyle id="x" config={{ k: { theme: { light: "#111", dark: "" } } }} />);
    const css = view.container.querySelector("style")?.textContent ?? "";
    expect(css).toContain("--color-k: #111;");
    expect(css).not.toContain("--color-k: ;");
  });
});

describe("ChartTooltipContent", () => {
  it("throws outside a chart container", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(mount(<ChartTooltipContent active payload={[{ name: "aff", value: 1, payload: {} }] as never} />)).rejects.toThrow(
      "useChart must be used within a <ChartContainer />",
    );
    spy.mockRestore();
  });

  it("renders nothing while inactive or without a payload", async () => {
    view = await mount(inContainer(<ChartTooltipContent active={false} payload={[{ name: "aff", payload: {} }] as never} />));
    expect(view.container.querySelector(".shadow-xl")).toBeNull();
    await view.rerender(inContainer(<ChartTooltipContent active payload={[] as never} />));
    expect(view.container.querySelector(".shadow-xl")).toBeNull();
  });

  it("shows the config label, compactly formatted numeric values and the series color indicator", async () => {
    view = await mount(
      inContainer(
        <ChartTooltipContent
          active
          label="aff"
          payload={[
            { name: "aff", dataKey: "aff", value: 12345, color: "#2563eb", payload: { fill: "#00ff00" } },
            { name: "hidden", value: 3, type: "none", payload: {} },
            { name: "neg", value: "7%", color: "#dc2626", payload: {} },
          ] as never}
        />,
      ),
    );
    const tooltip = view.container.querySelector(".shadow-xl") as HTMLElement;
    expect(tooltip.querySelector(".font-medium")?.textContent).toBe("Affirmative");
    const rows = [...(tooltip.querySelector(":scope > .grid") as HTMLElement).children];
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("Affirmative");
    expect(rows[0].textContent).toContain("12k");
    expect(rows[1].textContent).toContain("Negative");
    expect(rows[1].textContent).toContain("7%");
    expect((rows[0].querySelector("div.shrink-0") as HTMLElement).style.getPropertyValue("--color-bg")).toBe("#00ff00");
    expect((rows[1].querySelector("div.shrink-0") as HTMLElement).style.getPropertyValue("--color-bg")).toBe("#dc2626");
  });

  it("honors hideLabel, hideIndicator, a custom color and a labelFormatter", async () => {
    const payload = [{ name: "aff", dataKey: "aff", value: 2, payload: {} }];
    view = await mount(inContainer(<ChartTooltipContent active hideLabel hideIndicator payload={payload as never} />));
    expect(view.container.querySelector(".shadow-xl > .font-medium")).toBeNull();
    expect(view.container.querySelector("div.shrink-0")).toBeNull();

    await view.rerender(
      inContainer(
        <ChartTooltipContent
          active
          color="#123456"
          label="Round 1"
          labelFormatter={(value) => `fmt:${String(value)}`}
          labelClassName="lab"
          payload={payload as never}
        />,
      ),
    );
    expect(view.container.querySelector(".lab")?.textContent).toBe("fmt:Round 1");
    expect((view.container.querySelector("div.shrink-0") as HTMLElement).style.getPropertyValue("--color-bg")).toBe("#123456");
  });

  it("falls back to the raw string label and omits the label when nothing resolves", async () => {
    const payload = [{ name: "aff", dataKey: "aff", value: 2, payload: {} }];
    view = await mount(inContainer(<ChartTooltipContent active label="Round 9" payload={payload as never} />));
    expect(view.container.querySelector(".shadow-xl > .font-medium")?.textContent).toBe("Round 9");
    await view.rerender(inContainer(<ChartTooltipContent active payload={[{ name: "zzz", value: 1, payload: {} }] as never} />, {}));
    expect(view.container.querySelector(".shadow-xl > .font-medium")).toBeNull();
  });

  it("nests the label inside the row for a single line or dashed indicator", async () => {
    view = await mount(
      inContainer(
        <ChartTooltipContent active indicator="dashed" label="aff" payload={[{ name: "aff", dataKey: "aff", value: 5, payload: {} }] as never} />,
      ),
    );
    expect(view.container.querySelector(".shadow-xl > .font-medium")).toBeNull();
    expect(view.container.querySelector(".items-end .font-medium")?.textContent).toBe("Affirmative");
    expect(view.container.querySelector("div.shrink-0")?.className).toContain("border-dashed");
    expect(view.container.querySelector("div.shrink-0")?.className).toContain("my-0.5");
  });

  it("uses a custom formatter when given, and an icon over the indicator", async () => {
    const Icon = () => <svg id="icon" />;
    view = await mount(
      inContainer(
        <ChartTooltipContent
          active
          indicator="line"
          formatter={(value, name) => <b className="fmt">{`${name}=${String(value)}`}</b>}
          payload={[
            { name: "aff", value: 4, payload: {} },
            { name: "neg", payload: {} },
          ] as never}
        />,
        { aff: { label: "A" }, neg: { label: "N", icon: Icon } },
      ),
    );
    expect(view.container.querySelector(".fmt")?.textContent).toBe("aff=4");
    expect(view.container.querySelector("#icon")).not.toBeNull();
    expect(view.container.querySelector("div.shrink-0")).toBeNull();
  });

  it("reads the config key from a nested payload value when the top level has none", async () => {
    view = await mount(
      inContainer(
        <ChartTooltipContent
          active
          nameKey="side"
          indicator="line"
          payload={[{ value: 1, payload: { side: "neg" } }] as never}
        />,
      ),
    );
    expect(view.container.textContent).toContain("Negative");
  });
});

describe("ChartLegendContent", () => {
  it("renders nothing without a payload", async () => {
    view = await mount(inContainer(<ChartLegendContent payload={[] as never} />));
    expect(view.container.querySelector(".justify-center.gap-4")).toBeNull();
  });

  it("lists legend entries with config labels and color swatches, at the bottom by default", async () => {
    view = await mount(
      inContainer(
        <ChartLegendContent
          className="lg"
          payload={[
            { value: "aff", dataKey: "aff", color: "#2563eb", type: "line" },
            { value: "x", dataKey: "x", color: "#000", type: "none" },
            { value: "neg", dataKey: "neg", color: "#dc2626", type: "line" },
          ] as never}
        />,
      ),
    );
    const legend = view.container.querySelector(".lg") as HTMLElement;
    expect(legend.className).toContain("pt-3");
    const items = [...legend.children] as HTMLElement[];
    expect(items.map((i) => i.textContent)).toEqual(["Affirmative", "Negative"]);
    expect((items[0].firstElementChild as HTMLElement).style.backgroundColor).toBe("rgb(37, 99, 235)");
  });

  it("puts the legend on top and shows or hides config icons", async () => {
    const Icon = () => <svg id="legend-icon" />;
    const payload = [{ value: "aff", dataKey: "aff", color: "#2563eb", type: "line" as const }];
    view = await mount(inContainer(<ChartLegendContent className="lg" verticalAlign="top" nameKey="aff" payload={payload as never} />, { aff: { label: "A", icon: Icon } }));
    expect(view.container.querySelector(".lg")?.className).toContain("pb-3");
    expect(view.container.querySelector("#legend-icon")).not.toBeNull();
    await view.rerender(inContainer(<ChartLegendContent className="lg" hideIcon payload={payload as never} />, { aff: { label: "A", icon: Icon } }));
    expect(view.container.querySelector("#legend-icon")).toBeNull();
    expect(view.container.querySelector(".lg")?.textContent).toBe("A");
  });
});
