"use client";

/**
 * @fileoverview The box a forum post is typed in: a textarea with a small
 * formatting toolbar, a Write / Preview switch, and @mention autocomplete.
 *
 * Typing `@` and a few letters lists the matching members the host offers
 * (on a thread page: the people in the thread); picking one inserts the
 * mention token `@[Name](id)` (see `../text.ts`), which renders as a chip and
 * notifies them. The list is the host's: this component never searches the
 * member directory, so it cannot be used to enumerate accounts.
 *
 * Controlled: the host owns the text, so a reply box and the new-thread form
 * keep their own submit logic.
 *
 * @module debate-comments/forums/ui/ForumMarkdownEditor
 */

import { useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { AtSign, Bold, Code, EyeOff, Italic, Link, Quote } from "lucide-react";

import { cn } from "../../cn";
import { formatMention } from "../text";
import type { ForumAuthor } from "../types";
import { ForumMarkdown } from "./ForumMarkdown";

/** How many suggestions the mention list shows. */
const MAX_SUGGESTIONS = 6;

/** The `@query` being typed right before the caret, or `null`. */
export function mentionQueryAt(text: string, caret: number): { query: string; start: number } | null {
  const before = text.slice(0, caret);
  const match = /(^|\s)@([^\s@[\]()]{0,30})$/.exec(before);
  if (!match) return null;
  return { query: match[2], start: before.length - match[2].length - 1 };
}

/** Members whose name starts a word matching `query`, best matches first. */
export function filterMentionCandidates(candidates: readonly ForumAuthor[], query: string): ForumAuthor[] {
  const q = query.toLowerCase();
  const scored = candidates
    .map((candidate) => {
      const name = candidate.name.toLowerCase();
      const score = name.startsWith(q) ? 0 : name.split(/\s+/).some((word) => word.startsWith(q)) ? 1 : name.includes(q) ? 2 : -1;
      return { candidate, score };
    })
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => a.score - b.score || a.candidate.name.localeCompare(b.candidate.name));
  return scored.slice(0, MAX_SUGGESTIONS).map((entry) => entry.candidate);
}

export interface ForumMarkdownEditorProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Who `@` can mention; omit to turn autocomplete off. */
  mentionCandidates?: readonly ForumAuthor[];
  /** Ctrl/Cmd+Enter. */
  onSubmitShortcut?: () => void;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  label?: string;
  className?: string;
}

type Mode = "write" | "preview";

export function ForumMarkdownEditor({
  id,
  value,
  onChange,
  placeholder,
  rows = 4,
  maxLength,
  disabled = false,
  autoFocus = false,
  mentionCandidates,
  onSubmitShortcut,
  textareaRef,
  label = "Post",
  className,
}: ForumMarkdownEditorProps) {
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const ref = textareaRef ?? ownRef;
  const [mode, setMode] = useState<Mode>("write");
  const [mention, setMention] = useState<{ query: string; start: number } | null>(null);
  const [highlight, setHighlight] = useState(0);

  const suggestions = useMemo(
    () => (mention && mentionCandidates ? filterMentionCandidates(mentionCandidates, mention.query) : []),
    [mention, mentionCandidates],
  );

  function updateMention(text: string, caret: number) {
    if (!mentionCandidates || mentionCandidates.length === 0) return;
    setMention(mentionQueryAt(text, caret));
    setHighlight(0);
  }

  /** Replaces the selection (or `range`) with `insert`, putting the caret `caretOffset` into it. */
  function replaceRange(start: number, end: number, insert: string, caretOffset = insert.length) {
    const next = `${value.slice(0, start)}${insert}${value.slice(end)}`;
    if (maxLength !== undefined && next.length > maxLength) return;
    onChange(next);
    requestAnimationFrame(() => {
      const textarea = ref.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(start + caretOffset, start + caretOffset);
    });
  }

  function wrap(before: string, after: string, fallback: string) {
    const textarea = ref.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallback;
    replaceRange(start, end, `${before}${selected}${after}`, before.length + selected.length);
  }

  function quote() {
    const textarea = ref.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const block = value.slice(lineStart, end) || "quote";
    const quoted = block
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    replaceRange(lineStart, end, quoted);
  }

  function insertMentionTrigger() {
    const textarea = ref.current;
    const start = textarea?.selectionStart ?? value.length;
    const needsSpace = start > 0 && !/\s/.test(value[start - 1]);
    const insert = needsSpace ? " @" : "@";
    replaceRange(start, textarea?.selectionEnd ?? start, insert);
    setMention({ query: "", start: start + insert.length - 1 });
    setHighlight(0);
  }

  function pickMention(candidate: ForumAuthor) {
    if (!mention) return;
    const caret = ref.current?.selectionStart ?? value.length;
    replaceRange(mention.start, Math.max(caret, mention.start + mention.query.length + 1), `${formatMention(candidate.name, candidate.id)} `);
    setMention(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length > 0 && mention) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlight((index) => (index + 1) % suggestions.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlight((index) => (index - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        pickMention(suggestions[highlight] ?? suggestions[0]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setMention(null);
        return;
      }
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && onSubmitShortcut) {
      event.preventDefault();
      onSubmitShortcut();
    }
  }

  const tools = [
    { label: "Bold", icon: Bold, run: () => wrap("**", "**", "bold") },
    { label: "Italic", icon: Italic, run: () => wrap("*", "*", "italic") },
    { label: "Code", icon: Code, run: () => wrap("`", "`", "code") },
    { label: "Quote", icon: Quote, run: quote },
    { label: "Link", icon: Link, run: () => wrap("[", "](https://)", "link text") },
    { label: "Spoiler", icon: EyeOff, run: () => wrap("||", "||", "spoiler") },
    ...(mentionCandidates && mentionCandidates.length > 0
      ? [{ label: "Mention someone", icon: AtSign, run: insertMentionTrigger }]
      : []),
  ];

  return (
    <div className={cn("rounded-md border border-border bg-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50", className)}>
      <div className="flex items-center gap-0.5 border-b border-border px-1 py-1">
        <div role="tablist" aria-label={`${label} editor mode`} className="mr-1 flex items-center gap-0.5">
          {(["write", "preview"] as const).map((entry) => (
            <button
              key={entry}
              type="button"
              role="tab"
              aria-selected={mode === entry}
              onClick={() => setMode(entry)}
              className={cn(
                "h-7 rounded px-2 text-xs font-medium capitalize transition-colors",
                mode === entry ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {entry}
            </button>
          ))}
        </div>
        {mode === "write"
          ? tools.map((tool) => (
              <button
                key={tool.label}
                type="button"
                onClick={tool.run}
                disabled={disabled}
                aria-label={tool.label}
                title={tool.label}
                className="hidden h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 sm:inline-flex"
              >
                <tool.icon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ))
          : null}
        <span className="ml-auto hidden pr-1 text-[11px] text-muted-foreground sm:inline">Markdown supported</span>
      </div>

      <div className="relative">
        {mode === "write" ? (
          <textarea
            id={id}
            ref={ref}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
              updateMention(event.target.value, event.target.selectionStart ?? event.target.value.length);
            }}
            onKeyDown={handleKeyDown}
            onClick={(event) => updateMention(value, event.currentTarget.selectionStart ?? value.length)}
            onBlur={() => setTimeout(() => setMention(null), 150)}
            maxLength={maxLength}
            rows={rows}
            placeholder={placeholder}
            disabled={disabled}
            autoFocus={autoFocus}
            aria-label={label}
            aria-autocomplete={mentionCandidates ? "list" : undefined}
            aria-expanded={suggestions.length > 0}
            className="block w-full resize-y bg-transparent px-3 py-2 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-60"
          />
        ) : (
          <div className="min-h-24 px-3 py-2" aria-live="polite">
            {value.trim() ? <ForumMarkdown body={value} /> : <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>}
          </div>
        )}

        {mode === "write" && suggestions.length > 0 ? (
          <ul
            role="listbox"
            aria-label="Mention someone"
            className="absolute left-2 top-full z-30 mt-1 w-64 overflow-hidden rounded-md border border-border bg-popover py-1 shadow-lg"
          >
            {suggestions.map((candidate, index) => (
              <li key={candidate.id} role="option" aria-selected={index === highlight}>
                <button
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    pickMention(candidate);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm",
                    index === highlight ? "bg-accent text-foreground" : "text-foreground hover:bg-accent/60",
                  )}
                >
                  <AtSign className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{candidate.name}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
