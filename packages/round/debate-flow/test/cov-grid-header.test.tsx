// @vitest-environment jsdom
/**
 * The round header: participants line, the zoom control (clamping, the
 * click-to-edit percentage) and the Info / RFD / shortcuts buttons.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import RoundHeader from "../src/components/flow/header/RoundHeader";
import ZoomControl from "../src/components/flow/header/ZoomControl";
import { makeFlowRound } from "../src/lib/model/flow";
import { useFlowStore, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from "../src/lib/store/useFlowStore";

import { click, flush, key, mount, typeInto, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const $ = (testid: string) => document.querySelector<HTMLElement>(`[data-testid=${testid}]`);
const zoom = () => useFlowStore.getState().gridZoom;

beforeEach(() => {
    useFlowStore.setState({ tooltips: false, gridZoom: 1, round: makeFlowRound({ event: "policy" }) });
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("ZoomControl", () => {
    beforeEach(async () => {
        mounted = await mount(<ZoomControl />);
    });

    it("shows the zoom as a rounded percentage", async () => {
        expect($("zoom-pct")!.textContent).toBe("100%");
        await flush(() => useFlowStore.setState({ gridZoom: 1.2345 }));
        expect($("zoom-pct")!.textContent).toBe("123%");
    });

    it("steps the zoom with the minus and plus buttons", async () => {
        await click($("zoom-in-btn")!);
        expect(zoom()).toBeCloseTo(1 + ZOOM_STEP, 5);
        await click($("zoom-out-btn")!);
        await click($("zoom-out-btn")!);
        expect(zoom()).toBeCloseTo(1 - ZOOM_STEP, 5);
        expect($("zoom-pct")!.textContent).toBe("90%");
    });

    it("sets the zoom from the slider", async () => {
        const input = $("zoom-slider")!.querySelector<HTMLInputElement>("input[type=range]")!;
        expect(input.min).toBe(String(ZOOM_MIN));
        await typeInto(input, "1.75");
        expect(zoom()).toBe(1.75);
        expect($("zoom-pct")!.textContent).toBe("175%");
    });

    it("stops stepping at the bounds", async () => {
        await flush(() => useFlowStore.setState({ gridZoom: ZOOM_MIN }));
        await click($("zoom-out-btn")!);
        expect(zoom()).toBe(ZOOM_MIN);
        await flush(() => useFlowStore.setState({ gridZoom: ZOOM_MAX }));
        await click($("zoom-in-btn")!);
        expect(zoom()).toBe(ZOOM_MAX);
    });

    it("opens the editor seeded with the current percentage and commits on Enter", async () => {
        await click($("zoom-pct")!);
        const input = $("zoom-input") as HTMLInputElement;
        expect(input.value).toBe("100");
        await typeInto(input, "150");
        await key(input, { key: "Enter" });
        expect(zoom()).toBe(1.5);
        expect($("zoom-input")).toBeNull();
        expect($("zoom-pct")!.textContent).toBe("150%");
    });

    it("clamps a typed value into the allowed range", async () => {
        await click($("zoom-pct")!);
        await typeInto($("zoom-input") as HTMLInputElement, "9999");
        await key($("zoom-input")!, { key: "Enter" });
        expect(zoom()).toBe(ZOOM_MAX);

        await click($("zoom-pct")!);
        await typeInto($("zoom-input") as HTMLInputElement, "1");
        await key($("zoom-input")!, { key: "Enter" });
        expect(zoom()).toBe(ZOOM_MIN);
    });

    it("ignores a draft that is not a number", async () => {
        await click($("zoom-pct")!);
        await typeInto($("zoom-input") as HTMLInputElement, "abc");
        await key($("zoom-input")!, { key: "Enter" });
        expect(zoom()).toBe(1);
        expect($("zoom-input")).toBeNull();
    });

    it("abandons the edit on Escape and commits on blur", async () => {
        await click($("zoom-pct")!);
        await typeInto($("zoom-input") as HTMLInputElement, "200");
        await key($("zoom-input")!, { key: "Escape" });
        expect(zoom()).toBe(1);
        expect($("zoom-input")).toBeNull();

        await click($("zoom-pct")!);
        const input = $("zoom-input") as HTMLInputElement;
        await typeInto(input, "75");
        await flush(() => {
            input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        });
        expect(zoom()).toBe(0.75);
        expect($("zoom-input")).toBeNull();
    });
});

describe("RoundHeader", () => {
    const withTeams = () => {
        const round = makeFlowRound({ event: "policy" });
        round.scouting = {
            ...round.scouting,
            affSchool: "Lincoln",
            negSchool: "Jefferson",
            aff: { first: { first: "Ann", last: "Zed" }, second: { first: "Bo", last: "Adams" } },
            neg: { first: { first: "Cy", last: "Moss" }, second: { first: "", last: "" } },
        };
        useFlowStore.setState({ round });
    };

    it("renders nothing without a round", async () => {
        useFlowStore.setState({ round: null });
        mounted = await mount(<RoundHeader />);
        expect($("round-header")).toBeNull();
    });

    it("names the teams by school and alphabetised last-name initials", async () => {
        withTeams();
        mounted = await mount(<RoundHeader />);
        expect($("round-header")!.textContent).toContain("Lincoln AZ vs Jefferson CM");
    });

    it("falls back to the side labels when a team has no school", async () => {
        mounted = await mount(<RoundHeader />);
        expect($("round-header")!.textContent).toContain("Aff vs Neg");
    });

    it("opens the info panel, the cheatsheet and toggles the RFD drawer", async () => {
        withTeams();
        useFlowStore.setState({ infoOpen: false, cheatsheetOpen: false, rfdOpen: false });
        mounted = await mount(<RoundHeader />);
        await click($("info-btn")!);
        expect(useFlowStore.getState().infoOpen).toBe(true);
        await click($("guide-btn")!);
        expect(useFlowStore.getState().cheatsheetOpen).toBe(true);
        await click($("rfd-btn")!);
        expect(useFlowStore.getState().rfdOpen).toBe(true);
        await click($("rfd-btn")!);
        expect(useFlowStore.getState().rfdOpen).toBe(false);
    });

    it("mounts the zoom control inside the header", async () => {
        mounted = await mount(<RoundHeader />);
        expect($("round-header")!.contains($("zoom-control"))).toBe(true);
    });
});
