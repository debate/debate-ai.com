"use client";

/**
 * @fileoverview Admin card: research new LD / PF / Policy (HS + college)
 * resolutions with QwkSearch + an LLM, then approve them into the same
 * `debate_topic_years` list `/topics` already reads.
 */

import { useCallback, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

const DISCOVER = "/api/admin/topics/discover";
const APPROVE = "/api/admin/topics/approve";

type TopicFormat = "ld" | "pf" | "policy" | "college";

interface TopicCandidate {
  id: string;
  year: number;
  format: TopicFormat;
  topic: string;
  topic_name?: string;
  emoji?: string;
  category?: string;
  start_month?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  rationale?: string;
}

interface DiscoverPayload {
  candidates: TopicCandidate[];
  searches?: Array<{ query: string; title?: string; url?: string }>;
  existingYears?: number[];
  warnings?: string[];
  error?: string;
}

const FORMAT_LABEL: Record<TopicFormat, string> = {
  ld: "LD",
  pf: "PF",
  policy: "HS Policy",
  college: "College Policy",
};

/**
 * Debate cards → Topics: find newly announced resolutions and join approved
 * ones into the live topics catalog.
 */
export function TopicsDiscoveryPanel() {
  const [candidates, setCandidates] = useState<TopicCandidate[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [warnings, setWarnings] = useState<string[]>([]);
  const [searchCount, setSearchCount] = useState(0);
  const [existingYears, setExistingYears] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [approving, setApproving] = useState(false);

  const selectedList = useMemo(
    () => candidates.filter((c) => selected.has(c.id)),
    [candidates, selected],
  );

  const discover = useCallback(async () => {
    setDiscovering(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(DISCOVER, { method: "POST", credentials: "include" });
      const data = (await res.json()) as DiscoverPayload;
      if (!res.ok) throw new Error(data?.error || "Could not research topics");
      const next = data.candidates ?? [];
      setCandidates(next);
      setSelected(new Set(next.map((c) => c.id)));
      setWarnings(data.warnings ?? []);
      setSearchCount(data.searches?.length ?? 0);
      setExistingYears(data.existingYears ?? []);
      setNotice(
        next.length === 0
          ? "No new topics found beyond what the catalog already has."
          : `Found ${next.length} candidate${next.length === 1 ? "" : "s"} to review.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDiscovering(false);
    }
  }, []);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const approve = useCallback(async () => {
    if (selectedList.length === 0) {
      setError("Select at least one topic to approve.");
      return;
    }
    setApproving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(APPROVE, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidates: selectedList }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not approve topics");
      const approvedIds = new Set(selectedList.map((c) => c.id));
      setCandidates((prev) => prev.filter((c) => !approvedIds.has(c.id)));
      setSelected(new Set());
      const years = Array.isArray(data.years) ? data.years.join(", ") : "";
      setNotice(
        `Approved ${data.approved ?? selectedList.length} topic${(data.approved ?? selectedList.length) === 1 ? "" : "s"}${
          years ? ` into season year(s) ${years}` : ""
        }. They now appear on /topics.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setApproving(false);
    }
  }, [selectedList]);

  return (
    <Card id="topics-discovery">
      <CardHeader>
        <CardTitle>Topics catalog</CardTitle>
        <CardDescription>
          Research newly released LD, PF, and Policy resolutions (high school and college) with
          QwkSearch plus an LLM, then approve them into the same topics list{" "}
          <a href="/topics" className="underline underline-offset-2">
            /topics
          </a>{" "}
          already uses. Does not rewrite the seed JSON — only the live D1 catalog.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={discover} disabled={discovering || approving}>
            {discovering ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
                Researching…
              </>
            ) : (
              "Find new topics"
            )}
          </Button>
          <Button
            variant="outline"
            onClick={approve}
            disabled={discovering || approving || selectedList.length === 0}
          >
            {approving ? "Approving…" : `Approve selected (${selectedList.length})`}
          </Button>
          {existingYears.length > 0 && (
            <span className="text-muted-foreground text-xs">
              Catalog years: {existingYears.slice(0, 6).join(", ")}
              {existingYears.length > 6 ? "…" : ""}
            </span>
          )}
          {searchCount > 0 && !discovering && (
            <span className="text-muted-foreground text-xs">{searchCount} research hits</span>
          )}
        </div>

        {notice && <p className="text-muted-foreground">{notice}</p>}
        {error && <p className="text-destructive">{error}</p>}
        {warnings.length > 0 && (
          <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}

        {candidates.length > 0 && (
          <ul className="divide-border divide-y rounded-md border">
            {candidates.map((candidate) => {
              const checked = selected.has(candidate.id);
              return (
                <li key={candidate.id} className="flex gap-3 p-3">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={checked}
                    onChange={() => toggle(candidate.id)}
                    aria-label={`Select ${candidate.topic_name || candidate.topic}`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{FORMAT_LABEL[candidate.format]}</Badge>
                      <Badge variant="outline">{candidate.year}</Badge>
                      {candidate.start_month && <Badge variant="outline">{candidate.start_month}</Badge>}
                      {candidate.emoji && <span aria-hidden>{candidate.emoji}</span>}
                      {candidate.topic_name && <span className="font-medium">{candidate.topic_name}</span>}
                      {candidate.category && (
                        <span className="text-muted-foreground text-xs">{candidate.category}</span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap">{candidate.topic}</p>
                    {candidate.rationale && (
                      <p className="text-muted-foreground text-xs">{candidate.rationale}</p>
                    )}
                    {candidate.sourceUrl && (
                      <a
                        href={candidate.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-2"
                      >
                        {candidate.sourceTitle || candidate.sourceUrl}
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
