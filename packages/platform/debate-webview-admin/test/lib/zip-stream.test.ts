/** @vitest-environment node */
/**
 * @fileoverview `zipSingleFileStream`: the archive it streams out (checked
 * against a real Deflate inflate and CRC), a failing source, a client that
 * cancels mid-download, and the 4 GiB entry cap.
 */
import { inflateRawSync } from "node:zlib"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { crc32 } from "../../src/lib/seven-zip"
import { zipSingleFileStream } from "../../src/lib/zip"

const sourceOf = (...chunks: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })

async function collect(stream: ReadableStream<Uint8Array>) {
  const parts: Uint8Array[] = []
  const reader = stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
  }
  return parts
}

const join = (parts: Uint8Array[]) => Buffer.concat(parts)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("zipSingleFileStream", () => {
  it("streams a header, the deflated bytes, a descriptor and the directory", async () => {
    const text = new TextEncoder().encode("hello zip ".repeat(500))
    const modified = new Date(2024, 0, 2, 3, 4, 6)
    const parts = await collect(zipSingleFileStream("dump.sql", sourceOf(text.slice(0, 1000), text.slice(1000)), modified))
    const zip = join(parts)

    const nameLength = "dump.sql".length
    expect(zip.readUInt32LE(0)).toBe(0x04034b50)
    const dataStart = 30 + nameLength
    const descriptorAt = zip.indexOf(Buffer.from([0x50, 0x4b, 0x07, 0x08]), dataStart)
    const packed = zip.subarray(dataStart, descriptorAt)
    expect(Buffer.from(inflateRawSync(packed)).equals(Buffer.from(text))).toBe(true)

    expect(zip.readUInt32LE(descriptorAt + 4)).toBe(crc32(text))
    expect(zip.readUInt32LE(descriptorAt + 8)).toBe(packed.length)
    expect(zip.readUInt32LE(descriptorAt + 12)).toBe(text.length)

    const directoryAt = descriptorAt + 16
    expect(zip.readUInt32LE(directoryAt)).toBe(0x02014b50)
    expect(zip.readUInt32LE(directoryAt + 42)).toBe(0)
    const endAt = zip.length - 22
    expect(zip.readUInt32LE(endAt)).toBe(0x06054b50)
    expect(zip.readUInt32LE(endAt + 16)).toBe(directoryAt)
  })

  it("archives an empty source", async () => {
    const zip = join(await collect(zipSingleFileStream("empty.sql", sourceOf())))
    expect(zip.readUInt32LE(0)).toBe(0x04034b50)
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50)
  })

  it("errors the output stream when the source fails", async () => {
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("partial"))
        controller.error(new Error("database went away"))
      },
    })
    await expect(collect(zipSingleFileStream("x.sql", source))).rejects.toThrow("database went away")
  })

  it("stops reading the source when the client cancels", async () => {
    let cancelled = false
    let pulls = 0
    const source = new ReadableStream<Uint8Array>({
      async pull(controller) {
        pulls++
        await new Promise((resolve) => setTimeout(resolve, 0))
        controller.enqueue(new Uint8Array(64 * 1024).map((_, i) => (i * 31 + pulls) & 0xff))
      },
      cancel() {
        cancelled = true
      },
    })
    const reader = zipSingleFileStream("big.sql", source).getReader()
    await reader.read()
    await reader.read()
    await reader.cancel()
    expect(cancelled).toBe(true)
  })

  it("refuses an entry larger than a ZIP without Zip64 can hold", async () => {
    class OversizedCompression {
      writable = new WritableStream({ write() {}, close() {} })
      readable = new ReadableStream({
        start(controller) {
          controller.enqueue({ byteLength: 0x100000000 })
          controller.close()
        },
      })
    }
    vi.stubGlobal("CompressionStream", OversizedCompression)
    await expect(collect(zipSingleFileStream("huge.sql", sourceOf(new Uint8Array([1]))))).rejects.toThrow(
      "Backup is too large for a ZIP archive",
    )
  })
})
