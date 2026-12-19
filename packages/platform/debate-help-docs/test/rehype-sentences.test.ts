import { describe, expect, it } from "vite-plus/test"
import { rehypeSentences } from "../lib/mdx/rehype-sentences"

type Node = {
  type: string
  tagName?: string
  name?: string
  value?: string
  properties?: Record<string, unknown>
  children?: Node[]
}

const text = (value: string): Node => ({ type: "text", value })
const el = (tagName: string, properties: Record<string, unknown>, ...children: Node[]): Node => ({
  type: "element",
  tagName,
  properties,
  children,
})
const jsx = (name: string, ...children: Node[]): Node => ({ type: "mdxJsxTextElement", name, children })
const root = (...children: Node[]): Node => ({ type: "root", children })

/** Compact HTML of a hast tree: enough to compare structure. */
function html(node: Node): string {
  if (node.type === "text") return node.value ?? ""
  const inner = (node.children ?? []).map(html).join("")
  if (node.type === "root") return inner
  if (node.type === "mdxJsxTextElement" || node.type === "mdxJsxFlowElement") return `<${node.name}>${inner}</${node.name}>`
  const props = Object.entries(node.properties ?? {})
    .map(([key, value]) => ` ${key === "dataSentence" ? "data-sentence" : key === "className" ? "class" : key}="${Array.isArray(value) ? value.join(" ") : value}"`)
    .join("")
  return node.tagName === "br" ? `<br${props}>` : `<${node.tagName}${props}>${inner}</${node.tagName}>`
}

function run(tree: Node, path?: string): string {
  rehypeSentences()(tree, { path })
  return html(tree)
}

/** The page's visible text, to check nothing is lost or duplicated. */
function textOf(node: Node): string {
  return node.type === "text" ? (node.value ?? "") : (node.children ?? []).map(textOf).join("")
}

const FIRST = "Playing games is important for the development of children."
const SECOND = "Adults need to play games just as much as children do."
const THIRD = "Taking time out to play builds relationships between people."

describe("rehypeSentences", () => {
  it("wraps each sentence of a paragraph in a numbered span", () => {
    const tree = root(el("p", {}, text(`${FIRST} ${SECOND} ${THIRD}`)))
    expect(run(tree)).toBe(
      `<p><span data-sentence="1">${FIRST}</span> <span data-sentence="2">${SECOND}</span> <span data-sentence="3">${THIRD}</span></p>`,
    )
  })

  it("numbers sentences continuously down the page, across blocks", () => {
    const tree = root(
      el("p", {}, text(`${FIRST} ${SECOND}`)),
      el("ul", {}, el("li", {}, text(THIRD)), el("li", {}, text(FIRST))),
    )
    const out = run(tree)
    expect(out.match(/data-sentence="(\d+)"/g)).toEqual([
      'data-sentence="1"',
      'data-sentence="2"',
      'data-sentence="3"',
      'data-sentence="4"',
    ])
    expect(out).toContain(`<li><span data-sentence="3">${THIRD}</span></li>`)
  })

  it("keeps a sentence that spans inline formatting in one wrapper", () => {
    const tree = root(el("p", {}, text("Debaters "), el("em", {}, text("must")), text(` read the evidence closely. ${SECOND}`)))
    expect(run(tree)).toBe(
      `<p><span data-sentence="1">Debaters <em>must</em> read the evidence closely.</span> <span data-sentence="2">${SECOND}</span></p>`,
    )
  })

  it("splits a mark that straddles a sentence boundary into one mark per sentence, and keeps the space between them marked", () => {
    const tree = root(
      el("p", {}, el("mark", { className: ["debate-hl"] }, text(`${FIRST} ${SECOND}`)), text(" And a plain tail follows here.")),
    )
    const out = run(tree)
    expect(out).toBe(
      `<p><span data-sentence="1"><mark class="debate-hl">${FIRST}</mark></span><mark class="debate-hl"> </mark><span data-sentence="2"><mark class="debate-hl">${SECOND}</mark></span> <span data-sentence="3">And a plain tail follows here.</span></p>`,
    )
  })

  it("keeps MDX components, such as citation cards, whole and in one sentence", () => {
    const tree = root(el("p", {}, text("Ethics matter, as "), jsx("CitationCard", text("Smith et al. (2004)")), text(` argue in depth. ${SECOND}`)))
    const out = run(tree)
    expect(out).toContain("<CitationCard>Smith et al. (2004)</CitationCard>")
    expect(out.match(/<span data-sentence/g)).toHaveLength(2)
    expect(out).toMatch(/<span data-sentence="1">Ethics matter, as <CitationCard>Smith et al\. \(2004\)<\/CitationCard> argue in depth\.<\/span>/)
  })

  it("moves a boundary out of an element that has an id, so anchors stay unique and whole", () => {
    const tree = root(el("p", {}, el("span", { id: "anchor" }, text(`${FIRST} ${SECOND}`)), text(` ${THIRD}`)))
    const out = run(tree)
    expect(out.match(/id="anchor"/g)).toHaveLength(1)
    expect(out).toContain(`<span id="anchor">${FIRST} ${SECOND}</span>`)
  })

  it("never splits inline code", () => {
    const tree = root(el("p", {}, text("Run "), el("code", {}, text("a. b. c.")), text(` to see it work today. ${SECOND}`)))
    const out = run(tree)
    expect(out).toContain("<code>a. b. c.</code>")
    expect(out.match(/<code>/g)).toHaveLength(1)
  })

  it("treats a line break as a sentence break and keeps it", () => {
    const tree = root(el("p", {}, text("First line of the poem goes here"), el("br", {}), text("Second line of the poem goes here")))
    const out = run(tree)
    expect(out).toBe(
      '<p><span data-sentence="1">First line of the poem goes here</span><br><span data-sentence="2">Second line of the poem goes here</span></p>',
    )
  })

  it("leaves headings, summaries, code blocks and figures unwrapped", () => {
    const tree = root(
      el("h2", {}, text("A heading that reads like a sentence.")),
      el("details", {}, el("summary", {}, text("A citation line, 2004.")), el("p", {}, text(FIRST))),
      el("pre", {}, el("code", {}, text("const x = 1. Not prose at all."))),
      el("figure", {}, el("figcaption", {}, text("Figure 1: a caption."))),
    )
    const out = run(tree)
    expect(out).toContain("<h2>A heading that reads like a sentence.</h2>")
    expect(out).toContain("<summary>A citation line, 2004.</summary>")
    expect(out).toContain("<pre><code>const x = 1. Not prose at all.</code></pre>")
    expect(out).toContain("<figcaption>Figure 1: a caption.</figcaption>")
    expect(out.match(/data-sentence/g)).toHaveLength(1)
  })

  it("wraps text inside MDX flow components and keeps text nodes between blocks alone", () => {
    const card: Node = { type: "mdxJsxFlowElement", name: "Callout", children: [el("p", {}, text(FIRST))] }
    const tree = root(text("\n"), card, text("\n"))
    expect(run(tree)).toBe(`\n<Callout><p><span data-sentence="1">${FIRST}</span></p></Callout>\n`)
  })

  it("wraps only the inline content of a list item, not its nested list", () => {
    const tree = root(el("ul", {}, el("li", {}, text(FIRST), el("ul", {}, el("li", {}, text(SECOND))))))
    expect(run(tree)).toBe(
      `<ul><li><span data-sentence="1">${FIRST}</span><ul><li><span data-sentence="2">${SECOND}</span></li></ul></li></ul>`,
    )
  })

  it("does not touch runs with no words, or the developer docs", () => {
    expect(run(root(el("p", {}, text("— • —"))))).toBe("<p>— • —</p>")
    expect(run(root(el("p", {}, text(FIRST))), "/repo/packages/platform/debate-help-docs/dev-docs/api.mdx")).toBe(`<p>${FIRST}</p>`)
    expect(run(root(el("p", {}, text(FIRST))), "C:\\repo\\dev-docs\\api.mdx")).toBe(`<p>${FIRST}</p>`)
  })

  it("loses and duplicates no text, whatever the markup", () => {
    const children = [
      text("Start of a paragraph. "),
      el("strong", {}, text("Bold words here. More bold words follow. ")),
      el("a", { href: "/x" }, text("A link that ends a sentence. ")),
      el("mark", {}, text("Marked sentence number one. Marked sentence number two.")),
      text(" Trailing words that finish it all off."),
    ]
    const tree = root(el("p", {}, ...children))
    const before = textOf(tree)
    const out = run(tree)
    expect(textOf(tree)).toBe(before)
    expect(out).toContain('<a href="/x">')
    const numbers = [...out.matchAll(/data-sentence="(\d+)"/g)].map((match) => Number(match[1]))
    expect(numbers).toEqual(numbers.map((_, i) => i + 1))
  })
})
