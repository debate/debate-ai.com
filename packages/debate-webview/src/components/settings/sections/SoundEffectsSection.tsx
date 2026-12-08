"use client"

/**
 * @fileoverview Settings → Sound & speech: the UI sound-effect level.
 *
 * The sound effects (`@debate-ai/timer`'s `sound-effects.ts`) play from
 * the timers, the sidebar, the mobile drawer and the command palette.
 * This is the one place to choose how many of them play: all of them
 * (the default), only the ones that confirm a change or alert the
 * reader, or none. The choice applies the moment it's made, is shared
 * with every component that plays an effect through
 * `playUISoundEffect`, and — signed in — follows the account through
 * the tool-record sync (`soundEffectLevel`), not the
 * `UserSettingsPanel` form.
 *
 * @module components/settings/sections/SoundEffectsSection
 */

import { useEffect, useState } from "react"
import { Volume2 } from "lucide-react"
import { Label } from "../../../ui/primitives/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../ui/primitives/select"
import {
  DEFAULT_SOUND_EFFECT_LEVEL,
  readSoundEffectLevel,
  setSoundEffectLevel,
  subscribeSoundEffectLevel,
  type SoundEffectLevel,
} from "@debate-ai/timer"
import { describeToolStorage } from "../../../lib/tools/tool-storage"
import { HighlightedSettingText } from "../HighlightedSettingText"

/** The same "where it's saved" line the tool storage list prints for a synced tool. */
const SYNC_NOTE = describeToolStorage({ kind: "synced", collections: ["soundEffectLevel"] })

/** The three levels, in the order they're listed, with the help text
 *  shown under the picker for the one currently selected. */
const LEVEL_OPTIONS: readonly {
  value: SoundEffectLevel
  label: string
  description: string
}[] = [
  {
    value: "all",
    label: "All effects",
    description:
      "Every interaction plays a sound — the sidebar and drawers opening and closing, the search palette, and the timers.",
  },
  {
    value: "minimal",
    label: "Minimal",
    description:
      "Only the sounds that confirm a change or alert you — a sidebar or drawer opening, a timer finishing. The decorative blips and bounces stay silent.",
  },
  {
    value: "off",
    label: "Off",
    description: "No sound effects at all.",
  },
]

/** True for the three levels the picker offers. */
function isLevel(value: string): value is SoundEffectLevel {
  return value === "all" || value === "minimal" || value === "off"
}

/**
 * The sound-effects row of Settings → Sound & speech. It applies
 * immediately through `setSoundEffectLevel`; the background tool-record
 * sync carries it to the account, and an account merge reaches this
 * picker through `subscribeSoundEffectLevel`. Loaded after
 * mount so the server render and the first client render both show
 * the default, then the stored level takes over.
 */
export function SoundEffectsSection() {
  const [level, setLevel] = useState<SoundEffectLevel>(DEFAULT_SOUND_EFFECT_LEVEL)

  useEffect(() => {
    setLevel(readSoundEffectLevel())
    return subscribeSoundEffectLevel(() => setLevel(readSoundEffectLevel()))
  }, [])

  const handleChange = (value: string) => {
    if (!isLevel(value)) return
    setLevel(value)
    setSoundEffectLevel(value)
  }

  const selected = LEVEL_OPTIONS.find((option) => option.value === level)

  return (
    <section
      id="sound-effects"
      aria-labelledby="sound-effects-heading"
      className="mb-4 rounded-lg border border-border p-4"
    >
      <h4
        id="sound-effects-heading"
        className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground"
      >
        <Volume2 className="h-4 w-4" aria-hidden="true" />
        Sound effects
      </h4>
      <div className="space-y-2 text-sm">
        <div className="space-y-1.5">
          <Label htmlFor="settings-sound-effects">UI sound effects</Label>
          <Select value={level} onValueChange={handleChange}>
            <SelectTrigger id="settings-sound-effects" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LEVEL_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {selected?.description ? (
          <HighlightedSettingText text={selected.description} as="p" className="text-xs text-muted-foreground" />
        ) : null}
        {SYNC_NOTE ? (
          <HighlightedSettingText text={SYNC_NOTE} as="p" className="text-xs text-muted-foreground" />
        ) : null}
      </div>
    </section>
  )
}
