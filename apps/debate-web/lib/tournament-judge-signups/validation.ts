const FORMAT_IDS = new Set(["pf", "ld", "policy", "parli", "worlds", "congress"]);
const NEED_KINDS = new Set(["volunteer", "paid", "either"]);

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export interface JudgeSignupInput {
  tournId: number;
  tournName: string;
  volunteer: boolean;
  paid: boolean;
  school: string;
  formats: string[];
  note: string;
  weekend: string | null;
  state: string | null;
}

export interface JudgeNeedInput {
  tournId: number;
  tournName: string;
  school: string;
  event: string;
  judgesNeeded: number;
  kind: "volunteer" | "paid" | "either";
  offer: string;
  note: string;
}

function parseTournId(raw: unknown): Parsed<number> {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(n) || n <= 0) return { ok: false, error: "tournId must be a positive integer." };
  return { ok: true, value: n };
}

function parseText(raw: unknown, max: number, what: string, required = false): Parsed<string> {
  if (raw === undefined || raw === null) {
    return required ? { ok: false, error: `${what} is required.` } : { ok: true, value: "" };
  }
  if (typeof raw !== "string") return { ok: false, error: `${what} must be text.` };
  const value = raw.trim();
  if (required && value.length === 0) return { ok: false, error: `${what} is required.` };
  if (value.length > max) return { ok: false, error: `${what} is limited to ${max} characters.` };
  return { ok: true, value };
}

export function parseSignupBody(raw: unknown): Parsed<JudgeSignupInput> {
  const body = (raw ?? {}) as Record<string, unknown>;
  const tournId = parseTournId(body.tournId);
  if (!tournId.ok) return tournId;
  const tournName = parseText(body.tournName, 200, "The tournament name");
  if (!tournName.ok) return tournName;
  const school = parseText(body.school, 200, "School");
  if (!school.ok) return school;
  const note = parseText(body.note, 1000, "Note");
  if (!note.ok) return note;
  const volunteer = body.volunteer !== false;
  const paid = body.paid === true;
  if (!volunteer && !paid) return { ok: false, error: "Choose volunteer, paid, or both." };
  const formatsRaw = body.formats;
  if (formatsRaw !== undefined && (!Array.isArray(formatsRaw) || formatsRaw.some((item) => typeof item !== "string"))) {
    return { ok: false, error: "Formats must be a list." };
  }
  const formats = [...new Set((formatsRaw as string[] | undefined) ?? [])].filter((id) => FORMAT_IDS.has(id));
  const weekend = typeof body.weekend === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.weekend) ? body.weekend : null;
  const state = typeof body.state === "string" && /^[A-Z]{2}$/.test(body.state) ? body.state : null;
  return {
    ok: true,
    value: { tournId: tournId.value, tournName: tournName.value, volunteer, paid, school: school.value, formats, note: note.value, weekend, state },
  };
}

export function parseNeedBody(raw: unknown): Parsed<JudgeNeedInput> {
  const body = (raw ?? {}) as Record<string, unknown>;
  const tournId = parseTournId(body.tournId);
  if (!tournId.ok) return tournId;
  const tournName = parseText(body.tournName, 200, "The tournament name");
  if (!tournName.ok) return tournName;
  const school = parseText(body.school, 200, "School", true);
  if (!school.ok) return school;
  const event = parseText(body.event, 80, "Event");
  if (!event.ok) return event;
  const offer = parseText(body.offer, 80, "The pay offer");
  if (!offer.ok) return offer;
  const note = parseText(body.note, 1000, "Note");
  if (!note.ok) return note;
  const judgesNeeded = body.judgesNeeded === undefined ? 1 : Number(body.judgesNeeded);
  if (!Number.isInteger(judgesNeeded) || judgesNeeded < 1 || judgesNeeded > 40) {
    return { ok: false, error: "Judges needed must be between 1 and 40." };
  }
  const rawKind = typeof body.needKind === "string" ? body.needKind : typeof body.lookingFor === "string" ? body.lookingFor : "either";
  const kind = NEED_KINDS.has(rawKind) ? (rawKind as JudgeNeedInput["kind"]) : "either";
  return {
    ok: true,
    value: {
      tournId: tournId.value,
      tournName: tournName.value,
      school: school.value,
      event: event.value,
      judgesNeeded,
      kind,
      offer: offer.value,
      note: note.value,
    },
  };
}

export function parseTournIdParam(raw: string | null): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}
