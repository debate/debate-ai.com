/** @vitest-environment jsdom */
/**
 * @fileoverview The sidebar's file-details note: the open file's publication
 * details with a link to its publisher's page and a college watermark.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import type { FileMetadataResponse } from "@debate-ai/file-market";
import { findCampPublisher } from "@debate-ai/file-market";
import {
  FileMetadataNote,
  campSchoolWatermarkSrc,
  formatPublishedOn,
  hasFileDetails,
} from "../../src/docs/metadata/FileMetadataNote";
import { bodyText, cleanup, click, flush, installDomShims, mount } from "../helpers/dom";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const details: FileMetadataResponse = {
  metadata: {
    author: "Ana Ruiz",
    publisherId: "p1",
    researchGroup: "Westwood HS",
    students: ["Ana Ruiz", "Ben Lee"],
    years: "2025–2026",
    publishedOn: "2026-03-14",
    summary: "Space aff",
  },
  publisher: { id: "p1", slug: "westwood-lab", name: "Westwood Lab", priceCents: 500 },
  ownPublishers: [],
  canEdit: true,
};

function stubFetch(body: unknown) {
  const fn = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }))
  vi.stubGlobal("fetch", fn)
  return fn
}

describe("FileMetadataNote", () => {
  it("shows the details and links the publisher's page without an About this label", async () => {
    const fetchMock = stubFetch(details)
    mount(<FileMetadataNote documentId={5} title="Aff" />)
    await flush()
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/doc/documents/5/metadata")
    const text = bodyText()
    expect(text).not.toContain("About this file")
    expect(text).not.toMatch(/About this\b/)
    expect(text).toContain("By Ana Ruiz")
    expect(text).toContain("Westwood HS: Ana Ruiz, Ben Lee")
    expect(text).toContain("2025–2026 · Mar 14, 2026")
    const link = document.querySelector<HTMLAnchorElement>('a[href="/research/publishers/westwood-lab"]')
    expect(link?.textContent).toBe("Westwood Lab")
    expect(document.querySelector('[data-testid="file-metadata-note"]')?.getAttribute("aria-label")).toBe(
      "File details",
    )
  })

  it("stays quiet for a file with no details", async () => {
    stubFetch({
      ...details,
      metadata: { author: "", publisherId: null, researchGroup: "", students: [], years: "", publishedOn: "", summary: "" },
      publisher: null,
    })
    mount(<FileMetadataNote documentId={6} title="Blank" />)
    await flush()
    expect(bodyText()).toContain("No author or publisher yet.")
    expect(bodyText()).toContain("Edit details")
    expect(bodyText()).not.toContain("About this file")
  })
})

describe("camp publisher", () => {
  const blank = {
    ...details,
    metadata: { author: "", publisherId: null, researchGroup: "", students: [], years: "", publishedOn: "", summary: "" },
    publisher: null,
  }

  it("reads the camp from the end of the file name and opens its info modal", async () => {
    stubFetch(blank)
    mount(<FileMetadataNote documentId={7} title="Spending DA - DDI 2026 RS" />)
    await flush()
    const link = document.querySelector<HTMLButtonElement>('[data-testid="camp-publisher-link"]')
    expect(link?.textContent).toContain("Dartmouth Debate Institutes (DDI)")
    // Use the act-wrapped click helper so opening CampPublisherDialog does not
    // warn about a FileMetadataNote state update outside act(...).
    click(link!)
    await flush()
    const text = bodyText()
    expect(text).toContain("contact@ddidebate.org")
    expect(text).toContain("Hanover, NH")
  })

  it("watermarks the note with the camp college logo", async () => {
    stubFetch(blank)
    mount(<FileMetadataNote documentId={7} title="Spending DA - DDI 2026 RS" />)
    await flush()
    const mark = document.querySelector<HTMLImageElement>('[data-testid="file-metadata-school-watermark"]')
    expect(mark).toBeTruthy()
    expect(mark?.getAttribute("src")).toMatch(/dartmouth/i)
    expect(mark?.getAttribute("alt")).toBe("")
  })

  it("omits the watermark when the camp has no school logo", async () => {
    stubFetch(blank)
    mount(<FileMetadataNote documentId={9} title="Aff - GDI 2026" />)
    await flush()
    expect(document.querySelector('[data-testid="camp-publisher-link"]')?.textContent).toContain("Gonzaga")
    expect(document.querySelector('[data-testid="file-metadata-school-watermark"]')).toBeNull()
  })

  it("calls a file with no camp code Unsorted", async () => {
    stubFetch(blank)
    mount(<FileMetadataNote documentId={8} title="My notes" />)
    await flush()
    expect(bodyText()).toContain("Publisher: Unsorted")
    expect(document.querySelector('[data-testid="file-metadata-school-watermark"]')).toBeNull()
  })
})

describe("helpers", () => {
  it("formats a publication date and spots empty details", () => {
    expect(formatPublishedOn("2026-03-14")).toBe("Mar 14, 2026")
    expect(formatPublishedOn("spring 2026")).toBe("spring 2026")
    expect(hasFileDetails(null)).toBe(false)
    expect(hasFileDetails(details)).toBe(true)
  })

  it("resolves a Dartmouth watermark src and skips camps without a school", () => {
    expect(campSchoolWatermarkSrc(findCampPublisher("DDI"))).toMatch(/dartmouth/i)
    expect(campSchoolWatermarkSrc(findCampPublisher("GDI"))).toBeNull()
    expect(campSchoolWatermarkSrc(null)).toBeNull()
  })
})
