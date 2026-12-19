// @vitest-environment jsdom
/**
 * @fileoverview Render tests for the New Challenge form: choosing an AI or a
 * player (with the debounced name search), format and resolution (listed or
 * written), side and the Aff opening speech, and what gets sent or refused.
 */

import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { NewChallengeForm } from "../../src/debate-challenges/ui/NewChallengeForm";
import { challengeTopicLabel, challengeTopicsFor } from "../../src/debate-challenges/topics";
import type { ChallengePerson, NewDebateChallenge } from "../../src/debate-challenges/types";
import { button } from "../helpers/dom";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const OPENING = "Framework: utilitarianism. Contention one: grid strain raises prices for everyone.";
const ann: ChallengePerson = { id: "ann", name: "Ann Lee", imageUrl: null };
const ben: ChallengePerson = { id: "ben", name: "Ben Cho", imageUrl: null };

let mounted: Mounted | null = null;
const form = () => mounted!.container.querySelector("form") as HTMLFormElement;
const text = () => form().textContent ?? "";
const field = (label: string) => form().querySelector(`[aria-label="${label}"]`) as HTMLInputElement;
const selects = () => Array.from(form().querySelectorAll("select")) as HTMLSelectElement[];
const sendButton = () => button(form(), "Send challenge");
const pressed = (label: string) => button(form(), label).getAttribute("aria-pressed");

async function selectValue(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  await flush(() => {
    setter.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function open(onSubmit: (challenge: NewDebateChallenge) => Promise<void>, searchOpponents?: (query: string) => Promise<ChallengePerson[]>) {
  mounted = await mount(createElement(NewChallengeForm, { onSubmit, searchOpponents }));
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the AI opponent", () => {
  it("starts on the AI at varsity, Aff, with the newest PF topic selected", async () => {
    await open(vi.fn());
    expect(pressed("AI opponent")).toBe("true");
    expect(pressed("Another player")).toBe("false");
    expect(pressed("Varsity")).toBe("true");
    expect(pressed("Affirmative (you open)")).toBe("true");
    const [formatSelect, topicSelect] = selects();
    expect(formatSelect?.value).toBe("pf");
    const topics = challengeTopicsFor("pf");
    expect(topicSelect?.value).toBe(topics[0]?.key);
    expect(text()).toContain(topics[0]!.text);
    expect(text()).toContain("The AI answers right away.");
    expect(form().querySelector('[aria-label="Note (optional)"]')).toBeNull();
    expect(text()).not.toContain("Note (optional)");
  });

  it("lists the format's topics, plus a way to write one", async () => {
    await open(vi.fn());
    const topicSelect = selects()[1]!;
    const options = Array.from(topicSelect.options).map((option) => option.textContent);
    const topics = challengeTopicsFor("pf");
    expect(options).toEqual([...topics.map(challengeTopicLabel), "Write my own…"]);
  });

  it("sends the chosen level, format, topic and opening speech", async () => {
    const onSubmit = vi.fn(async (_c: NewDebateChallenge) => {});
    await open(onSubmit);
    await click(button(form(), "Champion"));
    expect(pressed("Champion")).toBe("true");
    expect(pressed("Varsity")).toBe("false");
    await selectValue(selects()[0]!, "ld");
    const ldTopics = challengeTopicsFor("ld");
    expect(selects()[0]?.value).toBe("ld");
    expect(selects()[1]?.value).toBe(ldTopics[0]?.key);
    await type(form().querySelector("textarea") as HTMLTextAreaElement, `  ${OPENING}  `);
    await click(sendButton());
    await flush(async () => {});
    expect(onSubmit).toHaveBeenCalledWith({ opponentId: "ai", aiLevel: "champion", format: "ld", topic: ldTopics[0]!.text, side: "aff", speech: `  ${OPENING}  ` });
    expect((form().querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
  });

  it("picks another listed resolution", async () => {
    const onSubmit = vi.fn(async (_c: NewDebateChallenge) => {});
    await open(onSubmit);
    const topics = challengeTopicsFor("pf");
    expect(topics.length).toBeGreaterThan(1);
    await selectValue(selects()[1]!, topics[1]!.key);
    expect(text()).toContain(topics[1]!.text);
    await type(form().querySelector("textarea") as HTMLTextAreaElement, OPENING);
    await click(sendButton());
    await flush(async () => {});
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ topic: topics[1]!.text });
  });
});

describe("the speech", () => {
  it("is needed for Aff only, with a character count, and gates Send until long enough", async () => {
    await open(vi.fn(async (_c: NewDebateChallenge) => {}));
    expect(sendButton().disabled).toBe(true);
    expect(text()).toContain("0 / 9,000 characters");
    await type(form().querySelector("textarea") as HTMLTextAreaElement, "short");
    expect(text()).toContain("5 / 9,000 characters");
    expect(sendButton().disabled).toBe(true);
    await type(form().querySelector("textarea") as HTMLTextAreaElement, `   ${"x".repeat(39)}   `);
    expect(text()).toContain("39 / 9,000 characters");
    expect(sendButton().disabled).toBe(true);
    await type(form().querySelector("textarea") as HTMLTextAreaElement, "x".repeat(40));
    expect(sendButton().disabled).toBe(false);
  });

  it("is hidden for Neg, which sends no speech", async () => {
    const onSubmit = vi.fn(async (_c: NewDebateChallenge) => {});
    await open(onSubmit);
    await click(button(form(), "Negative"));
    expect(pressed("Negative")).toBe("true");
    expect(form().querySelector("textarea")).toBeNull();
    expect(sendButton().disabled).toBe(false);
    await click(sendButton());
    await flush(async () => {});
    const sent = onSubmit.mock.calls[0]?.[0] as NewDebateChallenge;
    expect(sent.side).toBe("neg");
    expect("speech" in sent).toBe(false);
  });

  it("brings the speech box back when switching to Aff again", async () => {
    await open(vi.fn());
    await click(button(form(), "Negative"));
    await click(button(form(), "Affirmative (you open)"));
    expect(pressed("Affirmative (you open)")).toBe("true");
    expect(pressed("Negative")).toBe("false");
    expect(form().querySelector("textarea")).not.toBeNull();
    expect(sendButton().disabled).toBe(true);
  });
});

describe("the resolution", () => {
  it("accepts a resolution of your own, and won't send an empty one", async () => {
    const onSubmit = vi.fn(async (_c: NewDebateChallenge) => {});
    await open(onSubmit);
    await click(button(form(), "Negative"));
    await selectValue(selects()[1]!, "__custom__");
    expect(sendButton().disabled).toBe(true);
    const input = field("Your resolution");
    expect(input.getAttribute("maxlength")).toBe("400");
    await type(input, "   ");
    expect(sendButton().disabled).toBe(true);
    await type(input, "  Resolved: pineapple belongs on pizza.  ");
    expect(sendButton().disabled).toBe(false);
    await click(sendButton());
    await flush(async () => {});
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ topic: "Resolved: pineapple belongs on pizza.", side: "neg" });
  });

  it("falls back to writing one for a format with no listed topics, and back to a list when it has them", async () => {
    await open(vi.fn());
    await selectValue(selects()[0]!, "parli");
    expect(selects()[1]?.value).toBe("__custom__");
    expect(Array.from(selects()[1]!.options).map((o) => o.textContent)).toEqual(["Write my own…"]);
    expect(field("Your resolution")).toBeTruthy();
    await selectValue(selects()[0]!, "policy");
    expect(selects()[1]?.value).toBe(challengeTopicsFor("policy")[0]?.key);
    expect(form().querySelector('[aria-label="Your resolution"]')).toBeNull();
  });
});

describe("another player", () => {
  it("needs an opponent before Send is enabled, and shows the note field", async () => {
    await open(vi.fn(async (_c: NewDebateChallenge) => {}));
    await type(form().querySelector("textarea") as HTMLTextAreaElement, OPENING);
    expect(sendButton().disabled).toBe(false);
    await click(button(form(), "Another player"));
    expect(pressed("Another player")).toBe("true");
    expect(form().querySelector('[aria-label="AI level"]')).toBeNull();
    expect(sendButton().disabled).toBe(true);
    expect(text()).toContain("Note (optional)");
    expect(text()).toContain("They have 3 days to answer each speech, or the round is forfeited.");
  });

  it("searches by name after a pause, and shows the matches", async () => {
    vi.useFakeTimers();
    const search = vi.fn(async (_query: string) => [ann, ben]);
    await open(vi.fn(), search);
    await click(button(form(), "Another player"));
    await type(field("Find a player by name"), "an");
    await advance(100);
    expect(search).not.toHaveBeenCalled();
    await type(field("Find a player by name"), "ann");
    await advance(249);
    expect(search).not.toHaveBeenCalled();
    await advance(2);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("ann");
    const options = Array.from(form().querySelectorAll('[role="option"]')).map((el) => el.textContent);
    expect(options).toEqual(["Ann Lee", "Ben Cho"]);
  });

  it("challenges the person picked, with a note, and can change its mind", async () => {
    vi.useFakeTimers();
    const onSubmit = vi.fn(async (_c: NewDebateChallenge) => {});
    await open(onSubmit, async () => [ann]);
    await click(button(form(), "Another player"));
    await type(field("Find a player by name"), "ann");
    await advance(300);
    await click(button(form(), "Ann Lee"));
    expect(text()).toContain("Challenging Ann Lee");
    expect(form().querySelector('[aria-label="Find a player by name"]')).toBeNull();
    expect(form().querySelector('[role="listbox"]')).toBeNull();

    await click(button(form(), "Change"));
    expect(field("Find a player by name").value).toBe("");
    expect(form().querySelector('[role="listbox"]')).toBeNull();
    await type(field("Find a player by name"), "ben");
    await advance(300);
    await click(button(form(), "Ann Lee"));

    await type(form().querySelector("textarea") as HTMLTextAreaElement, OPENING);
    const noteInput = form().querySelector('input[placeholder="Good luck!"]') as HTMLInputElement;
    expect(noteInput.getAttribute("maxlength")).toBe("300");
    await type(noteInput, "  See you there  ");
    await click(sendButton());
    await flush(async () => {});
    const sent = onSubmit.mock.calls[0]?.[0] as NewDebateChallenge;
    expect(sent).toMatchObject({ opponentId: "ann", note: "See you there", side: "aff", speech: OPENING });
    expect("aiLevel" in sent).toBe(false);
    expect((form().querySelector('input[placeholder="Good luck!"]') as HTMLInputElement).value).toBe("");
  });

  it("omits a blank note", async () => {
    vi.useFakeTimers();
    const onSubmit = vi.fn(async (_c: NewDebateChallenge) => {});
    await open(onSubmit, async () => [ann]);
    await click(button(form(), "Another player"));
    await click(button(form(), "Negative"));
    await type(field("Find a player by name"), "ann");
    await advance(300);
    await click(button(form(), "Ann Lee"));
    await type(form().querySelector('input[placeholder="Good luck!"]') as HTMLInputElement, "   ");
    await click(sendButton());
    await flush(async () => {});
    expect("note" in (onSubmit.mock.calls[0]?.[0] as object)).toBe(false);
  });

  it("clears matches when the search box empties, and when switching back to the AI", async () => {
    vi.useFakeTimers();
    await open(vi.fn(), async () => [ann]);
    await click(button(form(), "Another player"));
    await type(field("Find a player by name"), "ann");
    await advance(300);
    expect(form().querySelectorAll('[role="option"]')).toHaveLength(1);
    await type(field("Find a player by name"), "  ");
    expect(form().querySelectorAll('[role="option"]')).toHaveLength(0);
    await type(field("Find a player by name"), "ann");
    await advance(300);
    expect(form().querySelectorAll('[role="option"]')).toHaveLength(1);
    await click(button(form(), "AI opponent"));
    expect(form().querySelectorAll('[role="option"]')).toHaveLength(0);
  });

  it("drops the results of a search that was overtaken", async () => {
    vi.useFakeTimers();
    let resolveFirst: (people: ChallengePerson[]) => void = () => {};
    const search = vi.fn((query: string) => (query === "an" ? new Promise<ChallengePerson[]>((resolve) => (resolveFirst = resolve)) : Promise.resolve([ben])));
    await open(vi.fn(), search);
    await click(button(form(), "Another player"));
    await type(field("Find a player by name"), "an");
    await advance(300);
    await type(field("Find a player by name"), "ben");
    await advance(300);
    await act(async () => {
      resolveFirst([ann]);
    });
    expect(Array.from(form().querySelectorAll('[role="option"]')).map((el) => el.textContent)).toEqual(["Ben Cho"]);
  });

  it("searches with the real client by default", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ users: [{ id: "u", name: "Una", image: null }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      await open(vi.fn());
      await click(button(form(), "Another player"));
      await type(field("Find a player by name"), "una");
      await advance(300);
      expect(fetchMock).toHaveBeenCalledWith("/api/users/search?q=una");
      expect(form().querySelectorAll('[role="option"]')).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("sending", () => {
  it("shows the server's reason when sending fails and keeps the form filled in", async () => {
    const onSubmit = vi.fn(async (_c: NewDebateChallenge) => {}).mockRejectedValueOnce(new Error("You have too many challenges waiting.")).mockRejectedValueOnce("odd");
    await open(onSubmit);
    await type(form().querySelector("textarea") as HTMLTextAreaElement, OPENING);
    await click(sendButton());
    await flush(async () => {});
    expect(form().querySelector('[role="alert"]')?.textContent).toBe("You have too many challenges waiting.");
    expect((form().querySelector("textarea") as HTMLTextAreaElement).value).toBe(OPENING);
    expect(sendButton().disabled).toBe(false);
    await click(sendButton());
    await flush(async () => {});
    expect(form().querySelector('[role="alert"]')?.textContent).toBe("Could not send the challenge.");
    await click(sendButton());
    await flush(async () => {});
    expect(form().querySelector('[role="alert"]')).toBeNull();
    expect((form().querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
  });

  it("disables Send while a challenge is going out, so it can't be sent twice", async () => {
    let finish: () => void = () => {};
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    await open(onSubmit);
    await type(form().querySelector("textarea") as HTMLTextAreaElement, OPENING);
    await click(sendButton());
    expect(sendButton().disabled).toBe(true);
    await click(sendButton());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await flush(async () => finish());
    expect(sendButton().disabled).toBe(true);
  });

  it("ignores a form submit when the challenge isn't ready", async () => {
    const onSubmit = vi.fn(async (_c: NewDebateChallenge) => {});
    await open(onSubmit);
    await flush(() => {
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
