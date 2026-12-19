/**
 * @fileoverview The byte-level edges of `remote-zip`: central-directory
 * parsing (ZIP64 fields, name encodings, corrupt records), the failure modes of
 * `openRemoteZip`, and the per-entry errors `readRemoteZipEntries` reports.
 * Archives here are assembled by hand so each field is exactly what the test
 * says it is.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import {
  RemoteZipEntryError,
  openRemoteZip,
  parseCentralDirectory,
  readRemoteZipEntries,
  type RemoteZipEntry,
} from "../../src/caselist/remote-zip";

const URL_ = "https://bucket.example/archive.zip";
const utf8 = (text: string) => new TextEncoder().encode(text);

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A little-endian writer over a fixed-size buffer. */
function record(size: number, fill: (view: DataView) => void): Uint8Array {
  const bytes = new Uint8Array(size);
  fill(new DataView(bytes.buffer));
  return bytes;
}

function u64(view: DataView, offset: number, value: number) {
  view.setUint32(offset, value % 2 ** 32, true);
  view.setUint32(offset + 4, Math.floor(value / 2 ** 32), true);
}

interface CentralFields {
  name?: Uint8Array | string;
  flags?: number;
  method?: number;
  compressedSize?: number;
  uncompressedSize?: number;
  offset?: number;
  extra?: Uint8Array;
  comment?: Uint8Array;
  signature?: number;
}

function centralRecord(fields: CentralFields): Uint8Array {
  const name = typeof fields.name === "string" ? utf8(fields.name) : (fields.name ?? utf8("a.txt"));
  const extra = fields.extra ?? new Uint8Array(0);
  const comment = fields.comment ?? new Uint8Array(0);
  const header = record(46, (view) => {
    view.setUint32(0, fields.signature ?? 0x02014b50, true);
    view.setUint16(8, fields.flags ?? 0, true);
    view.setUint16(10, fields.method ?? 0, true);
    view.setUint32(20, fields.compressedSize ?? 0, true);
    view.setUint32(24, fields.uncompressedSize ?? 0, true);
    view.setUint16(28, name.length, true);
    view.setUint16(30, extra.length, true);
    view.setUint16(32, comment.length, true);
    view.setUint32(42, fields.offset ?? 0, true);
  });
  return concat(header, name, extra, comment);
}

function extraField(id: number, payload: Uint8Array): Uint8Array {
  return concat(
    record(4, (view) => {
      view.setUint16(0, id, true);
      view.setUint16(2, payload.length, true);
    }),
    payload,
  );
}

function zip64Payload(values: number[]): Uint8Array {
  return record(values.length * 8, (view) => values.forEach((value, index) => u64(view, index * 8, value)));
}

function localHeader(name: string, data: Uint8Array, signature = 0x04034b50): Uint8Array {
  const nameBytes = utf8(name);
  const header = record(30, (view) => {
    view.setUint32(0, signature, true);
    view.setUint32(18, data.length, true);
    view.setUint32(22, data.length, true);
    view.setUint16(26, nameBytes.length, true);
  });
  return concat(header, nameBytes, data);
}

function eocd(entryCount: number, centralSize: number, centralOffset: number): Uint8Array {
  return record(22, (view) => {
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(8, entryCount, true);
    view.setUint16(10, entryCount, true);
    view.setUint32(12, centralSize, true);
    view.setUint32(16, centralOffset, true);
  });
}

interface BuiltEntry {
  name: string;
  data?: Uint8Array;
  method?: number;
  flags?: number;
  compressedSize?: number;
  localSignature?: number;
}

/** Stored (or fake-method) entries laid out back to back, then a central directory and EOCD. */
function buildZip(entries: BuiltEntry[]) {
  const parts: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [];
  for (const entry of entries) {
    const data = entry.data ?? utf8(entry.name);
    const local = localHeader(entry.name, data, entry.localSignature);
    offsets.push(offset);
    centrals.push(
      centralRecord({
        name: entry.name,
        flags: entry.flags,
        method: entry.method ?? 0,
        compressedSize: entry.compressedSize ?? data.length,
        uncompressedSize: data.length,
        offset,
      }),
    );
    parts.push(local);
    offset += local.length;
  }
  const central = concat(...centrals);
  const bytes = concat(...parts, central, eocd(entries.length, central.length, offset));
  return { bytes, centralOffset: offset, centralSize: central.length, offsets };
}

interface ServerOptions {
  headStatus?: number;
  contentLength?: string | null;
  rangeStatus?: number;
  shortBy?: number;
}

function server(bytes: Uint8Array, options: ServerOptions = {}) {
  const ranges: string[] = [];
  const fetchImpl = vi.fn(async (_url: string, init: RequestInit = {}) => {
    if (init.method === "HEAD") {
      if (options.headStatus && options.headStatus !== 200) {
        return new Response(null, { status: options.headStatus, statusText: "Forbidden" });
      }
      const length = options.contentLength === undefined ? String(bytes.length) : options.contentLength;
      return new Response(null, { status: 200, headers: length === null ? {} : { "content-length": length } });
    }
    const range = new Headers(init.headers).get("range")!;
    ranges.push(range);
    const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(range)!;
    if (options.rangeStatus) return new Response("denied", { status: options.rangeStatus, statusText: "Denied" });
    const body = bytes.slice(Number(start), Number(end) + 1 - (options.shortBy ?? 0));
    return new Response(body, { status: 206 });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
  return { fetchImpl, ranges };
}

describe("parseCentralDirectory", () => {
  it("reads sizes, offsets, method, flags and folders", () => {
    const entries = parseCentralDirectory(
      concat(
        centralRecord({ name: "dir/", offset: 0 }),
        centralRecord({ name: "dir/a.txt", method: 8, flags: 0x1, compressedSize: 12, uncompressedSize: 30, offset: 77 }),
      ),
    );
    expect(entries).toEqual([
      { name: "dir/", dir: true, method: 0, flags: 0, compressedSize: 0, uncompressedSize: 0, offset: 0 },
      { name: "dir/a.txt", dir: false, method: 8, flags: 1, compressedSize: 12, uncompressedSize: 30, offset: 77 },
    ]);
  });

  it("skips each record's extra field and comment to find the next", () => {
    const entries = parseCentralDirectory(
      concat(
        centralRecord({ name: "one", extra: extraField(0x5455, new Uint8Array(5)), comment: utf8("note") }),
        centralRecord({ name: "two", offset: 9 }),
      ),
    );
    expect(entries.map((entry) => [entry.name, entry.offset])).toEqual([
      ["one", 0],
      ["two", 9],
    ]);
  });

  it("decodes names as UTF-8 when flagged or valid, Latin-1 otherwise", () => {
    const latin1 = new Uint8Array([0x63, 0x61, 0x66, 0xe9]);
    const entries = parseCentralDirectory(
      concat(
        centralRecord({ name: "café", flags: 0x800 }),
        centralRecord({ name: "naïve" }),
        centralRecord({ name: latin1 }),
      ),
    );
    expect(entries.map((entry) => entry.name)).toEqual(["café", "naïve", "café"]);
  });

  it("takes saturated sizes and offset from the ZIP64 extra field, in order", () => {
    const [entry] = parseCentralDirectory(
      centralRecord({
        compressedSize: 0xffffffff,
        uncompressedSize: 0xffffffff,
        offset: 0xffffffff,
        extra: concat(
          extraField(0x5455, new Uint8Array(3)),
          extraField(0x0001, zip64Payload([6_000_000_000, 5_000_000_000, 4_400_000_000])),
        ),
      }),
    );
    expect(entry).toMatchObject({
      uncompressedSize: 6_000_000_000,
      compressedSize: 5_000_000_000,
      offset: 4_400_000_000,
    });
  });

  it("reads only the ZIP64 fields that were saturated", () => {
    const [entry] = parseCentralDirectory(
      centralRecord({
        compressedSize: 10,
        uncompressedSize: 20,
        offset: 0xffffffff,
        extra: extraField(0x0001, zip64Payload([4_300_000_000])),
      }),
    );
    expect(entry).toMatchObject({ compressedSize: 10, uncompressedSize: 20, offset: 4_300_000_000 });
  });

  it("reports the byte where a record's signature is wrong", () => {
    const first = centralRecord({ name: "ok" });
    const bytes = concat(first, centralRecord({ name: "bad", signature: 0xdeadbeef }));
    expect(() => parseCentralDirectory(bytes)).toThrow(`corrupt at byte ${first.length}`);
  });

  it("returns nothing for an empty or too-short directory", () => {
    expect(parseCentralDirectory(new Uint8Array(0))).toEqual([]);
    expect(parseCentralDirectory(new Uint8Array(45))).toEqual([]);
  });
});

describe("openRemoteZip failures and layouts", () => {
  it("opens an empty archive", async () => {
    const bytes = eocd(0, 0, 0);
    const zip = await openRemoteZip(URL_, { fetchImpl: server(bytes).fetchImpl });
    expect(zip.entries).toEqual([]);
    expect(zip.size).toBe(22);
  });

  it("reports a failed HEAD with its status", async () => {
    const { fetchImpl } = server(eocd(0, 0, 0), { headStatus: 403 });
    await expect(openRemoteZip(URL_, { fetchImpl })).rejects.toThrow(`Checking ${URL_} failed: HTTP 403 Forbidden`);
  });

  it("refuses a missing, garbled or implausibly small Content-Length", async () => {
    for (const contentLength of [null, "abc", "21"]) {
      const { fetchImpl } = server(eocd(0, 0, 0), { contentLength });
      await expect(openRemoteZip(URL_, { fetchImpl })).rejects.toThrow(/did not report its size/);
    }
  });

  it("names the byte range when the server rejects a request", async () => {
    const bytes = buildZip([{ name: "a.txt" }]).bytes;
    const { fetchImpl } = server(bytes, { rangeStatus: 416 });
    await expect(openRemoteZip(URL_, { fetchImpl })).rejects.toThrow(
      `Reading bytes 0-${bytes.length - 1} of ${URL_} failed: HTTP 416 Denied`,
    );
  });

  it("rejects a range answered with fewer bytes than asked for", async () => {
    const bytes = buildZip([{ name: "a.txt" }]).bytes;
    const { fetchImpl } = server(bytes, { shortBy: 3 });
    await expect(openRemoteZip(URL_, { fetchImpl })).rejects.toThrow(
      `returned ${bytes.length - 3} bytes instead of ${bytes.length}`,
    );
  });

  it("rejects a directory whose entry count disagrees with the trailer", async () => {
    const built = buildZip([{ name: "a.txt" }, { name: "b.txt" }]);
    const bytes = built.bytes.slice();
    new DataView(bytes.buffer).setUint16(bytes.length - 22 + 10, 5, true);
    await expect(openRemoteZip(URL_, { fetchImpl: server(bytes).fetchImpl })).rejects.toThrow(
      "lists 5 entries but its central directory holds 2",
    );
  });

  it("finds the central directory with one extra request when it is longer than the tail", async () => {
    const entries = Array.from({ length: 1500 }, (_, index) => ({
      name: `${"d".repeat(60)}/${String(index).padStart(5, "0")}.txt`,
      data: new Uint8Array(0),
    }));
    const built = buildZip(entries);
    expect(built.centralSize).toBeGreaterThan(65_558);
    const { fetchImpl, ranges } = server(built.bytes);

    const zip = await openRemoteZip(URL_, { fetchImpl });

    expect(zip.entries).toHaveLength(1500);
    expect(zip.centralDirectoryOffset).toBe(built.centralOffset);
    expect(ranges).toEqual([
      `bytes=${built.bytes.length - (22 + 0xffff)}-${built.bytes.length - 1}`,
      `bytes=${built.centralOffset}-${built.centralOffset + built.centralSize - 1}`,
    ]);
  });

  describe("ZIP64", () => {
    function zip64Archive(corruptRecord = false) {
      const built = buildZip([{ name: "a.txt" }, { name: "b.txt" }]);
      const zip64Offset = built.bytes.length - 22;
      const zip64Record = record(56, (view) => {
        view.setUint32(0, corruptRecord ? 0 : 0x06064b50, true);
        u64(view, 32, 2);
        u64(view, 40, built.centralSize);
        u64(view, 48, built.centralOffset);
      });
      const locator = record(20, (view) => {
        view.setUint32(0, 0x07064b50, true);
        u64(view, 8, zip64Offset);
      });
      // The classic trailer is saturated, so only the ZIP64 record knows the real values.
      const classic = eocd(0xffff, 0xffffffff, 0xffffffff);
      const bytes = concat(built.bytes.subarray(0, zip64Offset), zip64Record, locator, classic);
      return { bytes, built };
    }

    it("takes entry count, size and offset from the ZIP64 record", async () => {
      const { bytes, built } = zip64Archive();
      const zip = await openRemoteZip(URL_, { fetchImpl: server(bytes).fetchImpl });
      expect(zip.entries.map((entry) => entry.name)).toEqual(["a.txt", "b.txt"]);
      expect(zip.centralDirectoryOffset).toBe(built.centralOffset);
    });

    it("rejects a ZIP64 record without the right signature", async () => {
      const { bytes } = zip64Archive(true);
      await expect(openRemoteZip(URL_, { fetchImpl: server(bytes).fetchImpl })).rejects.toThrow(
        /corrupt ZIP64 end-of-central-directory record/,
      );
    });
  });
});

describe("readRemoteZipEntries", () => {
  async function open(entries: BuiltEntry[]) {
    const built = buildZip(entries);
    const s = server(built.bytes);
    const zip = await openRemoteZip(URL_, { fetchImpl: s.fetchImpl });
    return { zip, ...s, built };
  }

  async function collect(
    { zip, fetchImpl }: Pick<Awaited<ReturnType<typeof open>>, "zip" | "fetchImpl">,
    wanted: readonly RemoteZipEntry[],
    options: Parameters<typeof readRemoteZipEntries>[3] = {},
  ) {
    const seen: Array<[string, string | Error]> = [];
    await readRemoteZipEntries(
      zip,
      wanted,
      (entry, result) => {
        seen.push([entry.name, "bytes" in result ? new TextDecoder().decode(result.bytes) : result.error]);
      },
      { fetchImpl, ...options },
    );
    return seen;
  }

  it("hands over wanted entries in archive order and ignores the rest", async () => {
    const opened = await open([{ name: "a" }, { name: "b" }, { name: "c" }]);
    const [a, b, c] = opened.zip.entries;
    expect(await collect(opened, [c!, a!])).toEqual([
      ["a", "a"],
      ["c", "c"],
    ]);
    expect(b).toBeDefined();
  });

  it("reports encrypted, unsupported and damaged entries without ending the walk", async () => {
    const opened = await open([
      { name: "locked", flags: 0x1 },
      { name: "exotic", method: 12 },
      { name: "badheader", localSignature: 0x12345678 },
      { name: "short", compressedSize: 500 },
      { name: "fine" },
    ]);

    const seen = await collect(opened, opened.zip.entries);

    const errorFor = (name: string) => seen.find(([entry]) => entry === name)![1] as RemoteZipEntryError;
    expect(errorFor("locked")).toMatchObject({ code: "encrypted", name: "RemoteZipEntryError" });
    expect(errorFor("locked").message).toBe("locked is encrypted.");
    expect(errorFor("exotic")).toMatchObject({ code: "unsupported-compression" });
    expect(errorFor("exotic").message).toContain("method 12");
    expect(errorFor("badheader")).toMatchObject({ code: "corrupt" });
    expect(errorFor("badheader").message).toContain("corrupt local header");
    expect(errorFor("short")).toMatchObject({ code: "corrupt" });
    expect(errorFor("short").message).toContain("truncated");
    expect(seen.at(-1)).toEqual(["fine", "fine"]);
  });

  it("reports deflate data that will not inflate as corrupt", async () => {
    const opened = await open([{ name: "junk", method: 8, data: new Uint8Array(40).fill(0xff) }]);
    const [[, result]] = await collect(opened, opened.zip.entries);
    expect(result).toBeInstanceOf(RemoteZipEntryError);
    expect(result).toMatchObject({ code: "corrupt" });
    expect((result as Error).message).toContain("junk could not be decompressed");
  });

  it("reports progress after each request, ending at the bytes of the wanted spans", async () => {
    const opened = await open([{ name: "aa" }, { name: "bb" }, { name: "cc" }]);
    const { built } = opened;
    const onProgress = vi.fn();

    await collect(opened, opened.zip.entries, { chunkBytes: 1, onProgress });

    const total = built.centralOffset;
    expect(onProgress).toHaveBeenCalledTimes(3);
    expect(onProgress.mock.calls[0]![0]).toEqual({ bytesRead: built.offsets[1]!, bytesTotal: total });
    expect(onProgress.mock.calls[2]![0]).toEqual({ bytesRead: total, bytesTotal: total });
  });

  it("makes no request at all once the signal is aborted", async () => {
    const opened = await open([{ name: "a" }]);
    const { fetchImpl } = opened;
    fetchImpl.mockClear();
    const controller = new AbortController();
    controller.abort();

    expect(await collect(opened, opened.zip.entries, { signal: controller.signal })).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("stops when the signal is aborted between requests", async () => {
    const { zip, fetchImpl } = await open([{ name: "a" }, { name: "b" }, { name: "c" }]);
    const controller = new AbortController();
    const seen: string[] = [];
    await readRemoteZipEntries(
      zip,
      zip.entries,
      (entry) => {
        seen.push(entry.name);
        controller.abort();
      },
      { fetchImpl, chunkBytes: 1, signal: controller.signal },
    );
    expect(seen).toEqual(["a"]);
  });

  it("ends the walk with the error when a request fails", async () => {
    const { zip, built } = await open([{ name: "a" }, { name: "b" }]);
    const failing = server(built.bytes, { rangeStatus: 500 }).fetchImpl;
    await expect(readRemoteZipEntries(zip, zip.entries, () => {}, { fetchImpl: failing })).rejects.toThrow(
      /failed: HTTP 500/,
    );
  });
});
