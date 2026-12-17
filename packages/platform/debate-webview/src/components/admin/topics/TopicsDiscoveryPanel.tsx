"use client";

/**
 * @fileoverview Admin card: research new LD / PF / Policy (HS + college)
 * resolutions with QwkSearch + an LLM, or check the official NSDA topics
 * page for announcements missing from D1 (plus potential LD/PF voting pairs
 * with release dates and local thumbs), then approve into the same
 * `debate_topic_years` list `/topics` already reads.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, ThumbsDown, ThumbsUp } from "lucide-react";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";
import {
  readNsdaPotentialVotes,
  setNsdaPotentialVote,
  writeNsdaPotentialVotes,
  type NsdaPotentialVote,
} from "./nsda-potential-votes";

const DISCOVER = "/api/admin/topics/discover";
const CHECK_NSDA = "/api/admin/topics/check-nsda";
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

interface NsdaPotentialTopic {
  id: string;
  format: "ld" | "pf";
  year: number;
  cycle: string;
  cycleLabel: string;
  option: 1 | 2;
  topic: string;
  announceDisplay: string;
  announceAtIso: string;
}

interface DiscoverPayload {
  candidates: TopicCandidate[];
  potentialTopics?: NsdaPotentialTopic[];
  searches?: Array<{ query: string; title?: string; url?: string }>;
  existingYears?: number[];
  warnings?: string[];
  extractedCount?: number;
  matchedCount?: number;
  sourceUrl?: string;
  pageTextChars?: number;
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
 * ones into the live topics catalog; NSDA check also lists potential pairs.
 */
export function TopicsDiscoveryPanel() {
  const [candidates, setCandidates] = useState<TopicCandidate[]>([]);
  const [potentialTopics, setPotentialTopics] = useState<NsdaPotentialTopic[]>([]);
  const [potentialVotes, setPotentialVotes] = useState<Record<string, NsdaPotentialVote>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [warnings, setWarnings] = useState<string[]>([]);
  const [searchCount, setSearchCount] = useState(0);
  const [existingYears, setExistingYears] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<"discover" | "nsda" | null>(null);
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    setPotentialVotes(readNsdaPotentialVotes());
  }, []);

  const selectedList = useMemo(
    () => candidates.filter((c) => selected.has(c.id)),
    [candidates, selected],
  );
  const working = busy !== null || approving;

  const applyDiscoverPayload = useCallback((data: DiscoverPayload, mode: "discover" | "nsda") => {
    const next = data.candidates ?? [];
    setCandidates(next);
    setSelected(new Set(next.map((c) => c.id)));
    setWarnings(data.warnings ?? []);
    setSearchCount(data.searches?.length ?? 0);
    setExistingYears(data.existingYears ?? []);
    if (mode === "nsda") {
      const potentials = data.potentialTopics ?? [];
      setPotentialTopics(potentials);
      const extracted = data.extractedCount ?? next.length;
      const matched = data.matchedCount ?? 0;
      setNotice(
        next.length === 0
          ? `NSDA check: no new catalog topics (extracted ${extracted}, already in catalog ${matched}); ${potentials.length} potential LD/PF option${potentials.length === 1 ? "" : "s"}.`
          : `NSDA check: ${next.length} new catalog candidate${next.length === 1 ? "" : "s"} (extracted ${extracted}, already in catalog ${matched}); ${potentials.length} potential LD/PF option${potentials.length === 1 ? "" : "s"}.`,
      );
    } else {
      setPotentialTopics([]);
      setNotice(
        next.length === 0
          ? "No new topics found beyond what the catalog already has."
          : `Found ${next.length} candidate${next.length === 1 ? "" : "s"} to review.`,
      );
    }
  }, []);

  const discover = useCallback(async () => {
    setBusy("discover");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(DISCOVER, { method: "POST", credentials: "include" });
      const data = (await res.json()) as DiscoverPayload;
      if (!res.ok) throw new Error(data?.error || "Could not research topics");
      applyDiscoverPayload(data, "discover");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }, [applyDiscoverPayload]);

  const checkNsda = useCallback(async () => {
    setBusy("nsda");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(CHECK_NSDA, { method: "POST", credentials: "include" });
      const data = (await res.json()) as DiscoverPayload;
      if (!res.ok) throw new Error(data?.error || "Could not check NSDA topics");
      applyDiscoverPayload(data, "nsda");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }, [applyDiscoverPayload]);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const votePotential = useCallback((id: string, vote: NsdaPotentialVote) => {
    setPotentialVotes((prev) => {
      const next = setNsdaPotentialVote(prev, id, vote);
      writeNsdaPotentialVotes(next);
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
          QwkSearch plus an LLM, or check{" "}
          <a
            href="https://www.speechanddebate.org/topics/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            speechanddebate.org/topics
          </a>{" "}
          for announcements missing from the catalog (and upcoming potential LD/PF voting pairs with
          release dates), then approve into the same topics list{" "}
          <a href="/topics" className="underline underline-offset-2">
            /topics
          </a>{" "}
          already uses. Does not rewrite the seed JSON — only the live D1 catalog. NSDA check
          reports a diff first; nothing is inserted until you approve. Thumbs on potential topics
          stay in this browser only.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={discover} disabled={working}>
            {busy === "discover" ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
                Researching…
              </>
            ) : (
              "Find new topics"
            )}
          </Button>
          <Button variant="secondary" onClick={checkNsda} disabled={working}>
            {busy === "nsda" ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
                Checking NSDA…
              </>
            ) : (
              "Check NSDA topics"
            )}
          </Button>
          <Button
            variant="outline"
            onClick={approve}
            disabled={working || selectedList.length === 0}
          >
            {approving ? "Approving…" : `Approve selected (${selectedList.length})`}
          </Button>
          {existingYears.length > 0 && (
            <span className="text-muted-foreground text-xs">
              Catalog years: {existingYears.slice(0, 6).join(", ")}
              {existingYears.length > 6 ? "…" : ""}
            </span>
          )}
          {searchCount > 0 && busy === null && (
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

        {potentialTopics.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-medium">Upcoming potential LD / PF topics</h3>
            <p className="text-muted-foreground text-xs">
              Voting-pair options from the NSDA Potential Topics section. Announce dates follow the
              Topic Release Schedule (9:00 a.m. CT). Thumbs are stored in this browser only.
            </p>
            <ul className="divide-border divide-y rounded-md border">
              {potentialTopics.map((topic) => {
                const vote = potentialVotes[topic.id];
                return (
                  <li key={topic.id} className="flex gap-3 p-3">
                    <div className="flex shrink-0 flex-col gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant={vote === "up" ? "default" : "outline"}
                        className="size-8"
                        aria-label={`Thumbs up ${topic.topic}`}
                        aria-pressed={vote === "up"}
                        onClick={() => votePotential(topic.id, "up")}
                      >
                        <ThumbsUp className="size-4" aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant={vote === "down" ? "default" : "outline"}
                        className="size-8"
                        aria-label={`Thumbs down ${topic.topic}`}
                        aria-pressed={vote === "down"}
                        onClick={() => votePotential(topic.id, "down")}
                      >
                        <ThumbsDown className="size-4" aria-hidden />
                      </Button>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">{FORMAT_LABEL[topic.format]}</Badge>
                        <Badge variant="outline">{topic.year}</Badge>
                        <Badge variant="outline">{topic.cycleLabel}</Badge>
                        <Badge variant="outline">Option {topic.option}</Badge>
                      </div>
                      <p className="whitespace-pre-wrap">{topic.topic}</p>
                      <p className="text-muted-foreground text-xs">
                        Announced {topic.announceDisplay}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
