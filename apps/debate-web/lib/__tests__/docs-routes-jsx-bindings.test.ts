/**
 * @fileoverview Every JSX component a help-docs route or component renders
 * must be bound in its file: imported (as a value) or declared there.
 *
 * A merge once dropped `LLMCopyButton`'s import while keeping
 * `<LLMCopyButton />` in docs-page.tsx and dev-docs-page.tsx. Nothing at build
 * time catches that; the Server Components render throws a ReferenceError and
 * every /docs, /docs/dev and /journal page shows the route error screen
 * ("Minified React error #441" in production).
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { parseAst } from "vite"
import { describe, expect, it } from "vite-plus/test"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const HELP_DOCS = join(REPO_ROOT, "packages/platform/debate-help-docs")

type Node = { type: string; [key: string]: unknown }

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && typeof (value as Node).type === "string"

function* walk(node: unknown): Generator<Node> {
  if (Array.isArray(node)) {
    for (const child of node) yield* walk(child)
    return
  }
  if (!isNode(node)) return
  yield node
  for (const [key, value] of Object.entries(node)) {
    if (key !== "type" && typeof value === "object") yield* walk(value)
  }
}

/** Names a binding pattern (`x`, `{ a: b }`, `[c, ...d]`, `e = 1`) declares. */
function patternNames(pattern: unknown): string[] {
  if (!isNode(pattern)) return []
  switch (pattern.type) {
    case "Identifier":
      return [pattern.name as string]
    case "ObjectPattern":
      return (pattern.properties as Node[]).flatMap((p) =>
        patternNames(p.type === "RestElement" ? p.argument : p.value),
      )
    case "ArrayPattern":
      return (pattern.elements as unknown[]).flatMap(patternNames)
    case "AssignmentPattern":
      return patternNames(pattern.left)
    case "RestElement":
      return patternNames(pattern.argument)
    case "TSParameterProperty":
      return patternNames(pattern.parameter)
    default:
      return []
  }
}

/**
 * Every value name declared anywhere in the file. Scope is ignored: this
 * over-approximates, which is enough to catch a component with no binding.
 */
function declaredNames(ast: Node): Set<string> {
  const names = new Set<string>()
  for (const node of walk(ast)) {
    switch (node.type) {
      case "ImportDeclaration":
        if (node.importKind === "type") break
        for (const spec of node.specifiers as Node[]) {
          if (spec.importKind !== "type") names.add((spec.local as Node).name as string)
        }
        break
      case "VariableDeclarator":
        for (const name of patternNames(node.id)) names.add(name)
        break
      case "FunctionDeclaration":
      case "FunctionExpression":
      case "ArrowFunctionExpression":
        if (isNode(node.id)) names.add(node.id.name as string)
        for (const param of node.params as unknown[]) for (const name of patternNames(param)) names.add(name)
        break
      case "ClassDeclaration":
      case "ClassExpression":
        if (isNode(node.id)) names.add(node.id.name as string)
        break
      case "CatchClause":
        for (const name of patternNames(node.param)) names.add(name)
        break
    }
  }
  return names
}

/** The root identifier of each component (capitalised or `a.B`) JSX tag. */
function jsxComponentNames(ast: Node): Set<string> {
  const names = new Set<string>()
  for (const node of walk(ast)) {
    if (node.type !== "JSXOpeningElement") continue
    let name = node.name as Node
    if (name.type === "JSXIdentifier" && !/^[A-Z]/.test(name.name as string)) continue
    while (name.type === "JSXMemberExpression") name = name.object as Node
    if (name.type === "JSXIdentifier") names.add(name.name as string)
  }
  return names
}

/** Names a file renders as JSX components without binding them. */
function unboundJsxComponents(source: string): string[] {
  const ast = parseAst(source, { lang: "tsx" }) as unknown as Node
  const declared = declaredNames(ast)
  return [...jsxComponentNames(ast)].filter((name) => !declared.has(name)).sort()
}

const tsxFiles = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => join(dir, file))

const files = [...tsxFiles(join(HELP_DOCS, "routes")), ...tsxFiles(join(HELP_DOCS, "components"))]

describe("unboundJsxComponents", () => {
  it("flags a component that is rendered but not imported", () => {
    const source = `
      import { AskAIButton } from 'ask-ai-button'
      export function Page({ markdownUrl }: { markdownUrl: string }) {
        return <div><LLMCopyButton markdownUrl={markdownUrl} /><AskAIButton /></div>
      }`
    expect(unboundJsxComponents(source)).toEqual(["LLMCopyButton"])
  })

  it("accepts imported, destructured, local and member-expression components", () => {
    const source = `
      import Default, { Named as Renamed } from 'x'
      import * as NS from 'y'
      const Local = () => null
      function Wrapper({ Slot }: { Slot: any }) { return <Slot /> }
      export async function Page() {
        const { body: MDX } = await load()
        return <Default><Renamed /><NS.Item /><Local /><MDX /><Wrapper Slot={Local} /></Default>
      }`
    expect(unboundJsxComponents(source)).toEqual([])
  })

  it("does not count a type-only import as a binding", () => {
    const source = `
      import type { Foo } from 'x'
      import { type Bar } from 'y'
      export const Page = () => <><Foo /><Bar /></>`
    expect(unboundJsxComponents(source)).toEqual(["Bar", "Foo"])
  })
})

describe("help-docs routes and components", () => {
  it("finds the docs, dev docs and journal page routes", () => {
    const names = files.map((file) => relative(HELP_DOCS, file))
    expect(names).toEqual(
      expect.arrayContaining(["routes/docs-page.tsx", "routes/dev-docs-page.tsx", "routes/journal-page.tsx"]),
    )
  })

  it.each(files.map((file) => [relative(HELP_DOCS, file), file]))(
    "%s binds every JSX component it renders",
    (_name, file) => {
      expect(unboundJsxComponents(readFileSync(file, "utf8"))).toEqual([])
    },
  )
})
