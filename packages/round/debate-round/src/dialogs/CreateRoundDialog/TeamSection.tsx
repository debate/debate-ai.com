/**
 * @fileoverview Team information section of the Round Editor dialog.
 */
"use client"

import { useState, useRef, useEffect } from "react"
import Image from "next/image"
import { Settings2, ChevronDown, Check, X } from "lucide-react"
import { Input } from "../../ui/primitives/input"
import { Autocomplete } from "../../ui/primitives/autocomplete"
import { debateStyles, debateStyleMap } from "@debate-ai/timer/src/formats/debate-format-times"
import { IconAffBubble, IconNegBubble } from "@debate-ai/icons/app-icons"
import { getMyTeamProfile, saveMyTeamProfile, type MyTeamProfile } from "../../state/myTeamProfile"
import { loadMyTeamProfile, syncMyTeamProfile, type MyTeamProfileSaveResult } from "../../state/myTeamProfileAccount"
import { searchSchools } from "../../cache/client-cache"
import { loadFieldForTournamentName, mergeSchoolOptions, type TournamentField } from "../../round/tournament-field"
import { UserAutocomplete } from "./UserAutocomplete"
import { SchoolTeamsPicker } from "./SchoolTeamsPicker"

const SCHOOL_SUGGESTION_LIMIT = 10
/** Schools at the picked tournament come first, so allow a longer, scrollable list. */
const SCHOOL_WITH_TOURNAMENT_LIMIT = 60
const SCHOOL_DROPDOWN_CLASS = "right-auto w-[14rem] max-h-60 !overflow-y-auto"
/** Wait this long after the tournament name changes before reading its field. */
const TOURNAMENT_FIELD_DEBOUNCE_MS = 400
const SCHOOL_OPTION_CLASS = "!px-0"

/** What to say after a My Team save that isn't in the account. */
const PROFILE_SAVE_MESSAGES: Record<Exclude<MyTeamProfileSaveResult, "saved">, string> = {
  "signed-out":
    "You're signed out, so this is saved in this browser only. The next account to sign in here gets it, unless it already has a My Team profile.",
  unsent:
    "Your My Team profile is saved in this browser, but didn't reach your account. It will be sent again when you're back online or next open this window.",
  refused: "Your account didn't accept your My Team profile. Shorten the school or emails and save it again.",
}

const ARG_PREFS = [
  { id: "critic-theory", label: "Critic Theory" },
  { id: "alt-topic", label: "Alternative Topic" },
  { id: "process-generics", label: "Process Generics" },
  { id: "word-limits", label: "Word Count Credits" },
]

function ArgPrefsDropdown({
  selected,
  onChange,
}: {
  selected: Set<string>
  onChange: (next: Set<string>) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onOutside)
    return () => document.removeEventListener("mousedown", onOutside)
  }, [])

  const summary =
    selected.size === 0
      ? "Argument Preferences"
      : ARG_PREFS.filter((p) => selected.has(p.id))
        .map((p) => p.label)
        .join(", ")

  function toggle(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onChange(next)
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-1 h-9 px-3 rounded-md border border-input bg-background text-sm text-left hover:bg-muted/40 transition-colors"
      >
        <span className={`truncate ${selected.size === 0 ? "text-muted-foreground" : ""}`}>
          {summary}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-popover shadow-md py-1">
          {ARG_PREFS.map((pref) => {
            const checked = selected.has(pref.id)
            return (
              <button
                key={pref.id}
                type="button"
                onClick={() => toggle(pref.id)}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted/60 transition-colors"
              >
                <span className={`flex items-center justify-center h-4 w-4 rounded border shrink-0 ${checked ? "bg-primary border-primary" : "border-input"}`}>
                  {checked && <Check className="h-3 w-3 text-primary-foreground" />}
                </span>
                <span className="flex-1 text-left">{pref.label}</span>
                <span className={`text-xs font-medium ${checked ? "text-primary" : "text-muted-foreground"}`}>
                  {checked ? "Yes" : "No"}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Props for {@link TeamSection}. */
interface TeamSectionProps {
  affDebater1: string
  setAffDebater1: (v: string) => void
  affDebater2: string
  setAffDebater2: (v: string) => void
  negDebater1: string
  setNegDebater1: (v: string) => void
  negDebater2: string
  setNegDebater2: (v: string) => void
  affSchool: string
  setAffSchool: (v: string) => void
  negSchool: string
  setNegSchool: (v: string) => void
  debateStyleIndex: number
  /** The round's tournament; when it is a current Tabroom tournament, its schools and teams are suggested first. */
  tournamentName?: string
}

const EMPTY_FIELD: TournamentField = { schools: [], entries: [] }

/** The field of `tournamentName` in `styleKey`'s format, read once the name settles. */
function useTournamentField(tournamentName: string, styleKey: string): TournamentField {
  const [field, setField] = useState<TournamentField>(EMPTY_FIELD)
  useEffect(() => {
    let cancelled = false
    if (!tournamentName.trim()) {
      setField(EMPTY_FIELD)
      return
    }
    const timer = setTimeout(() => {
      loadFieldForTournamentName(tournamentName, styleKey).then((found) => {
        if (!cancelled) setField(found)
      })
    }, TOURNAMENT_FIELD_DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [tournamentName, styleKey])
  return field
}

interface MyTeamCheckboxProps {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  onConfigure: () => void
}

function MyTeamCheckbox({ id, checked, onChange, onConfigure }: MyTeamCheckboxProps) {
  return (
    <div className="flex items-center gap-1.5 mt-1">
      <input
        type="checkbox"
        id={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer"
      />
      <label htmlFor={id} className="text-xs text-muted-foreground cursor-pointer select-none">
        My Team
      </label>
      <button
        type="button"
        onClick={onConfigure}
        className="ml-auto text-muted-foreground hover:text-foreground transition-colors"
        title="Configure My Team profile"
      >
        <Settings2 className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

interface ConfigPanelProps {
  profile: MyTeamProfile
  onSave: (p: MyTeamProfile) => void
  onClose: () => void
  isOnePerson: boolean
}

function ConfigPanel({ profile, onSave, onClose, isOnePerson }: ConfigPanelProps) {
  const [school, setSchool] = useState(profile.school)
  const [email1, setEmail1] = useState(profile.email1)
  const [email2, setEmail2] = useState(profile.email2)

  function handleSave() {
    const updated = { school, email1, email2 }
    saveMyTeamProfile(updated)
    onSave(updated)
    onClose()
  }

  return (
    <div className="mt-2 p-2.5 rounded-md border border-border/60 bg-muted/40 space-y-2">
      <p className="text-xs font-medium text-muted-foreground">My Team Profile</p>
      <Autocomplete
        placeholder="School"
        value={school}
        onChange={setSchool}
        fetchOptions={(q) => searchSchools(q, SCHOOL_SUGGESTION_LIMIT)}
        className="h-7 text-xs"
        dropdownClassName={SCHOOL_DROPDOWN_CLASS}
        optionClassName={SCHOOL_OPTION_CLASS}
      />
      <Input
        type="email"
        placeholder="My email"
        value={email1}
        onChange={(e) => setEmail1(e.target.value)}
        className="h-7 text-xs"
      />
      {!isOnePerson && (
        <Input
          type="email"
          placeholder="Partner email (optional)"
          value={email2}
          onChange={(e) => setEmail2(e.target.value)}
          className="h-7 text-xs"
        />
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleSave}
          className="flex-1 h-7 text-xs rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
        >
          Save Profile
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-7 px-3 text-xs rounded-md border border-border hover:bg-muted transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

/**
 * Two-column grid showing Affirmative and Negative team inputs.
 *
 * @param props - {@link TeamSectionProps}
 * @returns The rendered section
 */
export function TeamSection({
  affDebater1,
  setAffDebater1,
  affDebater2,
  setAffDebater2,
  negDebater1,
  setNegDebater1,
  negDebater2,
  setNegDebater2,
  affSchool,
  setAffSchool,
  negSchool,
  setNegSchool,
  debateStyleIndex,
  tournamentName = "",
}: TeamSectionProps) {
  const styleKey = debateStyleMap[debateStyleIndex]
  const styleConfig = debateStyles[styleKey]
  const affNameRaw = styleConfig.primary.name
  const negNameRaw = styleConfig.secondary?.name || "neg"
  const isOnePerson = styleKey === "lincolnDouglas" || styleKey === "nofSpar"

  const [affMyTeam, setAffMyTeam] = useState(false)
  const [negMyTeam, setNegMyTeam] = useState(false)
  const [affArgPrefs, setAffArgPrefs] = useState<Set<string>>(new Set())
  const [negArgPrefs, setNegArgPrefs] = useState<Set<string>>(new Set())
  const [showAffConfig, setShowAffConfig] = useState(false)
  const [showNegConfig, setShowNegConfig] = useState(false)
  const [profile, setProfile] = useState<MyTeamProfile>(() => getMyTeamProfile())
  const [profileSave, setProfileSave] = useState<MyTeamProfileSaveResult | null>(null)
  const tournamentField = useTournamentField(tournamentName, styleKey)

  /** School suggestions: the tournament's schools first, then the usual list. */
  async function fetchSchoolOptions(query: string): Promise<string[]> {
    const others = await searchSchools(query, SCHOOL_SUGGESTION_LIMIT)
    if (tournamentField.schools.length === 0) return others
    return mergeSchoolOptions(tournamentField.schools, others, query, SCHOOL_WITH_TOURNAMENT_LIMIT)
  }

  const affFilled = affDebater1.trim() !== "" && (isOnePerson || affDebater2.trim() !== "")
  const negFilled = negDebater1.trim() !== "" && (isOnePerson || negDebater2.trim() !== "")

  // The account's "My Team" profile wins over this browser's when the dialog
  // opens, except for a change the account never got (`myTeamProfileAccount.ts`).
  useEffect(() => {
    let cancelled = false
    loadMyTeamProfile().then((loaded) => {
      if (!cancelled) setProfile(loaded)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

  const getTeamName = (rawName: string) => {
    if (rawName === "aff") return "Affirmative"
    if (rawName === "neg") return "Negative"
    if (rawName === "prop") return "Proposition"
    if (rawName === "opp") return "Opposition"
    if (rawName === "pro") return "Pro"
    if (rawName === "con") return "Con"
    if (rawName === "bill") return "Bill Sponsor"
    return capitalize(rawName)
  }

  /** Fills a side's debater fields from a team picked under its school. */
  function fillDebaters(
    setDebater1: (v: string) => void,
    setDebater2: (v: string) => void,
    debaters: string[],
  ) {
    if (isOnePerson || debaters.length < 2) {
      setDebater1(debaters.join(" & "))
      return
    }
    setDebater1(debaters[0])
    setDebater2(debaters[1])
  }

  const affName = getTeamName(affNameRaw)
  const negName = getTeamName(negNameRaw)

  function applyProfile(
    setSchool: (v: string) => void,
    setEmail1: (v: string) => void,
    setEmail2: (v: string) => void,
    checked: boolean,
    p: MyTeamProfile,
  ) {
    if (checked) {
      setSchool(p.school)
      setEmail1(p.email1)
      if (!isOnePerson) setEmail2(p.email2)
    }
  }

  function handleAffMyTeam(checked: boolean) {
    setAffMyTeam(checked)
    applyProfile(setAffSchool, setAffDebater1, setAffDebater2, checked, profile)
  }

  function handleNegMyTeam(checked: boolean) {
    setNegMyTeam(checked)
    applyProfile(setNegSchool, setNegDebater1, setNegDebater2, checked, profile)
  }

  function handleProfileSaved(updated: MyTeamProfile) {
    setProfile(updated)
    if (affMyTeam) applyProfile(setAffSchool, setAffDebater1, setAffDebater2, true, updated)
    if (negMyTeam) applyProfile(setNegSchool, setNegDebater1, setNegDebater2, true, updated)
    setProfileSave(null)
    void syncMyTeamProfile(updated).then(setProfileSave)
  }

  return (
    <div className="grid grid-cols-2 gap-4">
      {profileSave !== null && profileSave !== "saved" && (
        <p role="status" className="col-span-2 text-xs text-muted-foreground">
          {PROFILE_SAVE_MESSAGES[profileSave]}
        </p>
      )}
      {/* Affirmative Team */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-blue-500 flex items-center gap-1.5">
          <Image src={IconAffBubble} alt="" width={20} height={20} unoptimized />
          {affName}
        </h3>
        <MyTeamCheckbox
          id="my-team-aff"
          checked={affMyTeam}
          onChange={handleAffMyTeam}
          onConfigure={() => { setShowAffConfig((v) => !v); setShowNegConfig(false) }}
        />
        {showAffConfig && (
          <ConfigPanel
            profile={profile}
            onSave={handleProfileSaved}
            onClose={() => setShowAffConfig(false)}
            isOnePerson={isOnePerson}
          />
        )}
        <div className="space-y-2">
          <Autocomplete
            placeholder="School (Optional)"
            value={affSchool}
            onChange={setAffSchool}
            fetchOptions={fetchSchoolOptions}
            dropdownClassName={SCHOOL_DROPDOWN_CLASS}
            optionClassName={SCHOOL_OPTION_CLASS}
          />
          <SchoolTeamsPicker
            school={affSchool}
            styleKey={styleKey}
            tournamentEntries={tournamentField.entries}
            hidden={affFilled}
            onPick={(debaters) => fillDebaters(setAffDebater1, setAffDebater2, debaters)}
          />
          <UserAutocomplete
            id="aff-debater-1"
            placeholder="1A name or email"
            value={affDebater1}
            onChange={setAffDebater1}
          />
          {!isOnePerson && (
            <UserAutocomplete
              id="aff-debater-2"
              placeholder="2A name or email"
              value={affDebater2}
              onChange={setAffDebater2}
            />
          )}
          <ArgPrefsDropdown selected={affArgPrefs} onChange={setAffArgPrefs} />
        </div>
      </div>

      {/* Negative Team */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-red-500 flex items-center gap-1.5">
          <Image src={IconNegBubble} alt="" width={20} height={20} unoptimized />
          {negName}
        </h3>
        <MyTeamCheckbox
          id="my-team-neg"
          checked={negMyTeam}
          onChange={handleNegMyTeam}
          onConfigure={() => { setShowNegConfig((v) => !v); setShowAffConfig(false) }}
        />
        {showNegConfig && (
          <ConfigPanel
            profile={profile}
            onSave={handleProfileSaved}
            onClose={() => setShowNegConfig(false)}
            isOnePerson={isOnePerson}
          />
        )}
        <div className="space-y-2">
          <Autocomplete
            placeholder="School (Optional)"
            value={negSchool}
            onChange={setNegSchool}
            fetchOptions={fetchSchoolOptions}
            dropdownClassName={SCHOOL_DROPDOWN_CLASS}
            optionClassName={SCHOOL_OPTION_CLASS}
          />
          <SchoolTeamsPicker
            school={negSchool}
            styleKey={styleKey}
            tournamentEntries={tournamentField.entries}
            hidden={negFilled}
            onPick={(debaters) => fillDebaters(setNegDebater1, setNegDebater2, debaters)}
          />
          <UserAutocomplete
            id="neg-debater-1"
            placeholder="1N name or email"
            value={negDebater1}
            onChange={setNegDebater1}
          />
          {!isOnePerson && (
            <UserAutocomplete
              id="neg-debater-2"
              placeholder="2N name or email"
              value={negDebater2}
              onChange={setNegDebater2}
            />
          )}
          <ArgPrefsDropdown selected={negArgPrefs} onChange={setNegArgPrefs} />
        </div>
      </div>
    </div>
  )
}
