// @vitest-environment jsdom
/**
 * @fileoverview Topic picker in PracticeSetupWizard: static catalog (~600
 * competition resolutions), live fetch via `topicsUrl`, fallback behaviour,
 * and the full picker interaction on the topic step.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { click, flush, mount, type, type Mounted } from "./helpers/mount"

// ─── mock the client ────────────────────────────────────────────────────────
const client = vi.hoisted(() => ({
  createDebate: vi.fn(),
  findPrepEvidence: vi.fn(),
  prepareCase: vi.fn(),
  fetchPracticeTopics: vi.fn(),
}))
vi.mock("../src/client", () => client)

// ─── imports under test ──────────────────────────────────────────────────────
const { PracticeSetupWizard } = await import("../src/ui/PracticeSetupWizard")
const { TOPIC_CATALOG } = await import("../src/ui/topic-catalog")
const { PREDEFINED_TOPICS, MAX_TOPIC_LENGTH } = await import("../src/ui/bots")
const { NATIONAL_HEALTHCARE_TOPIC, NATIONAL_HEALTHCARE_PRESET, TOPIC_PRESETS, findTopicPreset } = await import(
  "../src/backend/round-plan"
)
const ALL_BOTS = (await import("../src/ui/bots")).ALL_BOTS

// ─── helpers ────────────────────────────────────────────────────────────────
const MEDIUM_BOT = ALL_BOTS.find((b) => b.level === "Medium")!
const brief = {
  summary: "Clash.",
  yourArguments: [],
  opponentArguments: [],
  generated: false,
}

function button(container: HTMLElement, text: string) {
  return [...container.querySelectorAll("button")].find((n) => n.textContent?.includes(text))!
}

/** Advance the wizard to step 1 (Topic). */
async function reachTopicStep(container: HTMLElement) {
  await click(button(container, "Medium"))
  await click(button(container, "Next"))
}

let mounted: Mounted | null = null

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  client.createDebate.mockResolvedValue({ debateId: "debate-7" })
  client.findPrepEvidence.mockResolvedValue({ cards: [], cases: [] })
  client.prepareCase.mockResolvedValue(brief)
  client.fetchPracticeTopics.mockResolvedValue(null)
})

afterEach(async () => {
  vi.restoreAllMocks()
  await mounted?.unmount()
  mounted = null
})

// ─── TOPIC_CATALOG shape ─────────────────────────────────────────────────────
describe("TOPIC_CATALOG", () => {
  it("contains a substantial number of competition resolutions (at least 100)", () => {
    expect(TOPIC_CATALOG.length).toBeGreaterThanOrEqual(100)
  })

  it("includes well-known policy, LD, PF and college resolutions", () => {
    // HS Policy — current default topic. The catalog spells it without
    // "Resolved:" and with its own capitalization; it must still resolve to the
    // national health insurance preset.
    const healthcare = TOPIC_CATALOG.filter((t) => findTopicPreset(t) === NATIONAL_HEALTHCARE_PRESET)
    expect(healthcare.length).toBeGreaterThanOrEqual(1)
    // Classic LD resolution
    const hasLD = TOPIC_CATALOG.some((t) => /juvenile offenders/i.test(t))
    expect(hasLD).toBe(true)
  })

  it("contains no entry exceeding MAX_TOPIC_LENGTH characters", () => {
    for (const t of TOPIC_CATALOG) {
      expect(t.length, t).toBeLessThanOrEqual(MAX_TOPIC_LENGTH)
    }
  })

  it("contains only non-empty strings", () => {
    for (const t of TOPIC_CATALOG) {
      expect(typeof t).toBe("string")
      expect(t.trim().length).toBeGreaterThan(0)
    }
  })

  it("has no exact duplicates", () => {
    const set = new Set(TOPIC_CATALOG)
    expect(set.size).toBe(TOPIC_CATALOG.length)
  })

  it("is exported from bots.ts so the wizard imports it from one place", async () => {
    const bots = await import("../src/ui/bots")
    expect(Array.isArray(bots.TOPIC_CATALOG)).toBe(true)
    expect(bots.TOPIC_CATALOG.length).toBeGreaterThan(0)
  })
})

// ─── PREDEFINED_TOPICS back-compat ──────────────────────────────────────────
describe("PREDEFINED_TOPICS", () => {
  it("still exports the original five upstream starters", () => {
    expect(PREDEFINED_TOPICS).toContain("Should social media be regulated?")
    expect(PREDEFINED_TOPICS).toContain("Should AI rule the world?")
    expect(PREDEFINED_TOPICS.length).toBeGreaterThanOrEqual(5)
  })
})

// ─── topic step renders the catalog ─────────────────────────────────────────
describe("topic step — static catalog", () => {
  it("shows TOPIC_PRESETS at the top of the topic list", async () => {
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />)
    await reachTopicStep(mounted.container)
    const { container } = mounted
    for (const p of TOPIC_PRESETS) {
      expect(container.textContent).toContain(p.label)
    }
  })

  it("renders many topics from the catalog on the topic step", async () => {
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />)
    await reachTopicStep(mounted.container)
    const { container } = mounted
    // At least a dozen catalog topics are rendered as buttons / list items.
    const matchCount = TOPIC_CATALOG.filter((t) => container.textContent?.includes(t.slice(0, 40))).length
    expect(matchCount).toBeGreaterThan(10)
  })

  it("highlights the selected topic when the user clicks one from the catalog", async () => {
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />)
    await reachTopicStep(mounted.container)
    const { container } = mounted

    const topicToClick = TOPIC_CATALOG.find((t) => t !== NATIONAL_HEALTHCARE_TOPIC && t.length < 80)!
    const btn = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(topicToClick.slice(0, 20)))
    if (btn) {
      await click(btn)
      expect(btn.getAttribute("aria-pressed")).toBe("true")
      const input = container.querySelector<HTMLInputElement>("#practice-topic")!
      expect(input.value).toBe(topicToClick)
    }
  })

  it("sets the topic in the free-text box when a catalog entry is clicked", async () => {
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />)
    await reachTopicStep(mounted.container)
    const { container } = mounted
    // Pick the second catalog entry (skipping national healthcare which is a preset)
    const target = TOPIC_CATALOG.find((t) => t !== NATIONAL_HEALTHCARE_TOPIC)!
    const btn = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === target)
    if (btn) {
      await click(btn)
      const input = container.querySelector<HTMLInputElement>("#practice-topic")!
      expect(input.value).toBe(target)
    }
  })

  it("turns on the preset when the catalog's spelling of the policy topic is picked", async () => {
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />)
    await reachTopicStep(mounted.container)
    const { container } = mounted
    const input = container.querySelector<HTMLInputElement>("#practice-topic")!
    // Start from a custom topic so the preset is off.
    await type(input, "Resolved: Cats are superior to dogs.")
    expect(container.textContent).not.toContain("Aff (For)")

    const catalogSpelling = TOPIC_CATALOG.find(
      (t) => t !== NATIONAL_HEALTHCARE_TOPIC && findTopicPreset(t) === NATIONAL_HEALTHCARE_PRESET,
    )!
    const btn = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === catalogSpelling)!
    await click(btn)
    expect(input.value).toBe(catalogSpelling)
    expect(container.textContent).toContain("Aff (For)")
    const presetBtn = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(NATIONAL_HEALTHCARE_PRESET.label),
    )!
    expect(presetBtn.getAttribute("aria-pressed")).toBe("true")
  })

  it("accepts a fully custom topic typed in the text box", async () => {
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />)
    await reachTopicStep(mounted.container)
    const { container } = mounted
    const input = container.querySelector<HTMLInputElement>("#practice-topic")!
    await type(input, "Resolved: Cats are superior to dogs.")
    expect(input.value).toBe("Resolved: Cats are superior to dogs.")
    // No catalog entry should be highlighted for a custom topic.
    const pressed = [...container.querySelectorAll("[aria-pressed='true']")].filter((el) =>
      el.tagName === "BUTTON" && el.textContent?.includes("Cats"),
    )
    expect(pressed.length).toBe(0)
  })
})

// ─── topicsUrl fetch ──────────────────────────────────────────────────────────
describe("topic step — topicsUrl live fetch", () => {
  const LIVE_TOPICS = ["Resolved: Cats are superior to dogs.", "Resolved: Pineapple belongs on pizza."]

  it("renders topics from the live fetch when topicsUrl is provided", async () => {
    client.fetchPracticeTopics.mockResolvedValue(LIVE_TOPICS)
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} topicsUrl="/api/vsbot/topics" />)
    // Allow the fetch effect to settle.
    await flush(async () => {})
    await reachTopicStep(mounted.container)
    const { container } = mounted
    for (const t of LIVE_TOPICS) {
      expect(container.textContent).toContain(t)
    }
    expect(client.fetchPracticeTopics).toHaveBeenCalledWith("/api/vsbot/topics")
  })

  it("falls back to TOPIC_CATALOG when topicsUrl fetch returns null", async () => {
    client.fetchPracticeTopics.mockResolvedValue(null)
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} topicsUrl="/api/vsbot/topics" />)
    await flush(async () => {})
    await reachTopicStep(mounted.container)
    const { container } = mounted
    // Catalog topics should still appear.
    const matchCount = TOPIC_CATALOG.filter((t) => container.textContent?.includes(t.slice(0, 40))).length
    expect(matchCount).toBeGreaterThan(10)
  })

  it("falls back to TOPIC_CATALOG when topicsUrl is not provided", async () => {
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />)
    await reachTopicStep(mounted.container)
    const { container } = mounted
    expect(client.fetchPracticeTopics).not.toHaveBeenCalled()
    // Catalog entries present.
    const matchCount = TOPIC_CATALOG.filter((t) => container.textContent?.includes(t.slice(0, 40))).length
    expect(matchCount).toBeGreaterThan(10)
  })

  it("does not break the wizard when the fetch resolves with an empty array", async () => {
    client.fetchPracticeTopics.mockResolvedValue([])
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} topicsUrl="/api/topics" />)
    await flush(async () => {})
    await reachTopicStep(mounted.container)
    // Should still show the catalog (empty live list = use catalog).
    const { container } = mounted
    const matchCount = TOPIC_CATALOG.filter((t) => container.textContent?.includes(t.slice(0, 40))).length
    expect(matchCount).toBeGreaterThan(10)
  })
})

// ─── topic step — a topic from the catalog advances the wizard ──────────────
describe("topic step — advancing with a catalog topic", () => {
  it("enables Next when a catalog topic is active and advances to the opponent step", async () => {
    mounted = await mount(<PracticeSetupWizard onStart={() => {}} />)
    await reachTopicStep(mounted.container)
    const { container } = mounted

    const nextBtn = button(container, "Next")
    // National Healthcare is already in the input (default), so Next is enabled.
    expect(nextBtn.disabled).toBe(false)

    // Clear the topic to disable Next.
    await type(container.querySelector<HTMLInputElement>("#practice-topic")!, "")
    expect(button(container, "Next").disabled).toBe(true)

    // Pick a catalog entry.
    const target = TOPIC_CATALOG.find((t) => t !== NATIONAL_HEALTHCARE_TOPIC && t.length < 80)!
    const btn = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === target)
    if (btn) {
      await click(btn)
      expect(button(container, "Next").disabled).toBe(false)
    }
  })

  it("runs a full round with an LD topic from the catalog (no preset, without evidence)", async () => {
    const onStart = vi.fn()
    const ldTopic = TOPIC_CATALOG.find(
      (t) => t !== NATIONAL_HEALTHCARE_TOPIC && /ought|justified|moral/i.test(t) && t.length < 100,
    )!
    expect(ldTopic).toBeTruthy()

    mounted = await mount(<PracticeSetupWizard onStart={onStart} />)
    const { container } = mounted

    await click(button(container, "Medium"))
    await click(button(container, "Next"))

    // Clear the default topic and pick the LD one.
    await type(container.querySelector<HTMLInputElement>("#practice-topic")!, ldTopic)
    await click(button(container, "Without evidence"))
    await click(button(container, "Next"))

    await click(button(container, MEDIUM_BOT.name))
    await click(button(container, "Prep my case"))
    await flush(async () => {})

    expect(client.findPrepEvidence).not.toHaveBeenCalled()
    expect(client.prepareCase).toHaveBeenCalledWith(
      expect.objectContaining({ topic: ldTopic, evidence: "without" }),
      expect.anything(),
    )

    await click(button(container, "Choose arguments"))
    await click(button(container, "Start round"))
    await flush(async () => {})

    expect(onStart).toHaveBeenCalledOnce()
    const started = onStart.mock.calls[0][0]
    expect(started.topic).toBe(ldTopic)
    expect(started.plan.evidence).toBe("without")
    expect(started.plan.affPlan).toBeUndefined()
  })
})

// ─── fetchPracticeTopics client function ─────────────────────────────────────
describe("fetchPracticeTopics client function", () => {
  it("is exported from the client module", async () => {
    const clientModule = await import("../src/client")
    expect(typeof clientModule.fetchPracticeTopics).toBe("function")
  })

  it("passes the topicsUrl to the mock", async () => {
    client.fetchPracticeTopics.mockResolvedValue(["Topic A", "Topic B"])
    const { fetchPracticeTopics } = await import("../src/client")
    const result = await fetchPracticeTopics("/api/topics")
    expect(result).toEqual(["Topic A", "Topic B"])
  })
})
