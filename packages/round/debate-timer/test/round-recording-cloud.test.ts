// @vitest-environment jsdom
/**
 * @fileoverview Tests for the recorder's IndexedDB media store (with and
 * without IndexedDB, clip indexing and replacement, the record-video
 * setting) and for uploading a joined round recording to R2.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RoundRecordingManifest } from "../src/recorder/round-recording";
import { createFakeIndexedDb, type FakeIndexedDb } from "./helpers/fake-indexeddb";

type MediaStore = typeof import("../src/recorder/media-store");
type Cloud = typeof import("../src/recorder/round-recording-cloud");

let fake: FakeIndexedDb;
let store: MediaStore;
let cloud: Cloud;

/** Fresh modules, so the media store re-opens its (module-cached) database. */
async function load(withIndexedDb = true) {
  vi.resetModules();
  fake = createFakeIndexedDb();
  if (withIndexedDb) vi.stubGlobal("indexedDB", fake.factory);
  else vi.stubGlobal("indexedDB", undefined);
  store = await import("../src/recorder/media-store");
  cloud = await import("../src/recorder/round-recording-cloud");
}

function manifest(keys: string[]): RoundRecordingManifest {
  return {
    version: 1,
    roundId: "round 1",
    createdAt: "2026-01-01T00:00:00.000Z",
    durationSeconds: 60,
    speeches: keys.map((key, index) => ({ key, start: index * 30, duration: 30 }) as RoundRecordingManifest["speeches"][number]),
    processing: { announcements: false, captions: true, moonshine: false },
    videos: [],
  };
}

beforeEach(async () => {
  localStorage.clear();
  await load();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("media store", () => {
  it("puts, gets and deletes blobs by key", async () => {
    await store.putMedia(store.roundAudioKey("r1"), "mp3-bytes");
    expect(await store.getMedia<string>("round-audio:r1")).toBe("mp3-bytes");
    expect(store.roundCaptionsKey("r1")).toBe("round-captions:r1");
    await store.deleteMedia("round-audio:r1");
    expect(await store.getMedia("round-audio:r1")).toBeNull();
  });

  it("resolves to null when a request fails", async () => {
    await store.putMedia("k", "v");
    fake.failNext();
    expect(await store.getMedia("k")).toBeNull();
  });

  it("resolves to null without IndexedDB", async () => {
    await load(false);
    expect(await store.putMedia("k", "v")).toBeNull();
    expect(await store.getMedia("k")).toBeNull();
  });

  it("indexes clips and replaces a participant's earlier clip for a speech", async () => {
    const saved = vi.fn();
    window.addEventListener(store.VIDEO_CLIP_SAVED_EVENT, saved);
    const first = await store.saveClip("1AC", "alice", new Blob(["a"]));
    await store.saveClip("1AC", "bob", new Blob(["b"]));
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 1000);
    const replacement = await store.saveClip("1AC", "alice", new Blob(["c"]));

    const clips = store.listClips();
    expect(clips.map((clip) => clip.participant)).toEqual(["bob", "alice"]);
    expect(clips[1].id).toBe(replacement.id);
    expect(await store.getMedia(store.clipKey(first.id))).toBeNull();
    expect(saved).toHaveBeenCalledTimes(3);
    window.removeEventListener(store.VIDEO_CLIP_SAVED_EVENT, saved);
  });

  it("ignores a corrupt or malformed clip index", () => {
    localStorage.setItem("debate-video-clips", "{nope");
    expect(store.listClips()).toEqual([]);
    localStorage.setItem("debate-video-clips", JSON.stringify([{ id: 1 }, null, { id: "a", speechKey: "1AC" }]));
    expect(store.listClips()).toEqual([{ id: "a", speechKey: "1AC" }]);
    localStorage.setItem("debate-video-clips", JSON.stringify({}));
    expect(store.listClips()).toEqual([]);
  });

  it("reads and writes the record-video setting", () => {
    const changed = vi.fn();
    window.addEventListener(store.RECORD_VIDEO_EVENT, changed);
    expect(store.readRecordVideo()).toBe(false);
    store.writeRecordVideo(true);
    expect(store.readRecordVideo()).toBe(true);
    store.writeRecordVideo(false);
    expect(store.readRecordVideo()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
    window.removeEventListener(store.RECORD_VIDEO_EVENT, changed);
  });
});

describe("round recording upload", () => {
  it("sanitizes file names and builds file links", () => {
    expect(cloud.safeFileName("video 1AC/alice?.webm")).toBe("video-1AC-alice-.webm");
    expect(cloud.safeFileName("///")).toBe("file");
    expect(cloud.safeFileName("x".repeat(200))).toHaveLength(120);
    expect(cloud.roundFileUrl("rounds/a b.mp3")).toBe("/api/round-recordings/file?key=rounds%2Fa%20b.mp3");
  });

  it("uploads one file and surfaces server errors", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ key: "u/r/round.mp3" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await cloud.uploadRoundFile("round 1", "round.mp3", "x", "audio/mpeg")).toBe("u/r/round.mp3");
    expect(fetchMock).toHaveBeenCalledWith("/api/round-recordings?roundId=round%201&name=round.mp3", {
      method: "PUT",
      headers: { "Content-Type": "audio/mpeg" },
      body: "x",
    });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "Too large" }), { status: 413 }));
    await expect(cloud.uploadRoundFile("r", "a", "x", "text/plain")).rejects.toThrow("Too large");
    fetchMock.mockResolvedValueOnce(new Response("not json", { status: 500 }));
    await expect(cloud.uploadRoundFile("r", "a", "x", "text/plain")).rejects.toThrow("Upload failed (500).");
  });

  it("uploads the audio, captions, this round's clips and the manifest", async () => {
    await store.saveClip("1AC", "alice", new Blob(["video"], { type: "video/webm" }));
    await store.saveClip("other-round", "alice", new Blob(["skip"]));
    const missing = await store.saveClip("1NC", "bob", new Blob(["gone"]));
    await store.deleteMedia(store.clipKey(missing.id));

    const names: string[] = [];
    const bodies: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        const name = new URL(url, "https://site.test").searchParams.get("name")!;
        names.push(name);
        bodies[name] = init.body;
        return new Response(JSON.stringify({ key: `k/${name}` }), { status: 200 });
      }),
    );
    const progress: number[] = [];
    const result = await cloud.uploadRoundRecording(manifest(["1AC", "1NC"]), new Blob(["mp3"]), "WEBVTT", (f) => progress.push(f));

    expect(names).toEqual(["round.mp3", "captions.vtt", "video-1AC-alice.webm", "manifest.json"]);
    expect(progress).toEqual([0.2, 0.4, 0.6, 0.8, 1]);
    expect(result.remote).toEqual({ audio: "k/round.mp3", captions: "k/captions.vtt", manifest: "k/manifest.json" });
    expect(result.videos).toEqual([expect.objectContaining({ speechKey: "1AC", participant: "alice", remoteKey: "k/video-1AC-alice.webm" })]);
    expect(JSON.parse(bodies["manifest.json"] as string).remote).toEqual({ audio: "k/round.mp3", captions: "k/captions.vtt" });
  });

  it("never uploads a clip recorded in another round", async () => {
    const m = manifest(["1AC"]);
    await store.saveClip("1AC", "bob", new Blob(["this round"]), m.roundId);
    await store.saveClip("1AC", "zed", new Blob(["another round"]), "another-round");
    const names: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const name = new URL(url, "https://site.test").searchParams.get("name")!;
        names.push(name);
        return new Response(JSON.stringify({ key: `k/${name}` }), { status: 200 });
      }),
    );
    const result = await cloud.uploadRoundRecording(m, new Blob(["mp3"]), null);
    expect(names).toEqual(["round.mp3", "video-1AC-bob.webm", "manifest.json"]);
    expect(result.videos.map((clip) => clip.participant)).toEqual(["bob"]);
  });

  it("skips captions when there are none", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ key: "k" }), { status: 200 })));
    const result = await cloud.uploadRoundRecording(manifest(["1AC"]), new Blob(["mp3"]), null);
    expect(result.remote).toEqual({ audio: "k", captions: undefined, manifest: "k" });
    expect(result.videos).toEqual([]);
  });
});

describe("opening a cloud copy", () => {
  const file = (name: string) => ({ key: `u/r/${name}`, name, size: 3, uploaded: "2026-12-01T10:00:00.000Z" });
  const CLOUD = { audioKey: "u/r/round.mp3", manifestKey: "u/r/manifest.json", savedAt: "2026-12-01T10:00:00.000Z" };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  /** Serves files by key; a missing key is a 404. */
  function serve(files: Record<string, string>) {
    const mock = vi.fn(async (url: string) => {
      const key = new URL(url, "https://site.test").searchParams.get("key") ?? "";
      return key in files ? new Response(files[key]) : json({ error: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", mock);
    return mock;
  }

  it("finds a finished save only", async () => {
    const fetchMock = vi.fn(async () => json({ files: [file("manifest.json"), file("round.mp3")] }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await cloud.findCloudRecording("round 1")).toEqual(CLOUD);
    expect(fetchMock).toHaveBeenCalledWith("/api/round-recordings?roundId=round%201", { cache: "no-store" });
    // The manifest goes up last: without it the save never finished.
    fetchMock.mockResolvedValueOnce(json({ files: [file("round.mp3")] }));
    expect(await cloud.findCloudRecording("r")).toBeNull();
  });

  it("tells none from couldn't check", async () => {
    const fetchMock = vi.fn(async () => json({ error: "Sign in" }, 401));
    vi.stubGlobal("fetch", fetchMock);
    expect(await cloud.findCloudRecording("r")).toBeNull();
    fetchMock.mockResolvedValueOnce(json({ error: "Invalid round id." }, 400));
    expect(await cloud.findCloudRecording("r")).toBeNull();
    fetchMock.mockResolvedValueOnce(json({ error: "The server is busy." }, 503));
    await expect(cloud.findCloudRecording("r")).rejects.toThrow("The server is busy.");
    fetchMock.mockResolvedValueOnce(new Response("<html>"));
    await expect(cloud.findCloudRecording("r")).rejects.toThrow("Could not check the cloud.");
  });

  it("downloads the manifest, the captions it names and the MP3", async () => {
    const saved = { ...manifest(["1AC"]), adjustedStarts: { "1AC": 4 }, remote: { audio: "u/r/round.mp3", captions: "u/r/captions.vtt" } };
    serve({ "u/r/manifest.json": JSON.stringify(saved), "u/r/captions.vtt": "WEBVTT", "u/r/round.mp3": "mp3" });
    const progress: number[] = [];
    const opened = await cloud.openCloudRecording("round 1", CLOUD, (f) => progress.push(f));
    expect(opened.vtt).toBe("WEBVTT");
    expect(await opened.mp3.text()).toBe("mp3");
    expect(opened.manifest).toEqual({
      ...saved,
      remote: { audio: "u/r/round.mp3", captions: "u/r/captions.vtt", manifest: "u/r/manifest.json" },
      cloudCopy: true,
    });
    expect(progress).toEqual([0, 0.1, 0.2, 1]);
  });

  it("refuses an unreadable, missing or empty copy", async () => {
    serve({ "u/r/manifest.json": "{}", "u/r/round.mp3": "mp3" });
    await expect(cloud.openCloudRecording("r", CLOUD)).rejects.toThrow("can't be read");
    serve({ "u/r/manifest.json": JSON.stringify(manifest(["1AC"])) });
    await expect(cloud.openCloudRecording("r", CLOUD)).rejects.toThrow("Not found");
    serve({ "u/r/manifest.json": JSON.stringify(manifest(["1AC"])), "u/r/round.mp3": "" });
    await expect(cloud.openCloudRecording("r", CLOUD)).rejects.toThrow("is empty");
  });

  it("downloads a clip once, then plays it from this browser", async () => {
    const clip = { id: "c1", speechKey: "1AC", participant: "alice", remoteKey: "u/r/video.webm" };
    const fetchMock = serve({ "u/r/video.webm": "video" });
    expect(await (await cloud.loadClipBlob(clip))!.text()).toBe("video");
    expect(await cloud.loadClipBlob(clip)).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.listClips()).toEqual([]);
    expect(await cloud.loadClipBlob({ ...clip, id: "c2", remoteKey: "u/r/gone.webm" })).toBeNull();
    expect(await cloud.loadClipBlob({ ...clip, id: "c3", remoteKey: undefined })).toBeNull();
  });

  it("saves a cloud copy again with its own clips, not this browser's", async () => {
    await store.saveClip("1AC", "zed", new Blob(["another round"]));
    const names: string[] = [];
    let uploaded = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        if (init.method !== "PUT") return json({ files: [file("video.webm")] });
        const name = new URL(url, "https://site.test").searchParams.get("name")!;
        names.push(name);
        if (name === "manifest.json") uploaded = init.body as string;
        return json({ key: `k/${name}` });
      }),
    );
    const videos = [{ id: "c1", speechKey: "1AC", participant: "alice", remoteKey: "u/r/video.webm" }];
    const result = await cloud.uploadRoundRecording({ ...manifest(["1AC"]), videos, cloudCopy: true }, new Blob(["mp3"]), null);
    expect(names).toEqual(["round.mp3", "manifest.json"]);
    expect(result).toMatchObject({ videos, cloudCopy: true });
    expect(JSON.parse(uploaded)).toMatchObject({ videos });
    expect(JSON.parse(uploaded)).not.toHaveProperty("cloudCopy");
  });

  it("uploads a clip deleted from the cloud again from this browser, and drops one it doesn't have", async () => {
    await store.putMedia(store.clipKey("c1"), new Blob(["video"], { type: "video/webm" }));
    const names: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        if (init.method !== "PUT") return json({ files: [] });
        const name = new URL(url, "https://site.test").searchParams.get("name")!;
        names.push(name);
        return json({ key: `k/${name}` });
      }),
    );
    const videos = [
      { id: "c1", speechKey: "1AC", participant: "alice", remoteKey: "u/r/gone.webm" },
      { id: "c2", speechKey: "1AC", participant: "bob", remoteKey: "u/r/gone-too.webm" },
    ];
    const result = await cloud.uploadRoundRecording({ ...manifest(["1AC"]), videos, cloudCopy: true }, new Blob(["mp3"]), null);
    expect(names).toEqual(["round.mp3", "video-1AC-alice.webm", "manifest.json"]);
    expect(result.videos).toEqual([{ ...videos[0], remoteKey: "k/video-1AC-alice.webm" }]);
  });

  it("uploads nothing when it can't tell which clips the cloud still has", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => json({ error: "The server is busy." }, 503));
    vi.stubGlobal("fetch", fetchMock);
    const videos = [{ id: "c1", speechKey: "1AC", participant: "alice", remoteKey: "u/r/video.webm" }];
    await expect(cloud.uploadRoundRecording({ ...manifest(["1AC"]), videos }, new Blob(["mp3"]), null)).rejects.toThrow("busy");
    expect(fetchMock.mock.calls.every(([, init]) => init.method !== "PUT")).toBe(true);
  });
});

describe("the list of saved recordings", () => {
  const answer = (body: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

  it("tells an empty list from one that couldn't be read", async () => {
    answer(JSON.stringify({ recordings: [] }));
    expect(await cloud.listCloudRecordings()).toEqual([]);
    answer("{}");
    await expect(cloud.listCloudRecordings()).rejects.toThrow("Could not load your recordings.");
    answer(JSON.stringify({ error: "Busy" }), 503);
    await expect(cloud.listCloudRecordings()).rejects.toThrow("Busy");
  });

  it("deletes one round, and throws when the server refused", async () => {
    answer(JSON.stringify({ deleted: 2 }));
    await cloud.deleteCloudRecording("a b");
    expect(fetch).toHaveBeenCalledWith("/api/round-recordings?roundId=a%20b", { method: "DELETE" });
    answer("oops", 500);
    await expect(cloud.deleteCloudRecording("a")).rejects.toThrow("Could not delete the recording (500).");
  });
});
