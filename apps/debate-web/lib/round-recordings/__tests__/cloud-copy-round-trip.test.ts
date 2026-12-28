/**
 * @fileoverview A joined round recording saved on one device and opened on
 * another: the timer package's browser client against the real
 * `/api/round-recordings` routes and an in-memory bucket.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  deleteCloudRecording,
  findCloudRecording,
  listCloudRecordings,
  loadClipBlob,
  openCloudRecording,
  uploadRoundRecording,
} from "@debate-ai/timer/src/recorder/round-recording-cloud";
import type { RoundRecordingManifest } from "@debate-ai/timer/src/recorder/round-recording";

let signedInAs: string | null = "alex";
const objects = new Map<string, { value: ArrayBuffer; contentType?: string }>();
const bucket = {
  put: async (key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }) => {
    objects.set(key, { value, contentType: options?.httpMetadata?.contentType });
  },
  get: async (key: string) => {
    const object = objects.get(key);
    return object
      ? { body: new Response(object.value).body!, size: object.value.byteLength, httpMetadata: { contentType: object.contentType } }
      : null;
  },
  list: async ({ prefix }: { prefix: string }) => ({
    objects: [...objects].filter(([key]) => key.startsWith(prefix)).map(([key, { value }]) => ({
      key,
      size: value.byteLength,
      uploaded: new Date("2026-12-01T10:00:00Z"),
    })),
    truncated: false,
  }),
  delete: async (keys: string | string[]) => {
    for (const key of [keys].flat()) objects.delete(key);
  },
};

vi.mock("@/lib/auth/session", () => ({ getUserIdOrUnavailable: async () => signedInAs }));
vi.mock("@/lib/round-recordings/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/round-recordings/storage")>()),
  getRoundRecordingsBucket: () => bucket,
}));

const folder = await import("@/app/api/round-recordings/route");
const file = await import("@/app/api/round-recordings/file/route");

const MANIFEST: RoundRecordingManifest = {
  version: 1,
  roundId: "r1",
  createdAt: "2026-12-01T09:00:00Z",
  durationSeconds: 60,
  speeches: [{ key: "1AC", label: "1AC", start: 0, duration: 60 }],
  adjustedStarts: { "1AC": 3 },
  processing: { announcements: false, captions: true, moonshine: false },
  videos: [{ id: "c1", speechKey: "1AC", participant: "Ana", remoteKey: "round-recordings/alex/r1/video-1AC-Ana.webm" }],
};

beforeEach(() => {
  signedInAs = "alex";
  objects.clear();
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const request = new Request(`https://debate-ai.com${path}`, init);
    if (init?.method === "PUT") return folder.PUT(request);
    if (init?.method === "DELETE") return folder.DELETE(request);
    return path.startsWith("/api/round-recordings/file") ? file.GET(request) : folder.GET(request);
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("a round recording's cloud copy", () => {
  it("opens as it was saved: audio, captions, adjusted starts and clips", async () => {
    objects.set("round-recordings/alex/r1/video-1AC-Ana.webm", { value: new TextEncoder().encode("video").buffer as ArrayBuffer, contentType: "video/webm" });
    expect(await findCloudRecording("r1")).toBeNull();
    await uploadRoundRecording(MANIFEST, new Blob(["mp3"]), "WEBVTT");

    const cloud = await findCloudRecording("r1");
    expect(cloud).toMatchObject({ savedAt: "2026-12-01T10:00:00.000Z" });
    const opened = await openCloudRecording("r1", cloud!);
    expect(await opened.mp3.text()).toBe("mp3");
    expect(opened.vtt).toBe("WEBVTT");
    expect(opened.manifest).toMatchObject({ adjustedStarts: { "1AC": 3 }, videos: MANIFEST.videos, cloudCopy: true });
    expect(await (await loadClipBlob(opened.manifest.videos[0]))!.text()).toBe("video");
  });

  it("is listed, then gone everywhere once deleted, and can be saved again", async () => {
    objects.set("round-recordings/alex/r1/video-1AC-Ana.webm", { value: new TextEncoder().encode("video").buffer as ArrayBuffer });
    const saved = await uploadRoundRecording(MANIFEST, new Blob(["mp3"]), "WEBVTT");
    expect(await listCloudRecordings()).toMatchObject([{ roundId: "r1", title: null, clips: 1, complete: true }]);

    await deleteCloudRecording("r1");
    expect(objects.size).toBe(0);
    expect(await listCloudRecordings()).toEqual([]);
    expect(await findCloudRecording("r1")).toBeNull();

    // The device's manifest still names the deleted clip, which it has no copy of.
    const again = await uploadRoundRecording(saved, new Blob(["mp3"]), null);
    expect(again.videos).toEqual([]);
    expect((await openCloudRecording("r1", (await findCloudRecording("r1"))!)).manifest.videos).toEqual([]);
  });

  it("is not offered to another account or to a signed-out reader", async () => {
    await uploadRoundRecording(MANIFEST, new Blob(["mp3"]), null);
    const cloud = (await findCloudRecording("r1"))!;
    signedInAs = "sam";
    expect(await findCloudRecording("r1")).toBeNull();
    await expect(openCloudRecording("r1", cloud)).rejects.toThrow("Not found");
    signedInAs = null;
    expect(await findCloudRecording("r1")).toBeNull();
  });
});
