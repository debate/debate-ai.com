/**
 * @file card-voice.ts
 * @description Speaks one citation hover card for its read-aloud button
 * (`citation-card.tsx`), with the same engines as the page's Voice button
 * (`voice-read-button.tsx`): the site's Kokoro through `/api/tts` by default
 * (Local Kokoro is opt-in and runs on this device once its model is
 * downloaded), Deepgram Aura via Cloudflare Workers AI only for a part whose
 * Settings voice is a Cloudflare one (the site caps it at 20 calls a day per
 * account, then speaks Kokoro), the browser's own voice for anything neither
 * can voice, the cite in the Author & year voice and speed and the card text
 * in the Highlighted text ones. The speech modules load only on the first
 * press, so nothing here reaches the server bundle.
 *
 * One reading at a time: starting another card, or the References panel's
 * Read all (`references-panel.tsx`), stops the one reading.
 */
import { cardVoiceTexts } from "./card-voice-text"
import { VoiceQueue } from "./voice-read-queue"
import {
  anyPartUsesCloudflare,
  kokoroPartVoice,
  partUsesCloudflare,
  playClip,
  readVoiceOptions,
  silentWavUrl,
  siteSpeechFor,
  speakWithBrowser,
  voiceSpeed,
} from "./voice-read-button"

/** Longest piece sent to Cloudflare at once; longer card text is split at sentences. */
const PIECE_CHARS = 1500

let current: AbortController | null = null

/** Stops the card reading, if any. */
export function stopCardVoice(): void {
  current?.abort()
  current = null
}

/** One card the voice reads: an optional paragraph first, then the cite tag and the underlined text. */
export interface CardReading {
  /** Read before the card, as written: the page paragraph that introduces it (References panel). */
  intro?: string
  /** The cite tag, `Shanahan 93`. */
  spoken?: string
  /** The card markup. */
  card?: string
}

/**
 * Reads a card aloud: `spoken` (`Shanahan 93`) once, then its underlined
 * text. Resolves when it finishes or is stopped. Call it inside the click, so
 * the audio element is unlocked for browsers that limit autoplay.
 */
export function readCardAloud(spoken: string | undefined, cardHtml: string | undefined, signal: AbortSignal): Promise<void> {
  return readCardsAloud([{ spoken, card: cardHtml }], signal)
}

/**
 * Reads several cards in a row, each as `readCardAloud` does with its `intro`
 * paragraph first (the References panel's "Read all"). `onCard` hears the
 * index of the card the voice moved on to, so the panel can follow along.
 */
export async function readCardsAloud(
  cards: CardReading[],
  signal: AbortSignal,
  onCard?: (index: number) => void,
): Promise<void> {
  stopCardVoice()
  const ctrl = new AbortController()
  current = ctrl
  const stopAll = () => ctrl.abort()
  signal.addEventListener("abort", stopAll, { once: true })
  const own = ctrl.signal

  const audio = new Audio()
  const silence = silentWavUrl()
  audio.src = silence
  audio.play().catch(() => {})
  try {
    const texts = cards.map((card) => {
      const intro = card.intro?.replace(/\s+/g, " ").trim()
      return [...(intro ? [intro] : []), ...cardVoiceTexts(card.spoken, card.card)]
    })
    if (texts.every((list) => list.length === 0)) return
    const [voice, kokoro, paragraphs] = await Promise.all([
      import("@debate-ai/editor/read-voice"),
      import("@debate-ai/editor/kokoro"),
      import("@debate-ai/editor/kokoro-paragraphs"),
    ])
    if (own.aborted) return
    /** The cite (`Shanahan 93.`) is the card's author and year: it has its own voice and speed. */
    const cites = new Set(cards.flatMap((card) => (card.spoken?.trim() ? [`${card.spoken.trim()}.`] : [])))
    const partOf = (piece: string) => (cites.has(piece) ? "author" : "text")
    const speedOf = (piece: string) => voiceSpeed(voice.readStoredSpeed(partOf(piece)))

    /** Each piece, and the card it belongs to. */
    const pieces: string[] = []
    const owners: number[] = []
    texts.forEach((list, cardIndex) => {
      for (const piece of list.flatMap((text) => kokoro.speechChunks(text, PIECE_CHARS))) {
        pieces.push(piece)
        owners.push(cardIndex)
      }
    })
    // Kokoro on this device once its model is downloaded (a download is started for the next card; this one is read by the site's Kokoro).
    // A part set to a Cloudflare voice is spoken by the site instead.
    const localKokoro = readVoiceOptions().localKokoro && !anyPartUsesCloudflare(voice) && kokoro.kokoroInBrowserSupported()
    const modelReady = localKokoro && (await kokoro.kokoroModelStatus().catch(() => ({ downloaded: false }))).downloaded
    if (localKokoro && !modelReady) kokoro.downloadKokoro(() => {}).catch(() => {})
    if (own.aborted) return
    const sharedCache = paragraphs.defaultKokoroAudioCache()
    const queue = new VoiceQueue(
      pieces,
      {
        kokoro: modelReady
          ? async (text) => {
              const blob = await paragraphs.kokoroParagraphAudio(text, kokoroPartVoice(voice, partOf(text)), {
                signal: own,
                cache: sharedCache,
                lookup: false,
              })
              if (!blob) throw new Error("Voice stopped")
              return blob
            }
          : null,
        kokoroChunks: (text) => [text],
        cloud: modelReady
          ? null
          : (text, cloudSignal) => siteSpeechFor(voice, partOf(text))(text, cloudSignal),
        cached: (text, cacheSignal) =>
          partUsesCloudflare(voice, partOf(text))
            ? Promise.resolve(null)
            : sharedCache.get(text, kokoroPartVoice(voice, partOf(text)), cacheSignal),
      },
      own,
    )
    queue.start()
    let lastCard = -1
    for (let i = 0; i < pieces.length && !own.aborted; i++) {
      queue.playing(i)
      if (owners[i] !== lastCard) {
        lastCard = owners[i]!
        onCard?.(lastCard)
      }
      const unit = queue.units[i]!
      for await (const clip of unit.read(own)) {
        const speed = speedOf(pieces[i]!)
        if (!(await playClip(audio, clip.blob, speed, own)) && !own.aborted) await speakWithBrowser(clip.text, speed, own)
      }
      for (const text of unit.missing) {
        if (own.aborted) break
        await speakWithBrowser(text, speedOf(pieces[i]!), own)
      }
    }
  } catch (error) {
    if (!own.aborted) console.warn("[voice] Reading the card aloud failed.", error)
  } finally {
    signal.removeEventListener("abort", stopAll)
    ctrl.abort()
    audio.pause()
    audio.removeAttribute("src")
    URL.revokeObjectURL(silence)
    if (current === ctrl) current = null
  }
}
