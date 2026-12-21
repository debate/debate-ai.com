"use client";

/**
 * @fileoverview Prediction markets — bet play-money points or real US cents on
 * who wins a debate, who wins a tournament, and whose team rating goes up.
 *
 * One read (`GET /api/predictions?currency=`) fills the page for the chosen
 * currency: the viewer's wallet, the open markets, recently settled ones, and
 * the richest wallets. Play money grants 1,000 points on first visit; real
 * money uses the shared file-market wallet, funded with the site's $10 Stripe
 * Payment Link. Every bet, new market or settlement refreshes the board.
 *
 * The site's own (play-money) preset markets come first. Pricing and
 * settlement are the `debate-predictions` package; the routes are
 * `apps/debate-ai.com/app/api/predictions`.
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Coins, DollarSign, History, Loader2, Plus, TrendingUp, Trophy } from "lucide-react";
import {
  KIND_LABELS,
  PRESET_DIVISIONS,
  formatCents,
  formatPoints,
  formatStake,
  type MarketCurrency,
  type MarketKind,
  type PredictionBoardResponse,
} from "../index";
import { fetchPredictionBoard, startPredictionTopUp } from "../client";

import { cn } from "./cn";
import { FeaturedMarkets } from "./FeaturedMarkets";
import { MarketCard } from "./MarketCard";
import { NewMarketForm } from "./NewMarketForm";

type Filter = "all" | MarketKind;

function Block({
  title,
  icon,
  description,
  action,
  children,
}: {
  title: string;
  icon: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground shadow-sm">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 text-muted-foreground" aria-hidden="true">
            {icon}
          </span>
          <div>
            <h2 className="text-base font-semibold leading-none">{title}</h2>
            {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
          </div>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function PredictionMarketsPanel({ className }: { className?: string }) {
  const [currency, setCurrency] = useState<MarketCurrency>("play");
  const [board, setBoard] = useState<PredictionBoardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [division, setDivision] = useState(PRESET_DIVISIONS[0].dataset);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [topUpPending, setTopUpPending] = useState(false);

  const load = useCallback(async (nextCurrency: MarketCurrency = currency) => {
    try {
      setBoard(await fetchPredictionBoard(nextCurrency));
      setNow(Math.floor(Date.now() / 1000));
      setError(null);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not load the markets.");
    }
  }, [currency]);

  useEffect(() => {
    void load(currency);
  }, [currency, load]);

  const { featured, open, settled } = useMemo(() => {
    const all = board?.markets ?? [];
    const markets = all.filter((market) => filter === "all" || market.kind === filter);
    return {
      featured: all.filter((market) => market.status === "open" && market.preset),
      open: markets.filter((market) => market.status === "open" && !market.preset),
      settled: markets.filter((market) => market.status !== "open"),
    };
  }, [board?.markets, filter]);

  async function handleTopUp(id: "usd-10") {
    setTopUpPending(true);
    try {
      const back = `${window.location.pathname}${window.location.search}`.replace(/[?&]topup=[^&]*/g, "");
      const { url } = await startPredictionTopUp(id, back);
      window.location.assign(url);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not start the payment.");
      setTopUpPending(false);
    }
  }

  if (!board) {
    return error ? (
      <p role="alert" className={cn("text-sm text-destructive", className)}>
        {error}{" "}
        <button type="button" onClick={() => void load()} className="font-medium underline">
          Try again
        </button>
      </p>
    ) : (
      <p className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading the markets…
      </p>
    );
  }

  const { viewer, wallet } = board;
  const isUsd = currency === "usd";

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Money type">
        {(
          [
            { id: "play" as const, label: "Play money", icon: <Coins className="h-3.5 w-3.5" aria-hidden="true" /> },
            { id: "usd" as const, label: "Real money", icon: <DollarSign className="h-3.5 w-3.5" aria-hidden="true" /> },
          ] as const
        ).map((option) => (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={currency === option.id}
            onClick={() => {
              setCreating(false);
              setCurrency(option.id);
            }}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
              currency === option.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:bg-accent",
            )}
          >
            {option.icon}
            {option.label}
          </button>
        ))}
      </div>

      <Block
        title={isUsd ? "Your wallet" : "Your points"}
        icon={isUsd ? <DollarSign className="h-4 w-4" /> : <Coins className="h-4 w-4" />}
        description={
          isUsd
            ? "Real-money stakes use your Debate AI wallet (US cents). Fund it with the $10 Stripe credit — the same link as the file market."
            : "Points are play money: everyone starts with 1,000, and they can't be bought or cashed out."
        }
        action={
          wallet ? (
            <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold tabular-nums text-primary">
              {formatStake(wallet.balance, currency)}
            </span>
          ) : null
        }
      >
        {!viewer ? (
          <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            <a href="/login" className="font-medium text-primary hover:underline">
              Sign in
            </a>{" "}
            {isUsd ? "to fund a wallet and start betting with real money." : "to get your 1,000 points and start betting."}
          </p>
        ) : viewer.isAnonymous ? (
          <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            Guest accounts can watch the markets. Create an account to{" "}
            {isUsd ? "use real money." : "get your 1,000 points."}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {isUsd
                ? "Buy shares in an outcome; each share pays $0.01 if it happens. Prices are the market's odds and move with every bet."
                : "Buy shares in an outcome; each share pays 1 point if it happens. Prices are the market's odds and move with every bet."}
            </p>
            {isUsd ? (
              <div className="flex flex-wrap gap-2">
                {board.topUps.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!board.topUpsEnabled || topUpPending}
                    onClick={() => void handleTopUp(option.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {topUpPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                    Add {option.label}
                  </button>
                ))}
                <p className="w-full text-xs text-muted-foreground">
                  {board.topUpsEnabled
                    ? "Pay securely with Stripe. The same $10 credit funds file purchases and real-money prediction stakes."
                    : "Adding money isn't available on this site yet."}
                </p>
              </div>
            ) : null}
          </div>
        )}
      </Block>

      {!isUsd ? (
        <FeaturedMarkets
          markets={featured}
          wallet={wallet}
          now={now}
          division={division}
          onDivisionChange={setDivision}
          onChanged={() => void load()}
          section={({ title, icon, description, action, children }) => (
            <Block key={title} title={title} icon={icon} description={description} action={action}>
              {children}
            </Block>
          )}
        />
      ) : null}

      <Block
        title="More open markets"
        icon={<TrendingUp className="h-4 w-4" />}
        action={
          wallet && !creating ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Open a market
            </button>
          ) : null
        }
      >
        {creating ? (
          <NewMarketForm
            currency={currency}
            onCancel={() => setCreating(false)}
            onCreated={() => {
              setCreating(false);
              void load();
            }}
          />
        ) : null}

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Market type">
          {(["all", "debate", "tournament", "rating"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={filter === option}
              onClick={() => setFilter(option)}
              className={cn(
                "h-7 rounded-full border px-3 text-xs font-medium",
                filter === option ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-accent",
              )}
            >
              {option === "all" ? "All" : KIND_LABELS[option]}
            </button>
          ))}
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No {isUsd ? "real-money " : ""}markets opened by members here yet.{wallet ? " Open the first one." : ""}
          </p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {open.map((market) => (
              <MarketCard key={market.id} market={market} wallet={wallet} now={now} onChanged={() => void load()} />
            ))}
          </div>
        )}
      </Block>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Block title="Settled" icon={<History className="h-4 w-4" />}>
          {settled.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing has settled yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {settled.map((market) => (
                <MarketCard key={market.id} market={market} wallet={wallet} now={now} onChanged={() => void load()} />
              ))}
            </div>
          )}
        </Block>

        <Block title="Top forecasters" icon={<Trophy className="h-4 w-4" />}>
          {board.leaders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {isUsd ? "No funded wallets yet." : "No one has a wallet yet."}
            </p>
          ) : (
            <ol className="flex flex-col gap-1.5 text-sm">
              {board.leaders.map((leader, index) => (
                <li
                  key={leader.id}
                  className={cn("flex items-center justify-between gap-2", leader.id === viewer?.id && "font-semibold text-primary")}
                >
                  <span className="truncate">
                    <span className="mr-2 tabular-nums text-muted-foreground">{index + 1}.</span>
                    {leader.id === viewer?.id ? "You" : null}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {isUsd ? formatCents(leader.balance) : formatPoints(leader.balance)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Block>
      </div>
    </div>
  );
}
