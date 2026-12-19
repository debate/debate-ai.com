import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { schema } from "../src/schema/index";

const prompts = vi.hoisted(() => ({ answers: [] as (string | null)[], asked: [] as string[] }));

vi.mock("../src/editor/text-prompt", () => ({
  promptForText: vi.fn(async (opts: { message: string }) => {
    prompts.asked.push(opts.message);
    return prompts.answers.shift() ?? null;
  }),
}));

import { buildInsertShortCiteTransaction, runInsertShortCite } from "../src/editor/insert-short-cite";

function makeView() {
  const doc = schema.node("doc", null, [schema.node("paragraph", null, schema.text("Hello world"))]);
  const place = document.createElement("div");
  document.body.appendChild(place);
  return new EditorView(place, {
    state: EditorState.create({ doc, selection: TextSelection.create(doc, 7) }),
  });
}

describe("runInsertShortCite", () => {
  beforeEach(() => {
    prompts.answers.length = 0;
    prompts.asked.length = 0;
  });

  it("inserts the cite after both prompts are answered", async () => {
    const view = makeView();
    prompts.answers.push("Smith", "24");
    await runInsertShortCite(view);
    expect(view.state.doc.textContent).toBe("Hello Smith 24world");
    view.destroy();
  });

  it("inserts an ND cite for a blank year", async () => {
    const view = makeView();
    prompts.answers.push("Jones", "");
    await runInsertShortCite(view);
    expect(view.state.doc.textContent).toContain("Jones ND");
    view.destroy();
  });

  it("aborts when the author prompt is cancelled or blank", async () => {
    const view = makeView();
    prompts.answers.push(null);
    await runInsertShortCite(view);
    prompts.answers.push("");
    await runInsertShortCite(view);
    expect(prompts.asked).toHaveLength(2);
    expect(view.state.doc.textContent).toBe("Hello world");
    view.destroy();
  });

  it("aborts when the year prompt is cancelled", async () => {
    const view = makeView();
    prompts.answers.push("Smith", null);
    await runInsertShortCite(view);
    expect(view.state.doc.textContent).toBe("Hello world");
    view.destroy();
  });

  it("builds nothing for a blank author", () => {
    const view = makeView();
    expect(buildInsertShortCiteTransaction(view.state, "", 24)).toBeNull();
    view.destroy();
  });

  it("skips dispatch when the transaction can't be built", async () => {
    const view = makeView();
    prompts.answers.push("   ", "24");
    await runInsertShortCite(view);
    expect(view.state.doc.textContent).toBe("Hello world");
    view.destroy();
  });
});
