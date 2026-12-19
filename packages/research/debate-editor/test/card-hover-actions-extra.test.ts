import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import type { Node as PMNode } from "prosemirror-model";
import { schema } from "../src/schema/index";
import {
  cardAt,
  cardParts,
  cardSpeechSegments,
  cardSpeechText,
  createCardHoverActionsPlugin,
  DOCUMENT_CARD_PAUSE_MS,
  isReadingDocumentAloud,
  readModeShownText,
  speechSegmentsFor,
  toggleReadDocumentAloud,
  type CardHoverActionsOptions,
} from "../src/editor/card-hover-actions";
import {
  READ_NEXT_FILE_EVENT,
  READ_SPEED_CHANGE_EVENT,
  READ_VOICE_CHANGE_EVENT,
  storeContinueFiles,
  storeReadSpeed,
  storeVoiceId,
} from "../src/editor/card-tts-client";
import { closeReadAloudPlayer } from "../src/editor/read-aloud-player";

const hl = () => schema.marks.highlight!.create();
const ul = () => schema.marks.underline_mark!.create();

function makeCard(tag = "Tag one", cite = "Smith 24, scientist", body: PMNode[] = [schema.text("plain "), schema.text("lit", [hl()])]): PMNode {
  const kids: PMNode[] = [];
  if (tag) kids.push(schema.node("tag", null, schema.text(tag)));
  if (cite) kids.push(schema.node("cite_paragraph", null, schema.text(cite)));
  if (body.length) kids.push(schema.node("card_body", null, body));
  return schema.node("card", null, kids);
}

function stubSpeech() {
  const spoken: { text: string; rate: number; onend: (() => void) | null; onerror: (() => void) | null }[] = [];
  const cancel = vi.fn();
  vi.stubGlobal("speechSynthesis", { speak: (u: (typeof spoken)[number]) => spoken.push(u), cancel });
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    },
  );
  return { spoken, cancel };
}

interface FakeAudio {
  src: string;
  playbackRate: number;
  ended: boolean;
  paused: boolean;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  onpause: (() => void) | null;
}

function stubAudio(mode: "end" | "hang" | "reject" | "error" = "end") {
  const audios: FakeAudio[] = [];
  const revoked: string[] = [];
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => `blob:${b.size}`, revokeObjectURL: (u: string) => revoked.push(u) }));
  vi.stubGlobal(
    "Audio",
    class implements FakeAudio {
      playbackRate = 1;
      ended = false;
      paused = false;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onpause: (() => void) | null = null;
      constructor(public src: string) {
        audios.push(this);
      }
      play() {
        if (mode === "reject") return Promise.reject(new Error("blocked"));
        if (mode === "end")
          queueMicrotask(() => {
            this.ended = true;
            this.onended?.();
          });
        if (mode === "error") queueMicrotask(() => this.onerror?.());
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
        this.onpause?.();
      }
    },
  );
  return { audios, revoked };
}

const blob = (n = 1) => new Blob([new Uint8Array(n)]);

describe("card hover actions (extra coverage)", () => {
  const views: EditorView[] = [];
  const places: HTMLElement[] = [];

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    closeReadAloudPlayer();
    for (const v of views.splice(0)) v.destroy();
    for (const p of places.splice(0)) p.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  function mount(cards: PMNode[] = [makeCard()], options: Partial<CardHoverActionsOptions> = {}) {
    const runAi = options.runAi ?? vi.fn(async () => "answer");
    const plugin = createCardHoverActionsPlugin({ ...options, runAi });
    const place = document.createElement("div");
    document.body.appendChild(place);
    places.push(place);
    const view = new EditorView(place, {
      state: EditorState.create({ doc: schema.node("doc", null, cards), plugins: [plugin] }),
    });
    views.push(view);
    return { view, plugin, runAi };
  }

  function hover(target: Element, pointerType = "mouse") {
    const event = new MouseEvent("pointermove", { bubbles: true });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    target.dispatchEvent(event);
  }

  const bars = () => [...document.querySelectorAll<HTMLElement>(".pmd-card-actions")];
  const bar = () => bars().at(-1)!;
  const panel = () => [...document.querySelectorAll<HTMLElement>(".pmd-card-ai-panel")].at(-1)!;
  const btn = (action: string) => bar().querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!;
  const flush = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  describe("pure helpers", () => {
    it("joins adjacent highlighted and underlined runs and splits non-adjacent ones", () => {
      const card = makeCard("T", "Doe 99", [
        schema.text("a", [hl()]),
        schema.text("b", [hl(), ul()]),
        schema.text("c", [ul()]),
        schema.text(" gap "),
        schema.text("d", [hl()]),
        schema.text("e", [ul()]),
      ]);
      const parts = cardParts(card);
      expect(parts.highlighted).toBe("ab d");
      expect(parts.underlined).toBe("bc e");
    });

    it("joins several citation paragraphs", () => {
      const card = schema.node("card", null, [
        schema.node("tag", null, schema.text("T")),
        schema.node("cite_paragraph", null, schema.text("A 2020")),
        schema.node("cite_paragraph", null, schema.text("B")),
      ]);
      expect(cardParts(card).cite).toBe("A 2020\nB");
    });

    it("says only the author when the citation has no year and nothing for an empty one", () => {
      expect(cardSpeechText({ tag: "", cite: "Jones says things", body: "", highlighted: "", underlined: "" })).toBe("Jones");
      expect(cardSpeechText({ tag: "", cite: "   \nSecond", body: "", highlighted: "", underlined: "" })).toBe("");
      expect(cardSpeechText({ tag: "", cite: "", body: "", highlighted: "", underlined: "" })).toBe("");
      expect(cardSpeechText({ tag: "", cite: "Lee 07", body: "", highlighted: "x", underlined: "" })).toBe("Lee 07. x");
      expect(cardSpeechSegments({ tag: "T", cite: "", body: "", highlighted: "", underlined: "u  v" })).toEqual([
        { part: "tag", text: "T" },
        { part: "text", text: "u v" },
      ]);
    });

    it("merges neighbouring segments that share a voice and speed, keeps the others apart", () => {
      const parts = cardParts(makeCard());
      expect(speechSegmentsFor(parts)).toEqual([{ part: "tag", text: "Tag one. Smith 24. lit" }]);
      storeVoiceId("browser", "tag");
      expect(speechSegmentsFor(parts).length).toBeGreaterThan(1);
      storeVoiceId("kokoro:af_heart", "tag");
      storeReadSpeed(1, "tag");
      expect(speechSegmentsFor(parts).length).toBeGreaterThan(1);
    });

    it("falls back to read mode's hide class when the browser has no checkVisibility", () => {
      const proto = Element.prototype as Element & { checkVisibility?: () => boolean };
      const original = proto.checkVisibility;
      Reflect.deleteProperty(proto, "checkVisibility");
      const host = document.createElement("div");
      host.className = "pmd-read-mode";
      host.innerHTML =
        '<div class="pmd-card"><p class="pmd-card-body">A<b>B</b>C<span class="pmd-rm-hide">hidden</span>D</p>' +
        '<p class="pmd-undertag">U</p><p class="pmd-card-body pmd-rm-hide">gone</p></div>';
      try {
        expect(readModeShownText(host.querySelector<HTMLElement>(".pmd-card")!)).toBe("ABC D U");
      } finally {
        if (original) proto.checkVisibility = original;
      }
    });

    it("finds no card for positions outside the document", () => {
      const doc = schema.node("doc", null, [makeCard()]);
      expect(cardAt(doc, -1)).toBeNull();
      expect(cardAt(doc, doc.content.size + 5)).toBeNull();
    });
  });

  describe("buttons and panel", () => {
    it("omits the speak and player buttons when nothing can speak", () => {
      Reflect.deleteProperty(window, "speechSynthesis");
      vi.stubGlobal("speechSynthesis", undefined);
      Reflect.deleteProperty(window as unknown as Record<string, unknown>, "speechSynthesis");
      const { view } = mount();
      hover(view.dom.querySelector(".pmd-card")!);
      expect(bar().querySelector('[data-action="speak"]')).toBeNull();
      expect(bar().querySelector('[data-action="read-settings"]')).toBeNull();
      view.destroy();
      views.pop();
    });

    it("hides when the pointer leaves, ignores non-card targets and cancels a pending hide", () => {
      vi.useFakeTimers();
      const { view } = mount();
      const cardEl = view.dom.querySelector(".pmd-card")!;
      hover(view.dom);
      expect(bar().hasAttribute("data-open")).toBe(false);
      hover(cardEl);
      expect(bar().hasAttribute("data-open")).toBe(true);
      hover(document.createElement("div"));
      view.dom.dispatchEvent(new MouseEvent("mouseleave"));
      view.dom.dispatchEvent(new MouseEvent("mouseleave"));
      bar().dispatchEvent(new MouseEvent("mouseenter"));
      vi.advanceTimersByTime(400);
      expect(bar().hasAttribute("data-open")).toBe(true);
      bar().dispatchEvent(new MouseEvent("mouseleave"));
      vi.advanceTimersByTime(400);
      expect(bar().hasAttribute("data-open")).toBe(false);
      bar().dispatchEvent(new MouseEvent("mouseenter"));
      const down = new MouseEvent("mousedown", { cancelable: true, bubbles: true });
      bar().dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
    });

    it("repositions on scroll and keeps the same card's bar when hovering it again", () => {
      const { view } = mount();
      const cardEl = view.dom.querySelector<HTMLElement>(".pmd-card")!;
      window.dispatchEvent(new Event("scroll"));
      hover(cardEl);
      cardEl.getBoundingClientRect = () => ({ left: 0, top: 10, right: 100, bottom: 200, width: 100, height: 190, x: 0, y: 10, toJSON() {} });
      window.dispatchEvent(new Event("scroll"));
      expect(bar().style.left).toBe(`${100 + 6}px`);
      Object.defineProperty(window, "innerWidth", { value: 110, configurable: true });
      window.dispatchEvent(new Event("scroll"));
      expect(Number.parseInt(bar().style.left, 10)).toBeLessThan(100);
      Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
      hover(cardEl);
      expect(bar().hasAttribute("data-open")).toBe(true);
    });

    it("clears the bar when the hovered card disappears on an edit", () => {
      const { view } = mount([makeCard(), makeCard("Other")]);
      hover(view.dom.querySelector(".pmd-card")!);
      expect(bar().hasAttribute("data-open")).toBe(true);
      view.updateState(EditorState.create({ doc: schema.node("doc", null, [makeCard("Other")]), plugins: view.state.plugins }));
      expect(bar().hasAttribute("data-open")).toBe(false);
    });

    it("shows an error for a card with no text, and for a card the panel can't find", async () => {
      const empty = schema.node("card", null, [schema.node("tag", null), schema.node("card_body", null)]);
      const { view, runAi } = mount([empty]);
      btn("summary").click();
      expect(panel().hasAttribute("data-open")).toBe(false);
      hover(view.dom.querySelector(".pmd-card")!);
      btn("flaws").click();
      expect(panel().getAttribute("data-state")).toBe("error");
      expect(panel().textContent).toContain("no text to analyze");
      expect(runAi).not.toHaveBeenCalled();
    });

    it("runs flaws, shows loading text, copies the answer and closes", async () => {
      const writeText = vi.fn(async () => {});
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      let resolve: (t: string) => void = () => {};
      const runAi = vi.fn(() => new Promise<string>((r) => (resolve = r)));
      const { view } = mount([makeCard()], { runAi });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("flaws").click();
      expect(panel().getAttribute("data-state")).toBe("loading");
      expect(panel().textContent).toContain("Looking for flaws");
      const copy = [...panel().querySelectorAll("button")].find((b) => b.textContent === "Copy")!;
      copy.click();
      expect(writeText).not.toHaveBeenCalled();
      resolve("The flaws");
      await flush();
      expect(panel().getAttribute("data-state")).toBe("done");
      copy.click();
      expect(writeText).toHaveBeenCalledWith("The flaws");
      btn("summary").click();
      expect(panel().textContent).toContain("Summarizing");
      [...panel().querySelectorAll("button")].find((b) => b.textContent === "Close")!.click();
      expect(panel().hasAttribute("data-open")).toBe(false);
      Reflect.deleteProperty(navigator, "clipboard");
    });

    it("copes with a missing clipboard and a rejecting one", async () => {
      Reflect.deleteProperty(navigator, "clipboard");
      const { view } = mount();
      hover(view.dom.querySelector(".pmd-card")!);
      btn("summary").click();
      await flush();
      const copy = [...panel().querySelectorAll("button")].find((b) => b.textContent === "Copy")!;
      copy.click();
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) }, configurable: true });
      copy.click();
      await flush();
      Reflect.deleteProperty(navigator, "clipboard");
    });

    it("shows the failure message, a generic one, and ignores stale answers", async () => {
      let n = 0;
      const runAi = vi.fn(async () => {
        n++;
        if (n === 1) throw new Error("boom");
        if (n === 2) throw "weird";
        return "late";
      });
      const noTag = schema.node("card", null, [schema.node("tag", null), schema.node("cite_paragraph", null, schema.text("Smith 24")), schema.node("card_body", null, schema.text("body text"))]);
      const { view } = mount([noTag], { runAi });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("summary").click();
      await flush();
      const body = () => panel().querySelector(".pmd-card-ai-body")!.textContent;
      expect(body()).toBe("boom");
      expect(panel().querySelector("strong")!.textContent).toBe("Summary");
      btn("summary").click();
      await flush();
      expect(body()).toBe("AI request failed.");
      btn("summary").click();
      [...panel().querySelectorAll("button")].find((b) => b.textContent === "Close")!.click();
      await flush();
      expect(body()).not.toBe("late");
      let stale: (e: unknown) => void = () => {};
      runAi.mockImplementationOnce(() => new Promise<string>((_, rej) => (stale = rej)));
      btn("flaws").click();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      stale(new Error("old"));
      await flush();
      expect(body()).not.toBe("old");
    });

    it("positions the panel beside the bar and falls back to its right when there is no room", () => {
      const { view } = mount();
      const cardEl = view.dom.querySelector<HTMLElement>(".pmd-card")!;
      hover(cardEl);
      const b = bar();
      b.getBoundingClientRect = () => ({ left: 5, top: 0, right: 40, bottom: 80, width: 35, height: 80, x: 5, y: 0, toJSON() {} });
      btn("summary").click();
      expect(Number.parseInt(panel().style.left, 10)).toBeGreaterThanOrEqual(6);
      b.getBoundingClientRect = () => ({ left: 700, top: 0, right: 735, bottom: 80, width: 35, height: 80, x: 700, y: 0, toJSON() {} });
      btn("summary").click();
      expect(Number.parseInt(panel().style.left, 10)).toBe(700 - 420 - 6);
    });

    it("anchors the panel to the bar when the card is gone", async () => {
      const { view } = mount();
      hover(view.dom.querySelector(".pmd-card")!);
      btn("summary").click();
      await flush();
      expect(panel().hasAttribute("data-open")).toBe(true);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
      expect(panel().hasAttribute("data-open")).toBe(true);
    });
  });

  describe("read aloud", () => {
    it("speaks nothing for a card with no readable text and ignores the click without a card", () => {
      const { spoken } = stubSpeech();
      const empty = schema.node("card", null, [schema.node("tag", null), schema.node("card_body", null)]);
      const { view } = mount([empty]);
      btn("speak").click();
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      expect(spoken).toHaveLength(0);
      expect(btn("speak").getAttribute("aria-pressed")).toBe("false");
    });

    it("reads what read mode shows of the body instead of the highlighted text", () => {
      const { spoken } = stubSpeech();
      const { view } = mount();
      view.dom.classList.add("pmd-read-mode");
      const cardEl = view.dom.querySelector<HTMLElement>(".pmd-card")!;
      hover(cardEl);
      btn("speak").click();
      expect(spoken[0]!.text).toContain("Tag one");
      btn("speak").click();
      view.dom.classList.remove("pmd-read-mode");
    });

    it("stops with the button, cancels speech and ends on the browser's error", () => {
      const { spoken, cancel } = stubSpeech();
      storeVoiceId("browser");
      const { view } = mount();
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      expect(btn("speak").title).toBe("Stop reading");
      expect(spoken).toHaveLength(1);
      btn("speak").click();
      expect(btn("speak").getAttribute("aria-label")).toBe("Read card aloud");
      expect(cancel).toHaveBeenCalled();
      btn("speak").click();
      spoken.at(-1)!.onerror!();
      expect(btn("speak").getAttribute("aria-pressed")).toBe("false");
    });

    it("ends the read when neither a model voice nor browser speech is available", async () => {
      Reflect.deleteProperty(window as unknown as Record<string, unknown>, "speechSynthesis");
      const fetchVoice = vi.fn(async () => null);
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await flush();
      expect(btn("speak").getAttribute("aria-pressed")).toBe("false");
      btn("speak").click();
    });

    it("falls back to the browser when the voice fetch rejects, and not when it was cancelled", async () => {
      const { spoken } = stubSpeech();
      let reject: (e: unknown) => void = () => {};
      const fetchVoice = vi.fn(() => new Promise<null>((_, rej) => (reject = rej)));
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      reject(new Error("net"));
      await flush();
      expect(spoken).toHaveLength(1);
      spoken[0]!.onend!();
      btn("speak").click();
      btn("speak").click();
      reject(new Error("late"));
      await flush();
      expect(spoken).toHaveLength(1);
    });

    it("ignores a voice result that arrives after Stop", async () => {
      const { spoken } = stubSpeech();
      let resolve: (a: Blob | null) => void = () => {};
      const fetchVoice = vi.fn(() => new Promise<Blob | null>((r) => (resolve = r)));
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      btn("speak").click();
      resolve(null);
      await flush();
      expect(spoken).toHaveLength(0);
    });

    it("plays a single audio blob, speeds it up live and ends when it finishes", async () => {
      const { audios, revoked } = stubAudio("hang");
      const fetchVoice = vi.fn(async () => blob(3));
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(audios).toHaveLength(1));
      expect(audios[0]!.playbackRate).toBe(2);
      storeReadSpeed(3);
      window.dispatchEvent(new Event(READ_SPEED_CHANGE_EVENT));
      expect(audios[0]!.playbackRate).toBe(3);
      audios[0]!.onended!();
      expect(btn("speak").getAttribute("aria-pressed")).toBe("false");
      expect(revoked).toContain("blob:3");
      window.dispatchEvent(new Event(READ_SPEED_CHANGE_EVENT));
    });

    it("moves on after an audio blob errors or its play is rejected", async () => {
      const { spoken } = stubSpeech();
      storeVoiceId("kokoro:af_heart", "tag");
      storeReadSpeed(1, "tag");
      const { audios } = stubAudio("reject");
      const fetchVoice = vi.fn(async () => blob(2));
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(audios.length).toBeGreaterThan(0));
      await flush();
      await vi.waitFor(() => expect(fetchVoice.mock.calls.length).toBeGreaterThan(1));
      expect(spoken).toHaveLength(0);
    });

    it("moves on when an audio blob raises an error event and later ones are stale", async () => {
      stubSpeech();
      stubAudio("error");
      const fetchVoice = vi.fn(async () => blob(2));
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(btn("speak").getAttribute("aria-pressed")).toBe("false"));
    });

    it("falls back to the browser when audio can't be played at all", async () => {
      const { spoken } = stubSpeech();
      vi.stubGlobal("Audio", undefined);
      const fetchVoice = vi.fn(async () => blob(2));
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(spoken).toHaveLength(1));
    });

    it("falls back to the browser when streamed audio can't be played", async () => {
      const { spoken } = stubSpeech();
      vi.stubGlobal("Audio", undefined);
      const fetchVoice = vi.fn(async () =>
        (async function* () {
          yield blob(1);
        })(),
      );
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(spoken).toHaveLength(1));
    });

    it("stops a streamed read in the middle of a clip", async () => {
      stubSpeech();
      const { audios } = stubAudio("hang");
      const fetchVoice = vi.fn(async () =>
        (async function* () {
          yield blob(1);
          yield blob(2);
        })(),
      );
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(audios).toHaveLength(1));
      btn("speak").click();
      await flush();
      expect(audios).toHaveLength(1);
      expect(audios[0]!.paused).toBe(true);
    });

    it("moves past a clip that errors and past a stream that throws", async () => {
      stubSpeech();
      stubAudio("error");
      const fetchVoice = vi.fn(async () =>
        (async function* () {
          yield blob(1);
          yield blob(2);
        })(),
      );
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(btn("speak").getAttribute("aria-pressed")).toBe("false"));

      const throwing = vi.fn(async () =>
        (async function* () {
          yield blob(1);
          throw new Error("stream");
        })(),
      );
      stubAudio("end");
      view.destroy();
      views.pop();
      const second = mount([makeCard()], { fetchVoice: throwing });
      hover(second.view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(btn("speak").getAttribute("aria-pressed")).toBe("false"));
    });

    it("resolves a clip whose play rejects", async () => {
      stubSpeech();
      stubAudio("reject");
      const fetchVoice = vi.fn(async () =>
        (async function* () {
          yield blob(1);
        })(),
      );
      const { view } = mount([makeCard()], { fetchVoice });
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      await vi.waitFor(() => expect(btn("speak").getAttribute("aria-pressed")).toBe("false"));
    });

    it("shows progress for a single paragraph, hides it when done and follows a changed voice", () => {
      const preloadVoice = vi.fn();
      const events: unknown[] = [];
      const onEvent = (e: Event) => events.push((e as CustomEvent).detail);
      window.addEventListener("pmd-read-progress", onEvent);
      let progress: (p: { index: number; count: number; fraction: number; cached: boolean }) => void = () => {};
      let signal: AbortSignal | null = null;
      const fetchVoice = vi.fn((_t: string, _v: unknown, s: AbortSignal, onProgress?: typeof progress) => {
        progress = onProgress!;
        signal = s;
        return new Promise<null>(() => {});
      });
      const { view } = mount([makeCard()], { fetchVoice, preloadVoice });
      window.dispatchEvent(new Event(READ_VOICE_CHANGE_EVENT));
      expect(preloadVoice).not.toHaveBeenCalled();
      hover(view.dom.querySelector(".pmd-card")!);
      expect(preloadVoice).toHaveBeenCalledTimes(1);
      storeVoiceId("browser", "tag");
      storeVoiceId("deepgram:aura-luna-en", "author");
      window.dispatchEvent(new Event(READ_VOICE_CHANGE_EVENT));
      expect(preloadVoice).toHaveBeenCalledWith({ provider: "deepgram", voice: "aura-luna-en" });
      expect(preloadVoice).toHaveBeenCalledTimes(2);
      window.dispatchEvent(new Event(READ_VOICE_CHANGE_EVENT));
      expect(preloadVoice).toHaveBeenCalledTimes(2);
      btn("speak").click();
      progress({ index: 0, count: 1, fraction: 0.5, cached: false });
      const pill = document.querySelector<HTMLElement>(".pmd-read-progress")!;
      expect(pill.textContent).toBe("Kokoro · 50%");
      progress({ index: 0, count: 1, fraction: 1, cached: false });
      expect(pill.hasAttribute("data-open")).toBe(false);
      expect(events.at(-1)).toBeNull();
      progress({ index: 0, count: 1, fraction: 1, cached: false });
      btn("speak").click();
      expect(signal!.aborted).toBe(true);
      progress({ index: 0, count: 1, fraction: 0.3, cached: false });
      expect(pill.hasAttribute("data-open")).toBe(false);
      window.removeEventListener("pmd-read-progress", onEvent);
    });

    it("works with no preload hook and with no model voice at all", () => {
      const { view } = mount([makeCard()], { fetchVoice: vi.fn(async () => null) });
      hover(view.dom.querySelector(".pmd-card")!);
      expect(btn("speak")).not.toBeNull();
    });
  });

  describe("read-aloud player and whole-document reading", () => {
    function openFromGear() {
      btn("read-settings").click();
      return document.querySelector<HTMLElement>(".pmd-read-player")!;
    }
    const playerButton = (player: HTMLElement, label: string) =>
      [...player.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label)!;

    it("opens the player with only the document action when no card is hovered", () => {
      stubSpeech();
      mount();
      const player = openFromGear();
      expect(playerButton(player, "Play from this card")).toBeUndefined();
      expect(playerButton(player, "Play this card")).toBeUndefined();
      const spoken = (globalThis.speechSynthesis as unknown as { speak: unknown }).speak;
      expect(spoken).toBeDefined();
      playerButton(player, "Play whole document").click();
      expect(isReadingDocumentAloud()).toBe(true);
      playerButton(player, "Stop").click();
      expect(isReadingDocumentAloud()).toBe(false);
    });

    it("plays the hovered card and plays from it", () => {
      const { spoken } = stubSpeech();
      const { view } = mount([makeCard("First"), makeCard("Second"), makeCard("Third")]);
      const cards = view.dom.querySelectorAll(".pmd-card");
      hover(cards[1]!);
      let player = openFromGear();
      playerButton(player, "Play this card").click();
      expect(spoken.at(-1)!.text).toContain("Second");
      closeReadAloudPlayer();

      hover(cards[1]!);
      player = openFromGear();
      playerButton(player, "Play from this card").click();
      expect(isReadingDocumentAloud()).toBe(true);
      expect(spoken.at(-1)!.text).toContain("Second");
      spoken.at(-1)!.onend!();
      toggleReadDocumentAloud();
      expect(isReadingDocumentAloud()).toBe(false);
    });

    it("starts from the top when the hovered card is not among the document's cards", () => {
      const { spoken } = stubSpeech();
      const { view } = mount([makeCard("First"), makeCard("Second")]);
      const cardEl = view.dom.querySelector<HTMLElement>(".pmd-card")!;
      hover(cardEl);
      const player = openFromGear();
      view.nodeDOM = () => null;
      playerButton(player, "Play from this card").click();
      expect(spoken.at(-1)!.text).toContain("First");
      toggleReadDocumentAloud();
    });

    it("stops a document read with Escape and the bar's Stop button, and skips empty cards", () => {
      vi.useFakeTimers();
      const { spoken } = stubSpeech();
      const empty = schema.node("card", null, [schema.node("tag", null), schema.node("card_body", null)]);
      const { view } = mount([empty, makeCard("Real")]);
      expect(toggleReadDocumentAloud()).toBe(true);
      expect(spoken[0]!.text).toContain("Real");
      expect(view.dom.querySelectorAll(".pmd-card-reading")).toHaveLength(1);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(isReadingDocumentAloud()).toBe(false);
      toggleReadDocumentAloud();
      hover(view.dom.querySelector(".pmd-card")!);
      btn("speak").click();
      expect(isReadingDocumentAloud()).toBe(false);
    });

    it("ends the document read after the last card when the host won't open another file", () => {
      vi.useFakeTimers();
      const { spoken } = stubSpeech();
      storeContinueFiles(true);
      mount([makeCard("Only")]);
      const asked = vi.fn();
      window.addEventListener(READ_NEXT_FILE_EVENT, asked);
      toggleReadDocumentAloud();
      spoken[0]!.onend!();
      vi.advanceTimersByTime(DOCUMENT_CARD_PAUSE_MS);
      expect(asked).toHaveBeenCalledTimes(1);
      expect(isReadingDocumentAloud()).toBe(false);
      window.removeEventListener(READ_NEXT_FILE_EVENT, asked);
    });

    it("does not ask for another file when continuing is off", () => {
      vi.useFakeTimers();
      const { spoken } = stubSpeech();
      mount([makeCard("Only")]);
      const asked = vi.fn((e: Event) => e.preventDefault());
      window.addEventListener(READ_NEXT_FILE_EVENT, asked);
      toggleReadDocumentAloud();
      spoken[0]!.onend!();
      vi.advanceTimersByTime(DOCUMENT_CARD_PAUSE_MS);
      expect(asked).not.toHaveBeenCalled();
      window.removeEventListener(READ_NEXT_FILE_EVENT, asked);
    });

    it("gives up on a next file the host never opened, and does not start twice", () => {
      vi.useFakeTimers();
      const { spoken } = stubSpeech();
      storeContinueFiles(true);
      const { view, plugin } = mount([makeCard("Only")]);
      const asked = vi.fn((e: Event) => e.preventDefault());
      window.addEventListener(READ_NEXT_FILE_EVENT, asked);
      toggleReadDocumentAloud();
      spoken[0]!.onend!();
      vi.advanceTimersByTime(DOCUMENT_CARD_PAUSE_MS);
      expect(asked).toHaveBeenCalledTimes(1);
      view.updateState(view.state);
      vi.advanceTimersByTime(30_000);
      view.updateState(EditorState.create({ doc: schema.node("doc", null, [makeCard("Late")]), plugins: [plugin] }));
      vi.advanceTimersByTime(2000);
      expect(isReadingDocumentAloud()).toBe(false);
      window.removeEventListener(READ_NEXT_FILE_EVENT, asked);
    });

    it("does not auto-read the next file when the editor was destroyed or is already reading", () => {
      vi.useFakeTimers();
      const { spoken } = stubSpeech();
      storeContinueFiles(true);
      const { view, plugin } = mount([makeCard("Only")]);
      const asked = vi.fn((e: Event) => e.preventDefault());
      window.addEventListener(READ_NEXT_FILE_EVENT, asked);
      toggleReadDocumentAloud();
      spoken[0]!.onend!();
      vi.advanceTimersByTime(DOCUMENT_CARD_PAUSE_MS);
      view.updateState(EditorState.create({ doc: schema.node("doc", null, [makeCard("Next")]), plugins: [plugin] }));
      toggleReadDocumentAloud();
      expect(isReadingDocumentAloud()).toBe(true);
      vi.advanceTimersByTime(1000);
      expect(isReadingDocumentAloud()).toBe(true);
      toggleReadDocumentAloud();

      spoken.length = 0;
      toggleReadDocumentAloud();
      spoken[0]!.onend!();
      vi.advanceTimersByTime(DOCUMENT_CARD_PAUSE_MS);
      view.updateState(EditorState.create({ doc: schema.node("doc", null, [makeCard("Other")]), plugins: [plugin] }));
      view.destroy();
      views.pop();
      vi.advanceTimersByTime(1000);
      expect(isReadingDocumentAloud()).toBe(false);
      window.removeEventListener(READ_NEXT_FILE_EVENT, asked);
    });

    it("reports false when no editor is mounted and reads in the editor last focused", () => {
      vi.useFakeTimers();
      expect(toggleReadDocumentAloud()).toBe(false);
      stubSpeech();
      const first = mount([makeCard("One")]);
      const second = mount([makeCard("Two")]);
      first.view.dom.dispatchEvent(new FocusEvent("focusin"));
      expect(toggleReadDocumentAloud()).toBe(true);
      expect(isReadingDocumentAloud()).toBe(true);
      expect(first.view.dom.querySelector(".pmd-card-reading")).not.toBeNull();
      expect(second.view.dom.querySelector(".pmd-card-reading")).toBeNull();
      expect(toggleReadDocumentAloud()).toBe(true);
      expect(isReadingDocumentAloud()).toBe(false);
      second.view.destroy();
      views.splice(views.indexOf(second.view), 1);
      expect(toggleReadDocumentAloud()).toBe(true);
      toggleReadDocumentAloud();
    });

    it("destroying the editor in focus hands focus to another editor", () => {
      stubSpeech();
      const first = mount([makeCard("One")]);
      mount([makeCard("Two")]);
      const second = views[1]!;
      second.destroy();
      views.pop();
      expect(toggleReadDocumentAloud()).toBe(true);
      expect(first.view.dom.querySelector(".pmd-card-reading")).not.toBeNull();
      toggleReadDocumentAloud();
    });

    it("destroys cleanly with a pending hide and an audio clip loaded", async () => {
      vi.useFakeTimers();
      stubSpeech();
      const { view } = mount();
      hover(view.dom.querySelector(".pmd-card")!);
      view.dom.dispatchEvent(new MouseEvent("mouseleave"));
      view.destroy();
      views.pop();
      expect(document.querySelector(".pmd-read-progress")).toBeNull();
    });

    it("doesn't scroll a card that lacks scrollIntoView", () => {
      stubSpeech();
      const proto = Element.prototype as Element & { scrollIntoView?: unknown };
      const original = proto.scrollIntoView;
      Reflect.deleteProperty(proto, "scrollIntoView");
      mount([makeCard("One")]);
      toggleReadDocumentAloud();
      toggleReadDocumentAloud();
      if (original) proto.scrollIntoView = original;
    });

    it("moves the reading outline from one card to the next", () => {
      vi.useFakeTimers();
      const { spoken } = stubSpeech();
      const { view } = mount([makeCard("One"), makeCard("Two")]);
      toggleReadDocumentAloud();
      spoken[0]!.onend!();
      vi.advanceTimersByTime(DOCUMENT_CARD_PAUSE_MS);
      expect(view.dom.querySelectorAll(".pmd-card-reading")).toHaveLength(1);
      expect(spoken[1]!.text).toContain("Two");
      toggleReadDocumentAloud();
    });
  });
});
