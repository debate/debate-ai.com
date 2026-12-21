# @debate-ai/kuest-prediction-market

Vendored [Kuest prediction-market](https://github.com/kuest/prediction-market) engine
modules used by Debate AI play-money and real-money prediction markets.

Kuest itself is a full Polymarket-style CLOB app. This package keeps only the pure
trading math Debate AI needs:

| Module | Role |
| --- | --- |
| `constants` | `ORDER_SIDE`, `ORDER_TYPE`, `OUTCOME_INDEX`, `MICRO_UNIT` |
| `formatters` | Micro-unit conversion and cents helpers (`toMicro`, `fromMicro`, `toCents`) |
| `orders` | `calculateOrderAmounts` for market/limit buy and sell fills |
| `pricing` | Unit-price clamp and cents resolution without an order book |
| `binary-outcome-resolution` | Binary payout / winner helpers |

`@debate-ai/predictions` is the adapter: LMSR still discovers continuous prices and
fills multi-outcome stakes; this package supplies order-amount math and money units
for those fills (especially USD markets).

## License

Upstream is **Kuest Modified MIT with a Commons Clause** (see `LICENSE`). The clause
restricts hosting the Software as a prediction-market/orderbook service without
keeping Kuest's on-chain contracts and orderbook modules. Debate AI vendors the
pricing/order math only and keeps its own LMSR + wallet rails; it does not run
Kuest's CLOB or contracts.

## Refreshing from upstream

1. Check out `kuest/prediction-market` at the desired commit.
2. Copy the modules listed in `upstream.json` into `src/`, rewrite `@/` imports to
   relative package imports, and drop Next.js / blockchain-only call sites.
3. Update `upstream.json` (`commit`, `ingestedAt`) and re-run package tests.
