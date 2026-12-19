/**
 * @fileoverview Pins how the Synergy Slayer "Voice" button gets its audio
 * (`packages/platform/debate-help-docs/components/guides/voice-read-queue.ts`): Kokoro
 * and Cloudflare race per paragraph, every paragraph is read, and text no
 * engine could voice comes back for the browser's speech.
 */
import { describe, expect, it } from "vite-plus/test"
import { VoiceQueue, type VoiceClip } from "../../../../packages/platform/debate-help-docs/components/guides/voice-read-queue"

const blob = (label: string) => new Blob([label], { type: "audio/wav" })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const words = (text: string) => text.split(" ")

async function readAll(queue: VoiceQueue, signal: AbortSignal) {
  const out: { clips: VoiceClip[]; missing: string[] }[] = []
  queue.start()
  for (let i = 0; i < queue.units.length; i++) {
    queue.playing(i)
    const clips: VoiceClip[] = []
    for await (const clip of queue.units[i]!.read(signal)) clips.push(clip)
    out.push({ clips, missing: [...queue.units[i]!.missing] })
  }
  return out
}

describe("VoiceQueue", () => {
  it("reads every paragraph with Kokoro, piece by piece, when Cloudflare gives nothing", async () => {
    const signal = new AbortController().signal
    const queue = new VoiceQueue(
      ["one two three", "four five"],
      { kokoro: async (t) => blob(t), kokoroChunks: words, cloud: async () => null },
      signal,
    )
    const out = await readAll(queue, signal)
    expect(out.map((u) => u.clips.map((c) => c.text))).toEqual([["one", "two", "three"], ["four", "five"]])
    expect(out.every((u) => u.clips.every((c) => c.source === "kokoro"))).toBe(true)
  })

  it("plays Cloudflare for a paragraph when it answers before Kokoro", async () => {
    const signal = new AbortController().signal
    const queue = new VoiceQueue(
      ["slow paragraph", "next"],
      {
        kokoro: async (t) => {
          await sleep(30)
          return blob(t)
        },
        kokoroChunks: words,
        cloud: async (t) => blob(`cf:${t}`),
      },
      signal,
    )
    const out = await readAll(queue, signal)
    expect(out[0]!.clips).toHaveLength(1)
    expect(out[0]!.clips[0]!.source).toBe("cloudflare")
    expect(out[0]!.clips[0]!.text).toBe("slow paragraph")
    expect(out[1]!.clips.map((c) => c.text).join(" ")).toBe("next")
  })

  it("keeps Kokoro for a paragraph it started, and aborts Cloudflare's request", async () => {
    const signal = new AbortController().signal
    let cloudAborted = false
    const queue = new VoiceQueue(
      ["a b c"],
      {
        kokoro: async (t) => blob(t),
        kokoroChunks: words,
        cloud: (_t, s) =>
          new Promise((resolve) => {
            s.addEventListener("abort", () => {
              cloudAborted = true
              resolve(null)
            })
          }),
      },
      signal,
    )
    const out = await readAll(queue, signal)
    expect(out[0]!.clips.map((c) => [c.source, c.text])).toEqual([
      ["kokoro", "a"],
      ["kokoro", "b"],
      ["kokoro", "c"],
    ])
    expect(cloudAborted).toBe(true)
  })

  it("hands back text neither engine voiced, so nothing is skipped", async () => {
    const signal = new AbortController().signal
    let calls = 0
    const queue = new VoiceQueue(
      ["a b", "c d", "e"],
      {
        kokoro: async (t) => {
          if (++calls === 2) throw new Error("worker died")
          return blob(t)
        },
        kokoroChunks: words,
        cloud: async () => null,
      },
      signal,
    )
    const out = await readAll(queue, signal)
    expect(out[0]!.clips.map((c) => c.text)).toEqual(["a"])
    expect(out[0]!.missing).toEqual(["b"])
    expect(out[1]!.missing).toEqual(["c d"])
    expect(out[2]!.missing).toEqual(["e"])
  })

  it("reads with Cloudflare alone when Kokoro can't run here", async () => {
    const signal = new AbortController().signal
    const queue = new VoiceQueue(["x", "y", "z", "w", "v"], { kokoro: null, kokoroChunks: words, cloud: async (t) => blob(t) }, signal)
    const out = await readAll(queue, signal)
    expect(out.map((u) => u.clips[0]?.text)).toEqual(["x", "y", "z", "w", "v"])
  })

  it("stops waiting once the reading is stopped", async () => {
    const ctrl = new AbortController()
    const queue = new VoiceQueue(["a"], { kokoro: () => new Promise<Blob>(() => {}), kokoroChunks: words, cloud: null }, ctrl.signal)
    queue.start()
    setTimeout(() => ctrl.abort(), 10)
    const clips: VoiceClip[] = []
    for await (const clip of queue.units[0]!.read(ctrl.signal)) clips.push(clip)
    expect(clips).toEqual([])
  })

  it("plays a cached paragraph without either engine, and asks the cache before Cloudflare", async () => {
    const signal = new AbortController().signal
    const asked: string[] = []
    const queue = new VoiceQueue(
      ["cached one", "fresh two"],
      {
        kokoro: null,
        kokoroChunks: (t) => [t],
        cloud: async (t) => {
          asked.push(`cf:${t}`)
          return blob(`cf:${t}`)
        },
        cached: async (t) => {
          asked.push(`cache:${t}`)
          return t.startsWith("cached") ? blob(`r2:${t}`) : null
        },
      },
      signal,
    )
    const out = await readAll(queue, signal)
    expect(out.map((u) => u.clips.map((c) => c.source))).toEqual([["cache"], ["cloudflare"]])
    expect(asked).toEqual(["cache:cached one", "cache:fresh two", "cf:fresh two"])
  })

  it("keeps asking the cache for later paragraphs after Cloudflare gives nothing (signed out)", async () => {
    const signal = new AbortController().signal
    const queue = new VoiceQueue(
      ["miss", "hit", "miss again"],
      {
        kokoro: null,
        kokoroChunks: (t) => [t],
        cloud: async () => null,
        cached: async (t) => (t === "hit" ? blob("r2") : null),
      },
      signal,
    )
    const out = await readAll(queue, signal)
    expect(out.map((u) => u.clips.map((c) => c.source))).toEqual([[], ["cache"], []])
    expect(out.map((u) => u.missing)).toEqual([["miss"], [], ["miss again"]])
  })

  it("yields the first sentence before later sentences of the same paragraph finish", async () => {
    const signal = new AbortController().signal
    let releaseRest!: () => void
    const restGate = new Promise<void>((resolve) => {
      releaseRest = resolve
    })
    let calls = 0
    const seenParagraphs: string[] = []
    const queue = new VoiceQueue(
      ["First sentence. Second sentence. Third."],
      {
        kokoro: async (sentence, paragraph) => {
          calls += 1
          seenParagraphs.push(paragraph)
          if (calls > 1) await restGate
          return blob(sentence)
        },
        kokoroChunks: (text) => text.split(/(?<=\.)\s+/),
        cloud: async () => null,
      },
      signal,
    )
    queue.start()
    queue.playing(0)
    const iter = queue.units[0]!.read(signal)[Symbol.asyncIterator]()
    const first = await iter.next()
    expect(first.done).toBe(false)
    expect(first.value?.text).toBe("First sentence.")
    expect(seenParagraphs[0]).toBe("First sentence. Second sentence. Third.")
    let secondDone = false
    const secondPromise = iter.next().then((result) => {
      secondDone = true
      return result
    })
    await sleep(15)
    expect(secondDone).toBe(false)
    releaseRest()
    const second = await secondPromise
    expect(second.done).toBe(false)
    expect(second.value?.text).toBe("Second sentence.")
    // Drain the rest.
    while (!(await iter.next()).done) {
      /* continue */
    }
  })
})
