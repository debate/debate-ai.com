/**
 * `GET /api/auth/get-session` must not probe schema on the request path.
 * Those `PRAGMA table_info` / `sqlite_master` reads belong to migrate time
 * (`migrations/0001_auth_schema.sql`).
 */
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { describe, expect, it, vi } from "vite-plus/test"

import * as schema from "../../database/schema"
import { applySchema } from "../../database/__tests__/schema-sql"

const sent: string[] = []

vi.mock("@/lib/database/context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/database/context")>()
  return {
    ...actual,
    getDBFromContext: vi.fn(),
  }
})

import { getDBFromContext } from "@/lib/database/context"
import { getAuth } from "../index"

describe("getAuth request path", () => {
  it("does not send PRAGMA table_info or sqlite_master when building auth", async () => {
    const client = createClient({ url: ":memory:" })
    await applySchema(client)
    const execute = client.execute.bind(client)
    client.execute = ((statement: string | { sql: string }) => {
      sent.push(typeof statement === "string" ? statement : statement.sql)
      return execute(statement as never)
    }) as typeof client.execute
    vi.mocked(getDBFromContext).mockResolvedValue(drizzle(client, { schema }) as never)

    await getAuth()

    expect(sent.filter((statement) => /PRAGMA\s+table_info|sqlite_master/i.test(statement))).toEqual([])
  })
})
