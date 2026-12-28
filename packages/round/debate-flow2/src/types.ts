export type Side = "Pro" | "Con";

export type SpeakingOrder = "ProFirst" | "ConFirst";

export type SheetTab = "Pro" | "Con" | "Both";

export type CellMark = "None" | "Dropped" | "Extended" | "Key";

export type ItemTag = "Turn" | "Weighing" | null;

export interface ArgumentItem {
  id: number;
  text: string;
  mark: CellMark;
  tag: ItemTag;
  reply_to_id: number | null;
}

export interface CellData {
  text: string;
  mark: CellMark;
  items: ArgumentItem[];
}

export interface RowData {
  id: number;
  cells: CellData[];
}

export interface RoundData {
  topic: string;
  pro_team: string;
  con_team: string;
  speaking_order: SpeakingOrder;
  pro_rows: RowData[];
  con_rows: RowData[];
  notes: string;
  winner: "" | Side;
  rfd: string;
  next_id: number;
  next_item_id: number;
}

export interface SavedProgress {
  step: number;
  tab: SheetTab;
  focus_mode: boolean;
  speech_secs: number;
  pro_prep_secs: number;
  con_prep_secs: number;
}

export interface NsdaTopic {
  resolution: string;
  period: string;
  retrieved: string;
  source: string;
}

export interface SpeechDef {
  /** Fixed index into RowData.cells (0..7). */
  index: number;
  name: string;
  shortName: string;
  side: Side;
  minutes: number;
  seconds: number;
}

export interface StepGuide {
  /** 0..10 chronological index in a PF round. */
  step: number;
  title: string;
  minutes: number;
  seconds: number;
  /** Index into SPEECHES (0..7), or null for Crossfire / Grand Crossfire. */
  speechIndex: number | null;
  /** Which sheet to auto-focus when entering this step (null keeps current). */
  defaultSheet: Side | null;
  main: string;
  listenFor: string;
  write: string;
  watchOut: string;
}

export interface DroppedSummaryItem {
  side: Side;
  label: string;
  explicitMark: boolean;
  extended: boolean;
  key: boolean;
  message: string;
}

export interface AiFeedbackResult {
  rfd: string;
  proFeedback: string;
  conFeedback: string;
}

export type SaveWarningKind =
  | null
  | "unreadable-backed-up"
  | "unreadable-no-backup"
  | "stale-tab";

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}
