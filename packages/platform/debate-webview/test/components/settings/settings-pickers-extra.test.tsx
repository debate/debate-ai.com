/** @vitest-environment jsdom */
import { act } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test"
import { SOUND_EFFECT_LEVEL_KEY } from "@debate-ai/timer"
import {
  COACH_PERSONA_PREFERENCES_STORAGE_KEY,
  DEFAULT_COACH_PERSONA_ID,
  getCoachPersonaPreference,
  listCoachPersonas,
} from "@debate-ai/speech-writer"
import { readStoredSpeed, readStoredVoiceId } from "@debate-ai/editor/read-voice"

import { CoachingStylesSection, COACHING_STYLE_SURFACES } from "../../../src/components/settings/sections/CoachingStylesSection"
import { ReadAloudVoiceSection } from "../../../src/components/settings/sections/ReadAloudVoiceSection"
import { SoundEffectsSection } from "../../../src/components/settings/sections/SoundEffectsSection"
import { cleanup, installDomShims, mount, selectOption } from "../../helpers/dom"

beforeAll(installDomShims)
beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe("SoundEffectsSection picker", () => {
  it("applies a chosen level and stores it", () => {
    mount(<SoundEffectsSection />)
    const trigger = document.querySelector("#settings-sound-effects")!
    selectOption(trigger, "Minimal")
    expect(trigger.textContent).toContain("Minimal")
    expect(JSON.parse(localStorage.getItem(SOUND_EFFECT_LEVEL_KEY)!)).toBe("minimal")
  })
})

describe("CoachingStylesSection picker", () => {
  it("saves the style picked for one surface and shows it", () => {
    mount(<CoachingStylesSection />)
    const { surface } = COACHING_STYLE_SURFACES[0]
    const trigger = document.querySelector(`#settings-coaching-style-${surface}`)!
    const persona = listCoachPersonas().find((entry) => entry.id !== DEFAULT_COACH_PERSONA_ID)!
    const custom = persona.name
    selectOption(trigger, custom)
    expect(trigger.textContent).toContain(custom)
    expect(getCoachPersonaPreference(surface)).toBe(persona.id)
    expect(localStorage.getItem(COACH_PERSONA_PREFERENCES_STORAGE_KEY)).not.toBeNull()
  })
})

describe("ReadAloudVoiceSection controls", () => {
  function openDialog() {
    mount(<ReadAloudVoiceSection />)
    act(() => document.querySelector("button")!.click())
  }

  it("stores a speed moved on the slider", () => {
    openDialog()
    const slider = document.querySelector<HTMLInputElement>("#settings-read-speed")!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
    act(() => {
      setter.call(slider, "1.5")
      slider.dispatchEvent(new Event("input", { bubbles: true }))
    })
    expect(readStoredSpeed("text")).toBe(1.5)
  })

  it("switches engine to that engine's first voice and then picks another voice", () => {
    openDialog()
    const engine = document.querySelector("#settings-read-engine")!
    selectOption(engine, "Cloudflare Workers AI")
    expect(readStoredVoiceId("text")).toMatch(/^deepgram:/)
    expect(document.querySelector("#settings-read-engine")!.textContent).toContain("Cloudflare Workers AI")
    const voice = document.querySelector("#settings-read-voice")!
    const before = voice.textContent
    keyDownOpen(voice)
    const options = [...document.querySelectorAll<HTMLElement>("[role=option]")]
    const other = options.find((option) => option.textContent !== before)!
    act(() => other.focus())
    act(() => {
      other.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
    })
    expect(document.querySelector("#settings-read-voice")!.textContent).toBe(other.textContent)
  })
})

function keyDownOpen(trigger: Element) {
  act(() => {
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
  })
}
