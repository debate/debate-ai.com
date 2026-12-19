// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { LeaderboardChampionBanner } from "../../src/leaderboard/LeaderboardChampionBanner";
import { mount, flush, type Mounted } from "../helpers/mount";

vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => (
    <img src={src} alt={alt} className={className} />
  ),
}));

let view: Mounted | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("LeaderboardChampionBanner", () => {
  it("renders nothing without a topic or champion", async () => {
    view = await mount(<LeaderboardChampionBanner division="VPF" year="2026" />);
    expect(view.container.innerHTML).toBe("");
    await view.rerender(<LeaderboardChampionBanner division="VPF" year="2026" topic={[]} />);
    expect(view.container.innerHTML).toBe("");
  });

  it("shows the champion and a yearly topic with its name, converting <br> to newlines", async () => {
    view = await mount(
      <LeaderboardChampionBanner division="VCX" year="2026" topic={"Line one<br>Line two"} topicName="Policy" champion="Harvard AB" />,
    );
    const text = view.container.textContent ?? "";
    expect(text).toContain("Harvard AB");
    expect(text).toContain("Policy");
    const paragraphs = [...view.container.querySelectorAll("p")];
    expect(paragraphs.map((p) => p.textContent)).toEqual(["Policy", "Line one\nLine two"]);
    expect(view.container.querySelector("img")?.getAttribute("alt")).toBeTruthy();
    expect(view.container.firstElementChild?.className).toContain("mb-4");
  });

  it("omits the topic name when none is given and renders only the champion without a topic", async () => {
    view = await mount(<LeaderboardChampionBanner division="VCX" year="2026" topic="A single topic" compact />);
    expect([...view.container.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["A single topic"]);
    expect(view.container.firstElementChild?.className).toContain("mb-3");
    await view.rerender(<LeaderboardChampionBanner division="VCX" year="2026" champion="Solo Champ" />);
    expect(view.container.querySelectorAll("p")).toHaveLength(0);
    expect(view.container.textContent).toContain("Solo Champ");
  });

  it("lists monthly topics, prefixing those that have a start month", async () => {
    view = await mount(
      <LeaderboardChampionBanner
        division="VPF"
        year="2026"
        topic={[
          { start_month: "September", topic: "Resolved: A" },
          { topic: "Resolved: B" },
        ] as never}
      />,
    );
    const paragraphs = [...view.container.querySelectorAll("p")];
    expect(paragraphs.map((p) => p.textContent)).toEqual(["September: Resolved: A", "Resolved: B"]);
    expect(paragraphs[0].querySelector("span")?.textContent).toBe("September: ");
    expect(paragraphs[1].querySelector("span")).toBeNull();
  });

  it("tilts the logo card toward the pointer and resets it on leave", async () => {
    view = await mount(<LeaderboardChampionBanner division="VPF" year="2026" champion="X" />);
    const card = view.container.querySelector("article") as HTMLElement;
    card.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    await flush(() => {
      card.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 100, clientY: 0 }));
    });
    expect(card.style.transition).toBe("transform 0.1s ease-out");
    expect(card.style.transform).toBe("perspective(600px) rotateX(11deg) rotateY(11deg) scale(1.06)");
    await flush(() => {
      card.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
    });
    expect(card.style.transition).toBe("transform 0.45s ease-out");
    expect(card.style.transform).toBe("perspective(600px) rotateX(0deg) rotateY(0deg) scale(1)");
  });
});
