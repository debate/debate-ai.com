/**
 * @fileoverview MP3 frame parsing on synthetic files: every MPEG version and
 * layer's header maths, the headers that must be rejected, ID3 tag skipping,
 * the Xing/Info header frame being left out, junk between frames, truncated
 * tails, and slicing a clip out by time.
 */

import { describe, expect, it } from "vite-plus/test";
import { id3v2Size, indexMp3Frames, readFrameHeader, sliceMp3 } from "../src/lib/mp3-frames";

const header = (b1: number, b2: number) => new Uint8Array([0xff, b1, b2, 0x00]);

/** MPEG-2.5 layer III, 8 kbps at 8 kHz: 72-byte frames of 576 samples (72 ms). */
const TINY_B1 = 0xe3;
const TINY_B2 = 0x18;
const TINY_LENGTH = 72;
const TINY_SECONDS = 576 / 8000;

function tinyFrame(fill = 0): Uint8Array {
  const frame = new Uint8Array(TINY_LENGTH).fill(fill);
  frame.set([0xff, TINY_B1, TINY_B2, 0x00]);
  return frame;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const tinyFile = (frames: number) => concat(...Array.from({ length: frames }, (_, i) => tinyFrame(i + 1)));

describe("readFrameHeader", () => {
  it("reads MPEG-1 layer III 128 kbps / 44.1 kHz as a 417-byte, 1152-sample frame", () => {
    expect(readFrameHeader(header(0xfb, 0x90), 0)).toEqual({
      version: 1,
      layer: 3,
      bitrateKbps: 128,
      sampleRate: 44100,
      length: 417,
      samples: 1152,
    });
  });

  it("adds the padding byte", () => {
    expect(readFrameHeader(header(0xfb, 0x92), 0)!.length).toBe(418);
  });

  it("reads MPEG-1 layer II", () => {
    expect(readFrameHeader(header(0xfd, 0x10), 0)).toMatchObject({ version: 1, layer: 2, bitrateKbps: 32, length: 104, samples: 1152 });
  });

  it("sizes layer I frames in 4-byte slots", () => {
    expect(readFrameHeader(header(0xff, 0x10), 0)).toMatchObject({ layer: 1, bitrateKbps: 32, length: 32, samples: 384 });
    expect(readFrameHeader(header(0xff, 0x12), 0)!.length).toBe(36);
  });

  it("reads MPEG-2 layer III with half the samples", () => {
    expect(readFrameHeader(header(0xf3, 0x80), 0)).toEqual({
      version: 2,
      layer: 3,
      bitrateKbps: 64,
      sampleRate: 22050,
      length: 208,
      samples: 576,
    });
  });

  it("reads MPEG-2 layer I and MPEG-2.5", () => {
    expect(readFrameHeader(header(0xf7, 0x10), 0)).toMatchObject({ version: 2, layer: 1, bitrateKbps: 32, samples: 384 });
    expect(readFrameHeader(header(TINY_B1, TINY_B2), 0)).toMatchObject({ version: 25, layer: 3, sampleRate: 8000, length: TINY_LENGTH });
  });

  it("reads at an offset into a larger buffer", () => {
    const bytes = concat(new Uint8Array(5), header(0xfb, 0x90));
    expect(readFrameHeader(bytes, 5)!.length).toBe(417);
    expect(readFrameHeader(bytes, 0)).toBeNull();
  });

  it.each([
    ["too few bytes for a header", new Uint8Array([0xff, 0xfb, 0x90])],
    ["no sync byte", new Uint8Array([0xfe, 0xfb, 0x90, 0])],
    ["an incomplete sync word", header(0xdb, 0x90)],
    ["the reserved MPEG version", header(0xeb, 0x90)],
    ["the reserved layer", header(0xf9, 0x90)],
    ["a free bitrate", header(0xfb, 0x00)],
    ["the invalid bitrate", header(0xfb, 0xf0)],
    ["the reserved sample rate", header(0xfb, 0x9c)],
  ])("rejects %s", (_name, bytes) => {
    expect(readFrameHeader(bytes, 0)).toBeNull();
  });
});

describe("id3v2Size", () => {
  const tag = (size: number, flags = 0) => {
    const bytes = new Uint8Array(10);
    bytes.set([0x49, 0x44, 0x33, 3, 0, flags, (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]);
    return bytes;
  };

  it("is 0 without a tag, or for a buffer too short to hold one", () => {
    expect(id3v2Size(tinyFile(1))).toBe(0);
    expect(id3v2Size(new Uint8Array([0x49, 0x44, 0x33]))).toBe(0);
  });

  it("is the 10-byte header plus the synchsafe size", () => {
    expect(id3v2Size(tag(0))).toBe(10);
    expect(id3v2Size(tag(300))).toBe(310);
    expect(id3v2Size(tag(2 ** 21 + 5))).toBe(10 + 2 ** 21 + 5);
  });

  it("counts the 10-byte footer when the footer flag is set", () => {
    expect(id3v2Size(tag(300, 0x10))).toBe(320);
  });
});

describe("indexMp3Frames", () => {
  it("indexes every frame with its offset, length and start time", () => {
    const index = indexMp3Frames(tinyFile(5));
    expect(index.count).toBe(5);
    expect(Array.from(index.offsets)).toEqual([0, 72, 144, 216, 288]);
    expect(Array.from(index.lengths)).toEqual([72, 72, 72, 72, 72]);
    expect(index.sampleRate).toBe(8000);
    expect(index.times[3]).toBeCloseTo(3 * TINY_SECONDS);
    expect(index.durationSeconds).toBeCloseTo(5 * TINY_SECONDS);
  });

  it("finds nothing in empty or non-MP3 bytes", () => {
    for (const bytes of [new Uint8Array(0), new Uint8Array(500).fill(7)]) {
      expect(indexMp3Frames(bytes)).toMatchObject({ count: 0, sampleRate: 0, durationSeconds: 0 });
    }
  });

  it("skips a leading ID3v2 tag, even one containing sync-like bytes", () => {
    const tag = new Uint8Array(30);
    tag.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 20]);
    tag.set([0xff, 0xfb, 0x90, 0x00], 12);
    const index = indexMp3Frames(concat(tag, tinyFile(3)));
    expect(index.count).toBe(3);
    expect(index.offsets[0]).toBe(30);
  });

  it("leaves out the Xing/Info header frame, which carries no audio", () => {
    const info = tinyFrame();
    info.set(new TextEncoder().encode("Info"), 20);
    const index = indexMp3Frames(concat(info, tinyFile(2)));
    expect(index.count).toBe(2);
    expect(index.offsets[0]).toBe(TINY_LENGTH);
    expect(index.durationSeconds).toBeCloseTo(2 * TINY_SECONDS);

    const vbri = tinyFrame();
    vbri.set(new TextEncoder().encode("VBRI"), 4);
    expect(indexMp3Frames(concat(vbri, tinyFile(1))).count).toBe(1);
  });

  it("keeps a frame that merely mentions Info once audio has started", () => {
    const later = tinyFrame();
    later.set(new TextEncoder().encode("Xing"), 20);
    expect(indexMp3Frames(concat(tinyFile(1), later, tinyFile(1))).count).toBe(3);
  });

  it("skips junk between frames, and does not trust a lone sync word", () => {
    const junk = new Uint8Array([1, 2, 3, 0xff, 0xfb, 0x90, 9, 9, 9]);
    const index = indexMp3Frames(concat(tinyFile(2), junk, tinyFile(8)));
    // The frame right before the junk is not followed by a valid frame, so it
    // is not trusted either; the lone 0xFFFB90 inside the junk is never taken.
    const resume = 144 + junk.length;
    expect(index.count).toBe(9);
    expect(Array.from(index.offsets.subarray(0, 3))).toEqual([0, resume, resume + 72]);
  });

  it("does not count a frame followed by a different format as a frame", () => {
    const other = new Uint8Array(417);
    other.set([0xff, 0xfb, 0x90, 0]);
    const index = indexMp3Frames(concat(tinyFile(2), other, tinyFile(1)));
    expect(Array.from(index.offsets)).toEqual([0, 144 + 417]);
  });

  it("drops a truncated last frame but keeps a complete final one", () => {
    expect(indexMp3Frames(concat(tinyFile(3), tinyFrame().subarray(0, 40))).count).toBe(3);
    expect(indexMp3Frames(tinyFile(1)).count).toBe(1);
  });

  it("grows its index past the initial capacity", () => {
    const index = indexMp3Frames(tinyFile(400));
    expect(index.count).toBe(400);
    expect(index.offsets[399]).toBe(399 * TINY_LENGTH);
    expect(index.times[399]).toBeCloseTo(399 * TINY_SECONDS);
  });
});

describe("sliceMp3", () => {
  const bytes = tinyFile(10);
  const index = indexMp3Frames(bytes);

  it("copies the frames from the first one starting at or after the start time up to the end time", () => {
    const clip = sliceMp3(bytes, index, 2 * TINY_SECONDS, 5 * TINY_SECONDS);
    expect(clip.length).toBe(3 * TINY_LENGTH);
    expect(clip[0]).toBe(0xff);
    expect(clip[4]).toBe(3);
    expect(indexMp3Frames(clip).count).toBe(3);
  });

  it("rounds a start between frames up to the next frame", () => {
    const clip = sliceMp3(bytes, index, 2 * TINY_SECONDS - 0.001, 4 * TINY_SECONDS);
    expect(clip.length).toBe(2 * TINY_LENGTH);
    expect(clip[4]).toBe(3);
  });

  it("clamps a negative start and an end past the file", () => {
    expect(sliceMp3(bytes, index, -5, 1000)).toEqual(bytes);
  });

  it("returns a copy, so the source can be released", () => {
    const clip = sliceMp3(bytes, index, 0, 1000);
    clip[0] = 0;
    expect(bytes[0]).toBe(0xff);
  });

  it("returns nothing for an empty or reversed range", () => {
    expect(sliceMp3(bytes, index, 3 * TINY_SECONDS, 3 * TINY_SECONDS).length).toBe(0);
    expect(sliceMp3(bytes, index, 5, 1).length).toBe(0);
    expect(sliceMp3(bytes, index, 1000, 2000).length).toBe(0);
  });
});
