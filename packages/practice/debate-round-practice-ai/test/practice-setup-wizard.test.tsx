// @vitest-environment jsdom
/**
 * @fileoverview The merged Practice vs AI page's setup: difficulty, topic,
 * opponent, then the opponent's prep brief and starting the round with it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ALL_BOTS, DEFAULT_PHASE_TIMINGS } from "../src/ui/bots";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const client = vi.hoisted(() => ({
  createDebate: vi.fn(),
  findPrepEvidence: vi.fn(),
  prepareCase: vi.fn(),
}));
vi.mock("../src/client", () => client);

const { PracticeSetupWizard } = await import("../src/ui/PracticeSetupWizard");
const { NATIONAL_HEALTHCARE_TOPIC } = await import("../src/backend/round-plan");

const MEDIUM_BOT = ALL_BOTS.find((b) => b.level === "Medium")!;
const cards = [{ tag: "Regulation curbs misinformation", cite: "Smith 24" }];
const cases = [{ title: "Michigan AB Aff", owner: "Michigan AB" }];
const brief = {
  summary: "Clash is over speech versus harm.",
  yourArguments: [{ claim: "Misinformation harms democracy", warrant: "", cardIndexes: [0] }],
  opponentArguments: [{ claim: "Speech is chilled", warrant: "", cardIndexes: [] }],
  generated: true,
};

let mounted: Mounted | null = null;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  client.createDebate.mockResolvedValue({ debateId: "debate-7" });
  client.findPrepEvidence.mockResolvedValue({ cards, cases });
  client.prepareCase.mockResolvedValue(brief);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await mounted?.unmount();
  mounted = null;
});

const button = (container: HTMLElement, text: string) =>
  [...container.querySelectorAll("button")].find((node) => node.textContent?.includes(text))!;

describe("PracticeSetupWizard", () => {
  it("walks difficulty → topic → opponent → prep → arguments, then starts the round with the plan", async () => {
    const onStart = vi.fn();
    mounted = await mount(<PracticeSetupWizard onStart={onStart} apiBaseUrl="/api/test" />);
    const { container } = mounted;

    expect(button(container, "Next").disabled).toBe(true);
    await click(button(container, "Medium"));
    await click(button(container, "Next"));

    await type(container.querySelector<HTMLInputElement>("#practice-topic")!, "Should social media be regulated?");
    await click(button(container, "Against"));
    await click(button(container, "With evidence"));
    await click(button(container, "Next"));

    // Only the chosen difficulty's opponents are offered.
    expect(container.textContent).toContain(MEDIUM_BOT.name);
    expect(container.textContent).not.toContain(ALL_BOTS.find((b) => b.level === "Legends")!.name);
    await click(button(container, MEDIUM_BOT.name));
    await click(button(container, "Prep my case"));
    await flush(async () => {});

    expect(client.findPrepEvidence).toHaveBeenCalledWith("Should social media be regulated?", expect.anything());
    expect(client.prepareCase).toHaveBeenCalledWith(
      expect.objectContaining({ botName: MEDIUM_BOT.name, stance: "against", cards, cases, evidence: "with" }),
      expect.objectContaining({ baseUrl: "/api/test" }),
    );
    expect(container.textContent).toContain("Clash is over speech versus harm.");
    expect(container.textContent).toContain("Your case (Against)");
    expect(container.textContent).toContain("Regulation curbs misinformation — Smith 24");
    expect(container.textContent).toContain("Michigan AB Aff");

    await click(button(container, "Choose arguments"));
    expect(container.textContent).toContain("Choose your arguments");
    // A custom topic ticks every brief argument; add one of the debater's own.
    await type(container.querySelector<HTMLInputElement>("#practice-custom-argument")!, "Section 230 reform solves");
    await click(button(container, "Add"));

    await click(button(container, "Start round"));
    await flush(async () => {});
    expect(onStart).toHaveBeenCalledWith({
      debateId: "debate-7",
      botName: MEDIUM_BOT.name,
      botLevel: "Medium",
      topic: "Should social media be regulated?",
      stance: "against",
      phaseTimings: DEFAULT_PHASE_TIMINGS,
      brief,
      cards,
      cases,
      plan: {
        evidence: "with",
        userArguments: [
          { title: "Misinformation harms democracy" },
          { title: "Section 230 reform solves", kind: "custom" },
        ],
        botArguments: [{ title: "Speech is chilled" }],
        cards: [{ tag: "Regulation curbs misinformation", cite: "Smith 24" }],
      },
    });
    // The same plan goes to /vsbot/create, so the round keeps it in Debate History.
    expect(client.createDebate.mock.calls[0][0].plan).toEqual(onStart.mock.calls[0][0].plan);
  });

  it("opens on national health insurance with single payer and the neg's disads, and skips the card search without evidence", async () => {
    const onStart = vi.fn();
    mounted = await mount(<PracticeSetupWizard onStart={onStart} />);
    const { container } = mounted;

    await click(button(container, "Medium"));
    await click(button(container, "Next"));
    expect(container.querySelector<HTMLInputElement>("#practice-topic")!.value).toBe(NATIONAL_HEALTHCARE_TOPIC);
    expect(button(container, "Aff (For)").getAttribute("aria-pressed")).toBe("true");
    expect(button(container, "With evidence").getAttribute("aria-pressed")).toBe("true");
    await click(button(container, "Without evidence"));
    await click(button(container, "Next"));
    await click(button(container, MEDIUM_BOT.name));
    await click(button(container, "Prep my case"));
    await flush(async () => {});

    expect(client.findPrepEvidence).not.toHaveBeenCalled();
    expect(client.prepareCase).toHaveBeenCalledWith(
      expect.objectContaining({ topic: NATIONAL_HEALTHCARE_TOPIC, stance: "for", cards: [], evidence: "without" }),
      expect.anything(),
    );

    await click(button(container, "Choose arguments"));
    expect(container.textContent).toContain("Aff plan:");
    // Untick one of the opponent's default disads.
    const politics = [...container.querySelectorAll("label")].find((l) => l.textContent?.includes("Politics DA"))!;
    await click(politics.querySelector("input")!);

    await click(button(container, "Start round"));
    await flush(async () => {});
    const plan = onStart.mock.calls[0][0].plan;
    expect(plan.evidence).toBe("without");
    expect(plan.affPlan).toContain("single-payer");
    expect(plan.cards).toEqual([]);
    expect(plan.userArguments.map((a: { title: string }) => a.title)).toEqual([
      "Uninsured Deaths advantage",
      "Cost Control advantage",
      "Economy / Medical Debt advantage",
    ]);
    expect(plan.botArguments.map((a: { title: string }) => a.title)).toEqual([
      "Spending / Debt DA",
      "Pharma Innovation DA",
      "Rural Hospitals DA",
    ]);
  });

  it("offers a retry when prep fails", async () => {
    client.prepareCase.mockRejectedValueOnce(new Error("Failed to prepare the case"));
    localStorage.setItem(
      "practiceSetupWizard",
      JSON.stringify({ level: "Medium", topic: "A topic", stance: "for", botName: MEDIUM_BOT.name }),
    );
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />);
    const { container } = mounted;
    // The draft restored every choice, so Next is live on each step.
    await click(button(container, "Next"));
    await click(button(container, "Next"));
    await click(button(container, "Prep my case"));
    await flush(async () => {});
    expect(container.textContent).toContain("Failed to prepare the case");

    await click(button(container, "Try prep again"));
    await flush(async () => {});
    expect(container.textContent).toContain("Clash is over speech versus harm.");
  });

  describe("later steps", () => {
    const DRAFT = "practiceSetupWizard";
    const restoreDraft = () =>
      localStorage.setItem(
        DRAFT,
        JSON.stringify({ level: "Medium", topic: "A topic", stance: "for", botName: MEDIUM_BOT.name, evidence: "without" }),
      );

    async function reachArguments(seedDraft = true) {
      if (seedDraft) restoreDraft();
      mounted = await mount(<PracticeSetupWizard onStart={onStart} />);
      const { container } = mounted;
      await click(button(container, "Next"));
      await click(button(container, "Next"));
      await click(button(container, "Prep my case"));
      await flush(async () => {});
      await click(button(container, "Choose arguments"));
      return container;
    }
    const onStart = vi.fn();

    it("keeps the arguments step open and says why when the round can't be created", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      client.createDebate.mockRejectedValueOnce(new Error("Failed to create debate: Please sign in to save rounds"));
      const container = await reachArguments();
      await click(button(container, "Start round"));
      await flush(async () => {});
      expect(container.textContent).toContain("Please sign in to save rounds");
      expect(container.textContent).not.toContain("Failed to create debate:");
      expect(onStart).not.toHaveBeenCalled();
      expect(localStorage.getItem(DRAFT)).not.toBeNull();

      client.createDebate.mockRejectedValueOnce(new Error("500"));
      await click(button(container, "Start round"));
      await flush(async () => {});
      expect(container.textContent).toContain("Failed to start the round. Please try again.");
      expect(button(container, "Start round").disabled).toBe(false);
    });

    it("clears the saved draft once the round starts", async () => {
      const container = await reachArguments();
      await click(button(container, "Start round"));
      await flush(async () => {});
      expect(onStart).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(DRAFT)).toBeNull();
    });

    it("goes back from the arguments without re-running prep, and adds a custom argument with Enter", async () => {
      const container = await reachArguments();
      const input = container.querySelector<HTMLInputElement>("#practice-custom-argument")!;
      await type(input, "  My own point  ");
      await flush(() => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      });
      expect(container.textContent).toContain("My own point");
      expect(input.value).toBe("");

      await flush(() => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      });
      expect(container.textContent?.match(/My own point/g)).toHaveLength(1);

      await click(button(container, "Back"));
      expect(container.textContent).toContain("Clash is over speech versus harm.");
      expect(client.prepareCase).toHaveBeenCalledTimes(1);
    });

    it("shows a generic message when prep fails with a non-Error", async () => {
      client.prepareCase.mockRejectedValueOnce("boom");
      restoreDraft();
      mounted = await mount(<PracticeSetupWizard onStart={() => {}} />);
      const { container } = mounted;
      await click(button(container, "Next"));
      await click(button(container, "Next"));
      await click(button(container, "Prep my case"));
      await flush(async () => {});
      expect(container.textContent).toContain("Prep failed.");
    });

    it("edits a phase clock on the arguments step, and blocks Start when it is out of range", async () => {
      const container = await reachArguments();
      const clock = container.querySelector<HTMLInputElement>('input[type="number"]')!;
      await type(clock, "9999");
      expect(clock.value).toBe("9999");
      await click(button(container, "Start round"));
      await flush(async () => {});
      expect(client.createDebate).not.toHaveBeenCalled();

      await type(clock, "90");
      await click(button(container, "Start round"));
      await flush(async () => {});
      expect(client.createDebate.mock.calls[0][0].phaseTimings[0].time).toBe(90);
    });

    it("starts a fresh wizard when the saved draft can't be read or has unusable fields", async () => {
      localStorage.setItem(DRAFT, JSON.stringify({ level: "Nonsense", topic: "   ", stance: "sideways", evidence: "maybe", botName: "Nobody" }));
      mounted = await mount(<PracticeSetupWizard onStart={() => {}} />);
      expect(button(mounted.container, "Next").disabled).toBe(true);
      await mounted.unmount();

      localStorage.setItem(DRAFT, "{corrupt");
      mounted = await mount(<PracticeSetupWizard onStart={() => {}} />);
      expect(button(mounted.container, "Next").disabled).toBe(true);
    });

    it("still works when browser storage is blocked", async () => {
      restoreDraft();
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("quota");
      });
      vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      const container = await reachArguments(false);
      await click(button(container, "Start round"));
      await flush(async () => {});
      expect(onStart).toHaveBeenCalledTimes(1);
    });
  });
});
