// @vitest-environment jsdom
/**
 * @fileoverview The word-stats widget on the speech timer bar: the compact
 * badge and its breakdown popover, and the inline variant used in list rows.
 */

import { describe, expect, it } from "vite-plus/test";

import { SpeechWordStats } from "../src/timers/SpeechWordStats";
import { click, mount } from "./helpers/mount";

const stats = { total: 400, read: 250, underlined: 120, highlighted: 80 };
const contentOf = () => document.body.querySelector("[data-slot=popover-content]") as HTMLElement | null;

describe("SpeechWordStats badge", () => {
  it("shows words read, with the spoken count only once something was transcribed", async () => {
    const quiet = await mount(<SpeechWordStats speechName="1AC" stats={stats} spoken={0} />);
    const button = quiet.container.querySelector("button")!;
    expect(button.textContent).toBe("250");
    expect(button.getAttribute("aria-label")).toBe("1AC: 250 read, 120 underlined, 80 highlighted, 0 spoken");
    await quiet.unmount();

    const spoken = await mount(<SpeechWordStats speechName="1AC" stats={stats} spoken={200} className="extra" />);
    expect(spoken.container.querySelector("button")!.textContent).toBe("250/200");
    expect(spoken.container.querySelector("button")!.className).toContain("extra");
    await spoken.unmount();
  });

  it("opens a breakdown with each count, the share spoken and the source", async () => {
    const view = await mount(
      <SpeechWordStats speechName="1AC" stats={stats} spoken={200} sourceLabel="Aff case.docx" />,
    );
    expect(contentOf()).toBeNull();
    await click(view.container.querySelector("button")!);

    const content = contentOf()!;
    expect(content.textContent).toContain("1AC words");
    expect(content.textContent).toContain("400 in doc");
    const rows = [...content.querySelectorAll("dl > div")].map((row) => [
      row.querySelector("dt")!.textContent,
      row.querySelector("dd")!.textContent,
    ]);
    expect(rows).toEqual([
      ["Read", "250"],
      ["Underlined", "120"],
      ["Highlighted", "80"],
      ["Orally spoken", "200"],
    ]);
    expect(content.textContent).toContain("Spoke 80% of the words read from the doc.");
    expect(content.textContent).toContain("Source: Aff case.docx");
    await view.unmount();
  });

  it("omits the share line without both read and spoken words, and names a default source", async () => {
    const view = await mount(<SpeechWordStats speechName="2AC" stats={stats} spoken={0} />);
    await click(view.container.querySelector("button")!);
    expect(contentOf()!.textContent).not.toContain("Spoke");
    expect(contentOf()!.textContent).toContain("Source: flow speech doc");
    await view.unmount();

    const none = await mount(<SpeechWordStats speechName="2AC" stats={{ ...stats, read: 0 }} spoken={50} />);
    await click(none.container.querySelector("button")!);
    expect(contentOf()!.textContent).not.toContain("Spoke");
    await none.unmount();
  });
});

describe("SpeechWordStats inline", () => {
  it("renders a one-line summary with a full title", async () => {
    const view = await mount(<SpeechWordStats speechName="1NC" stats={stats} spoken={90} variant="inline" className="row" />);
    const span = view.container.querySelector("span")!;
    expect(span.textContent).toBe("250 read · 90 spoken");
    expect(span.title).toBe("1NC: 250 read, 120 underlined, 80 highlighted, 90 spoken");
    expect(span.className).toContain("row");
    expect(view.container.querySelector("button")).toBeNull();
    await view.unmount();
  });

  it("renders nothing for a speech with no words in the doc and none spoken", async () => {
    const empty = { total: 0, read: 0, underlined: 0, highlighted: 0 };
    const view = await mount(<SpeechWordStats speechName="1NC" stats={empty} spoken={0} variant="inline" />);
    expect(view.container.innerHTML).toBe("");
    await view.unmount();

    const spokenOnly = await mount(<SpeechWordStats speechName="1NC" stats={empty} spoken={12} variant="inline" />);
    expect(spokenOnly.container.textContent).toBe("0 read · 12 spoken");
    await spokenOnly.unmount();
  });
});
