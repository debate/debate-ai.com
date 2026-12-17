"use client";

/**
 * @fileoverview The markdown a forum post is written in, rendered to React
 * elements.
 *
 * A deliberately small dialect — what people type in Discord and on forums —
 * parsed here into elements rather than into an HTML string. Nothing a member
 * writes is ever handed to `dangerouslySetInnerHTML`, so there is no
 * sanitizer to keep up to date: a `<script>` in a post is the text
 * "<script>", and a link is only a link when its URL is `http(s):` or
 * `mailto:`.
 *
 * Blocks: paragraphs (a single newline is a line break), `#`–`###` headings,
 * `>` quotes, `-`/`*` and `1.` lists, fenced code blocks and `---` rules.
 * Inline: `**bold**`, `*italic*`/`_italic_`, `~~strike~~`, `` `code` ``,
 * `||spoiler||`, `[text](url)`, bare URLs and `@[Name](id)` mentions.
 *
 * @module debate-comments/forums/ui/ForumMarkdown
 */

import { Fragment, useState, type ReactNode } from "react";

import { cn } from "../../cn";

/** How deep quotes may nest before the inner `>` is shown as text. */
const MAX_QUOTE_DEPTH = 3;

type Block =
  | { type: "code"; lang: string; text: string }
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "quote"; text: string }
  | { type: "list"; ordered: boolean; start: number; items: string[] }
  | { type: "rule" }
  | { type: "paragraph"; text: string };

const FENCE = /^\s{0,3}```\s*([\w+-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,3})\s+(.+?)\s*#*\s*$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const BULLET = /^\s{0,3}[-*+]\s+(.*)$/;
const ORDERED = /^\s{0,3}(\d{1,9})[.)]\s+(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

/** Whether a line opens some block other than a paragraph. */
function startsBlock(line: string): boolean {
  return FENCE.test(line) || HEADING.test(line) || QUOTE.test(line) || BULLET.test(line) || ORDERED.test(line) || RULE.test(line);
}

/** Splits a post into its blocks. Exported for tests. */
export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i])) {
        body.push(lines[i]);
        i += 1;
      }
      i += 1; // the closing fence, or past the end of an unclosed one
      blocks.push({ type: "code", lang: fence[1] ?? "", text: body.join("\n") });
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      i += 1;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length as 1 | 2 | 3, text: heading[2] });
      i += 1;
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        body.push(QUOTE.exec(lines[i])![1]);
        i += 1;
      }
      blocks.push({ type: "quote", text: body.join("\n") });
      continue;
    }

    const bullet = BULLET.exec(line);
    const ordered = ORDERED.exec(line);
    if (bullet || ordered) {
      const isOrdered = !bullet;
      const marker = isOrdered ? ORDERED : BULLET;
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i];
        const item = marker.exec(current);
        if (item) {
          items.push(isOrdered ? item[2] : item[1]);
        } else if (current.trim() !== "" && /^\s+/.test(current) && items.length > 0) {
          // An indented line under an item continues it.
          items[items.length - 1] += `\n${current.trim()}`;
        } else {
          break;
        }
        i += 1;
      }
      blocks.push({ type: "list", ordered: isOrdered, start: ordered ? Number(ordered[1]) : 1, items });
      continue;
    }

    const body: string[] = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() !== "" && !startsBlock(lines[i])) {
      body.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: "paragraph", text: body.join("\n") });
  }

  return blocks;
}

/** Only these schemes become links; anything else (`javascript:`, `data:`) stays text. */
export function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (/^https?:\/\/[^\s]+$/i.test(url) || /^mailto:[^\s]+$/i.test(url)) return url;
  return null;
}

type InlineRule = {
  pattern: RegExp;
  render: (match: RegExpExecArray, key: string, depth: number) => ReactNode;
  /** Only where the character before the match is not a word character. */
  wordStart?: boolean;
};

const linkClass = "font-medium text-primary underline-offset-2 hover:underline break-words";

const INLINE_RULES: InlineRule[] = [
  {
    pattern: /`([^`\n]+)`/y,
    render: (m, key) => (
      <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-foreground">
        {m[1]}
      </code>
    ),
  },
  {
    pattern: /@\[([^\]\n]{1,80})\]\(([A-Za-z0-9_-]{1,64})\)/y,
    render: (m, key) => (
      <span
        key={key}
        data-mention={m[2]}
        className="rounded bg-primary/10 px-1 font-medium text-primary"
      >
        @{m[1]}
      </span>
    ),
  },
  {
    pattern: /\[([^\]\n]+)\]\(([^)\s]+)\)/y,
    render: (m, key, depth) => {
      const href = safeHref(m[2]);
      if (!href) return <Fragment key={key}>{renderInline(m[1], depth + 1, key)}</Fragment>;
      return (
        <a key={key} href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className={linkClass}>
          {renderInline(m[1], depth + 1, key)}
        </a>
      );
    },
  },
  {
    pattern: /https?:\/\/[^\s<>()]+[^\s<>().,:;"'!?\]]/y,
    wordStart: true,
    render: (m, key) => (
      <a key={key} href={m[0]} target="_blank" rel="noopener noreferrer nofollow ugc" className={linkClass}>
        {m[0]}
      </a>
    ),
  },
  {
    pattern: /\*\*(?=\S)([\s\S]+?)\*\*/y,
    render: (m, key, depth) => (
      <strong key={key} className="font-semibold">
        {renderInline(m[1], depth + 1, key)}
      </strong>
    ),
  },
  {
    pattern: /__(?=\S)([\s\S]+?)__/y,
    wordStart: true,
    render: (m, key, depth) => (
      <strong key={key} className="font-semibold">
        {renderInline(m[1], depth + 1, key)}
      </strong>
    ),
  },
  {
    pattern: /~~(?=\S)([\s\S]+?)~~/y,
    render: (m, key, depth) => <del key={key}>{renderInline(m[1], depth + 1, key)}</del>,
  },
  {
    pattern: /\|\|(?=\S)([\s\S]+?)\|\|/y,
    render: (m, key, depth) => <Spoiler key={key}>{renderInline(m[1], depth + 1, key)}</Spoiler>,
  },
  {
    pattern: /\*(?=[^\s*])([^*\n]+?)\*/y,
    render: (m, key, depth) => <em key={key}>{renderInline(m[1], depth + 1, key)}</em>,
  },
  {
    pattern: /_(?=[^\s_])([^_\n]+?)_(?![A-Za-z0-9])/y,
    wordStart: true,
    render: (m, key, depth) => <em key={key}>{renderInline(m[1], depth + 1, key)}</em>,
  },
];

/** Inline emphasis nests at most this deep; past it the rest is plain text. */
const MAX_INLINE_DEPTH = 6;

/** Renders one run of inline markdown. Newlines become `<br>`. Exported for tests. */
export function renderInline(text: string, depth = 0, keyPrefix = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let plain = "";
  let index = 0;
  let count = 0;

  const flushPlain = () => {
    if (!plain) return;
    const parts = plain.split("\n");
    parts.forEach((part, partIndex) => {
      if (partIndex > 0) out.push(<br key={`${keyPrefix}-br-${count++}`} />);
      if (part) out.push(part);
    });
    plain = "";
  };

  while (index < text.length) {
    let matched = false;
    if (depth < MAX_INLINE_DEPTH) {
      for (const rule of INLINE_RULES) {
        if (rule.wordStart && index > 0 && /[A-Za-z0-9]/.test(text[index - 1])) continue;
        rule.pattern.lastIndex = index;
        const match = rule.pattern.exec(text);
        if (match) {
          flushPlain();
          out.push(rule.render(match, `${keyPrefix}-${count++}`, depth));
          index += match[0].length;
          matched = true;
          break;
        }
      }
    }
    if (!matched) {
      plain += text[index];
      index += 1;
    }
  }
  flushPlain();
  return out;
}

/** Hidden text revealed by a click, Discord's `||spoiler||`. */
function Spoiler({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      role="button"
      tabIndex={revealed ? -1 : 0}
      aria-label={revealed ? undefined : "Spoiler, click to reveal"}
      aria-expanded={revealed}
      onClick={() => setRevealed(true)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setRevealed(true);
        }
      }}
      className={cn(
        "rounded px-0.5 transition-colors",
        revealed ? "bg-muted" : "cursor-pointer bg-foreground/80 text-transparent select-none",
      )}
    >
      {children}
    </span>
  );
}

function renderBlocks(blocks: Block[], quoteDepth: number, keyPrefix: string): ReactNode[] {
  return blocks.map((block, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (block.type) {
      case "code":
        return (
          <pre
            key={key}
            data-lang={block.lang || undefined}
            className="overflow-x-auto rounded-md border border-border bg-muted/60 p-3 font-mono text-xs leading-5 text-foreground"
          >
            <code>{block.text}</code>
          </pre>
        );
      case "heading": {
        const className = cn(
          "font-semibold text-foreground",
          block.level === 1 ? "text-lg" : block.level === 2 ? "text-base" : "text-sm",
        );
        const content = renderInline(block.text, 0, key);
        if (block.level === 1) return <h3 key={key} className={className}>{content}</h3>;
        if (block.level === 2) return <h4 key={key} className={className}>{content}</h4>;
        return <h5 key={key} className={className}>{content}</h5>;
      }
      case "quote":
        return (
          <blockquote key={key} className="border-l-4 border-border pl-3 text-muted-foreground">
            {quoteDepth < MAX_QUOTE_DEPTH
              ? renderBlocks(parseBlocks(block.text), quoteDepth + 1, key)
              : renderInline(block.text, 0, key)}
          </blockquote>
        );
      case "list": {
        const items = block.items.map((item, itemIndex) => (
          <li key={`${key}-${itemIndex}`}>{renderInline(item, 0, `${key}-${itemIndex}`)}</li>
        ));
        return block.ordered ? (
          <ol key={key} start={block.start === 1 ? undefined : block.start} className="list-decimal space-y-0.5 pl-6">
            {items}
          </ol>
        ) : (
          <ul key={key} className="list-disc space-y-0.5 pl-6">
            {items}
          </ul>
        );
      }
      case "rule":
        return <hr key={key} className="border-border" />;
      default:
        return (
          <p key={key} className="break-words">
            {renderInline(block.text, 0, key)}
          </p>
        );
    }
  });
}

export interface ForumMarkdownProps {
  body: string;
  className?: string;
}

/** A post's body, rendered. */
export function ForumMarkdown({ body, className }: ForumMarkdownProps) {
  return (
    <div className={cn("flex flex-col gap-2 text-sm leading-6 text-foreground", className)}>
      {renderBlocks(parseBlocks(body), 0, "b")}
    </div>
  );
}
