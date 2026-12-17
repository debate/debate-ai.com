'use client';

/**
 * @file preview-code.tsx
 * @description Preview | Code chrome for Features docs examples — same pattern
 * as Untitled UI component docs, styled with Debate AI / Fumadocs tokens.
 */
import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

type Pane = 'preview' | 'code';

export function PreviewCode({
  code,
  language = 'ts',
  title,
  children,
}: {
  /** Source shown in the Code tab. */
  code: string;
  language?: string;
  /** Optional label beside the Preview/Code tabs. */
  title?: string;
  /** Preview pane contents (diagram, sample response, short prose). */
  children: ReactNode;
}) {
  const [pane, setPane] = useState<Pane>('preview');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can fail in locked-down contexts; leave the button idle.
    }
  };

  return (
    <div
      className="preview-code not-prose my-6 overflow-hidden rounded-xl border border-fd-border bg-fd-card/30"
      data-preview-code=""
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fd-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-3">
          {title ? (
            <span className="truncate text-sm font-semibold text-fd-foreground">{title}</span>
          ) : null}
          <div role="tablist" aria-label="Preview or code" className="inline-flex rounded-lg bg-fd-muted/60 p-0.5">
            <TabButton active={pane === 'preview'} onClick={() => setPane('preview')}>
              Preview
            </TabButton>
            <TabButton active={pane === 'code'} onClick={() => setPane('code')}>
              Code
            </TabButton>
          </div>
        </div>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
        >
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="p-4" role="tabpanel">
        {pane === 'preview' ? (
          <div className="text-sm leading-relaxed text-fd-foreground [&_pre]:m-0">{children}</div>
        ) : (
          <pre className="overflow-x-auto rounded-lg bg-fd-secondary/40 p-3 text-xs leading-relaxed text-fd-foreground">
            <code className={`language-${language}`}>{code}</code>
          </pre>
        )}
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
        active
          ? 'bg-fd-background text-fd-foreground shadow-sm'
          : 'text-fd-muted-foreground hover:text-fd-foreground'
      }`}
    >
      {children}
    </button>
  );
}
