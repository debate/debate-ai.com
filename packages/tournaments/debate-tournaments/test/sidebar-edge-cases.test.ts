import { describe, expect, it } from "vite-plus/test";
import { parseTabroomSidebar, sidebarFromInvite, tabroomTournamentLinks } from "../src/sidebar";

const menu = (inner: string) => `<div class="menu">${inner}</div><div id="footer"></div>`;

describe("parseTabroomSidebar edge cases", () => {
  it("is empty for a page with no sidebar, and reads to the end when there is no footer", () => {
    expect(parseTabroomSidebar("<p>hi</p>")).toEqual({ groups: [], pastEditions: null, deadlines: [], tz: null });
    const sidebar = parseTabroomSidebar('<div class="menu"><h6>Pages</h6><a href="https://x.test/a">A</a>');
    expect(sidebar.groups).toEqual([{ title: "Pages", links: [{ label: "A", href: "https://x.test/a" }] }]);
  });

  it("decodes numeric, hex and named entities in labels and keeps unknown ones as written", () => {
    const sidebar = parseTabroomSidebar(
      menu('<h6>G</h6><a href="https://x.test/">A&#65;&#x42; &amp; &ndash; &bogus; &#0; &#x110000;</a>'),
    );
    expect(sidebar.groups[0].links[0].label).toBe("AAB & – &bogus; &#0; &#x110000;");
  });

  it("drops links with bad, unsafe or missing hrefs and empty labels", () => {
    const sidebar = parseTabroomSidebar(
      menu(
        '<h6>G</h6><a href="javascript:alert(1)">XSS</a><a>No href</a><a href="http://[bad">Broken</a><a href="https://x.test/ok"> </a><a href="mailto:a@b.test">Mail</a>',
      ),
    );
    expect(sidebar.groups[0].links).toEqual([{ label: "Mail", href: "mailto:a@b.test" }]);
  });

  it("resolves relative links against the invitation page and uses single-quoted attributes", () => {
    const sidebar = parseTabroomSidebar(menu("<h6>G</h6><a href='fields.mhtml?tourn_id=1'>Entries</a>"));
    expect(sidebar.groups[0].links[0].href).toBe("https://www.tabroom.com/index/tourn/fields.mhtml?tourn_id=1");
  });

  it("keeps a title only when it differs from the label, and marks download icons", () => {
    const sidebar = parseTabroomSidebar(
      menu(
        '<h6>G</h6><a href="https://x.test/1" title="Same">Same</a><a href="https://x.test/2" title="More">Less</a><a href="https://x.test/3"><span class="fa-download"></span> Packet</a>',
      ),
    );
    const [a, b, c] = sidebar.groups[0].links;
    expect(a).not.toHaveProperty("title");
    expect(b).toMatchObject({ title: "More" });
    expect(c).toMatchObject({ label: "Packet", download: true });
  });

  it("pulls the past-editions link out of any group and ignores links outside every group", () => {
    const sidebar = parseTabroomSidebar(
      menu('<a href="https://x.test/stray">Stray</a><h6>G</h6><a href="/index/tourn/past.mhtml?webname=hot">Past</a><a href="https://x.test/k">Keep</a>'),
    );
    expect(sidebar.pastEditions).toBe("https://www.tabroom.com/index/tourn/past.mhtml?webname=hot");
    expect(sidebar.groups).toEqual([{ title: "G", links: [{ label: "Keep", href: "https://x.test/k" }] }]);
  });

  it("omits groups with no links", () => {
    expect(parseTabroomSidebar(menu('<h6>Empty</h6><h6>Full</h6><a href="https://x.test/">L</a>')).groups.map((g) => g.title)).toEqual(["Full"]);
  });

  it("reads the deadlines table with its time zone and row notes, skipping incomplete rows", () => {
    const sidebar = parseTabroomSidebar(
      menu(
        '<h4>Deadlines <span class="explain">CST</span></h4>' +
          '<div class="row" title="Final answer"><span>Drops</span><span>Mar 1</span></div>' +
          '<div class="row"><span>Fees</span><span>Mar 2</span></div>' +
          '<div class="row"><span>Lonely</span></div>' +
          '<div class="row"><span></span><span>No label</span></div>',
      ),
    );
    expect(sidebar.tz).toBe("CST");
    expect(sidebar.deadlines).toEqual([
      { label: "Drops", value: "Mar 1", note: "Final answer" },
      { label: "Fees", value: "Mar 2" },
    ]);
  });

  it("has no time zone when the heading does not name one, and ignores rows outside the deadlines", () => {
    const sidebar = parseTabroomSidebar(
      menu('<h4>Deadlines</h4><div class="row"><span>A</span><span>B</span></div><h4>Other</h4><div class="row"><span>C</span><span>D</span></div>'),
    );
    expect(sidebar.tz).toBeNull();
    expect(sidebar.deadlines).toEqual([{ label: "A", value: "B" }]);
  });

  it("stops treating rows as deadlines after a link-group heading", () => {
    const sidebar = parseTabroomSidebar(menu('<h4>Deadlines</h4><h6>G</h6><div class="row"><span>A</span><span>B</span></div>'));
    expect(sidebar.deadlines).toEqual([]);
  });
});

describe("tabroomTournamentLinks", () => {
  it("points the past editions at the tournament's webname when it has one", () => {
    const links = tabroomTournamentLinks(5, "a b");
    expect(links.at(-1)!.href).toBe("https://www.tabroom.com/index/tourn/past.mhtml?webname=a%20b");
  });

  it("falls back to the tournament's own past page", () => {
    expect(tabroomTournamentLinks(5, null).at(-1)!.href).toContain("past.mhtml?tourn_id=5");
    expect(tabroomTournamentLinks(5).at(-1)!.href).toContain("past.mhtml?tourn_id=5");
  });
});

describe("sidebarFromInvite edge cases", () => {
  const options = {
    fileUrl: (f: { id?: number; filename?: string }) => (f.id === 2 ? null : `https://files.test/${f.filename}`),
    pageHref: (p: { title?: string | null }) => `/p/${p.title}`,
    formatDate: (v: string, withTime: boolean) => (withTime ? `${v} T` : v),
  };
  const build = (invite: Record<string, unknown>) => sidebarFromInvite(invite as never, options as never);

  it("is empty for an invite with nothing to show", () => {
    expect(build({})).toEqual({ groups: [], pastEditions: null, deadlines: [], tz: null });
  });

  it("lists uploads the host can serve, labelled by filename when they have no label, then pages by title", () => {
    const sidebar = build({
      Files: [
        { id: 1, label: "Packet", filename: "p.pdf" },
        { id: 2, label: "Hidden", filename: "h.pdf" },
        { id: 3, label: "", filename: "raw.pdf" },
        { id: 4, label: "", filename: "" },
      ],
      Webpages: [
        { title: "Zebra", special: null },
        { title: "Alpha", special: null },
        { title: "Home", special: "main" },
        { title: "", special: null },
      ],
    });
    expect(sidebar.groups).toEqual([
      {
        title: "Pages & Uploads",
        links: [
          { label: "Packet", href: "https://files.test/p.pdf", download: true },
          { label: "raw.pdf", href: "https://files.test/raw.pdf", download: true },
          { label: "Alpha", href: "/p/Alpha" },
          { label: "Zebra", href: "/p/Zebra" },
        ],
      },
    ]);
  });

  it("lists contacts with an email, named when they have a name", () => {
    const sidebar = build({
      Contacts: [
        { first: "Ann", last: "Lee", email: "ann@x.test" },
        { first: "Bo", email: "bo@x.test" },
        { email: "anon@x.test" },
        { first: "No", last: "Email", email: null },
      ],
    });
    expect(sidebar.groups[0].links).toEqual([
      { label: "Ann Lee", href: "mailto:ann@x.test" },
      { label: "Bo", href: "mailto:bo@x.test" },
      { label: "anon@x.test", href: "mailto:anon@x.test" },
    ]);
  });

  it("collapses same-day tournaments to one date and spans different days", () => {
    expect(build({ start: "2026-03-01", end: "2026-03-01" }).deadlines).toEqual([{ label: "Tournament Dates", value: "2026-03-01" }]);
    expect(build({ start: "2026-03-01" }).deadlines).toEqual([{ label: "Tournament Dates", value: "2026-03-01" }]);
    expect(build({ start: "2026-03-01", end: "2026-03-03" }).deadlines[0].value).toBe("2026-03-01 to 2026-03-03");
  });

  it("adds registration windows with times", () => {
    expect(build({ reg_start: "a", reg_end: "b" }).deadlines).toEqual([
      { label: "Registration Opens", value: "a T" },
      { label: "Registration Closes", value: "b T" },
    ]);
    expect(build({ reg_end: "b" }).deadlines).toEqual([{ label: "Registration Closes", value: "b T" }]);
  });
});
