import { describe, expect, it } from "vite-plus/test";
import {
  MAX_HEADING_LENGTH,
  MAX_OUTLINE_ENTRIES,
  outlineFromHtml,
  sanitizeOutline,
} from "../src/outline";
import { MAX_PRICE_CENTS, MIN_PRICE_CENTS, dollarsToCents, formatCents, parseSellRequest, validatePriceCents } from "../src/pricing";
import { TOP_UPS, TOP_UP_PURPOSE, topUpById, topUpCheckoutUrl, topUpForEvent } from "../src/topups";

describe("outlineFromHtml edge cases", () => {
  it("returns nothing for empty or heading-free input", () => {
    expect(outlineFromHtml("")).toEqual([]);
    expect(outlineFromHtml("<p>just a card</p>")).toEqual([]);
  });

  it("matches tags case-insensitively and tolerates attributes and spaced closers", () => {
    expect(outlineFromHtml('<H2 CLASS="x">Hat</H2 >')).toEqual([{ level: 2, text: "Hat" }]);
    expect(outlineFromHtml('<H3 CLASS="x">Block</H3 >')).toEqual([{ level: 3, text: "Block" }]);
  });

  it("does not close a heading with a mismatched level", () => {
    expect(outlineFromHtml("<h1>Open</h2>")).toEqual([]);
  });

  it("collapses whitespace and newlines inside a heading", () => {
    expect(outlineFromHtml("<h4>  one\n\t two   <b>three</b> </h4>")).toEqual([{ level: 4, text: "one two three" }]);
  });

  it("leaves unknown or out-of-range entities untouched", () => {
    expect(outlineFromHtml("<h1>&bogus; &#0; &#x110000; &#99999999999;</h1>")[0].text).toBe("&bogus; &#0; &#x110000; &#99999999999;");
  });

  it("decodes named entities regardless of case", () => {
    expect(outlineFromHtml("<h1>&AMP; &Lt;b&Gt; &quot;q&quot; &apos;a&apos;&nbsp;z</h1>")[0].text).toBe(`& <b> "q" 'a' z`);
  });

  it("stops at the entry cap", () => {
    const html = Array.from({ length: MAX_OUTLINE_ENTRIES + 25 }, (_, i) => `<h3>H${i}</h3>`).join("");
    const entries = outlineFromHtml(html);
    expect(entries).toHaveLength(MAX_OUTLINE_ENTRIES);
    expect(entries[MAX_OUTLINE_ENTRIES - 1].text).toBe(`H${MAX_OUTLINE_ENTRIES - 1}`);
  });
});

describe("sanitizeOutline edge cases", () => {
  it("accepts an empty array", () => {
    expect(sanitizeOutline([])).toEqual([]);
  });

  it("rejects non-numeric, fractional and string levels", () => {
    expect(sanitizeOutline([{ level: "1", text: "a" }, { level: 1.5, text: "b" }, { level: 0, text: "c" }])).toEqual([]);
  });

  it("drops whitespace-only and non-string text", () => {
    expect(sanitizeOutline([{ level: 1, text: "   " }, { level: 1, text: 5 }, "str", 7, undefined])).toEqual([]);
  });

  it("caps heading length and entry count", () => {
    const [entry] = sanitizeOutline([{ level: 2, text: "y".repeat(MAX_HEADING_LENGTH * 3) }])!;
    expect(entry.text).toHaveLength(MAX_HEADING_LENGTH);
    const many = Array.from({ length: MAX_OUTLINE_ENTRIES + 10 }, () => ({ level: 1, text: "x" }));
    expect(sanitizeOutline(many)).toHaveLength(MAX_OUTLINE_ENTRIES);
  });

  it("does not count dropped entries toward the cap", () => {
    const junk = Array.from({ length: 50 }, () => null);
    const good = Array.from({ length: MAX_OUTLINE_ENTRIES }, () => ({ level: 3, text: "ok" }));
    expect(sanitizeOutline([...junk, ...good])).toHaveLength(MAX_OUTLINE_ENTRIES);
  });
});

describe("pricing edge cases", () => {
  it("formats rounding and large values", () => {
    expect(formatCents(1)).toBe("$0.01");
    expect(formatCents(MAX_PRICE_CENTS)).toBe("$500.00");
    expect(formatCents(123456789)).toBe("$1234567.89");
  });

  it("parses dollar inputs with odd whitespace and trailing dot", () => {
    expect(dollarsToCents("  $5.  ")).toBe(500);
    expect(dollarsToCents("")).toBeNull();
    expect(dollarsToCents("$")).toBeNull();
    expect(dollarsToCents(".5")).toBeNull();
    expect(dollarsToCents("1e3")).toBeNull();
    expect(dollarsToCents("$$5")).toBeNull();
    expect(dollarsToCents("0")).toBe(0);
    expect(dollarsToCents("0.10")).toBe(10);
    expect(dollarsToCents("19.99")).toBe(1999);
  });

  it("rejects NaN, Infinity, null, booleans and objects as prices", () => {
    for (const bad of [NaN, Infinity, -Infinity, null, undefined, true, {}, []]) {
      expect(validatePriceCents(bad).ok).toBe(false);
    }
    expect(validatePriceCents(-100)).toMatchObject({ ok: false });
  });

  it("names the limit that was crossed", () => {
    const low = validatePriceCents(MIN_PRICE_CENTS - 1);
    const high = validatePriceCents(MAX_PRICE_CENTS + 1);
    expect(low).toEqual({ ok: false, error: "The lowest price is $0.50." });
    expect(high).toEqual({ ok: false, error: "The highest price is $500.00." });
  });

  it("parseSellRequest rejects bad payload shapes", () => {
    for (const bad of [null, undefined, "str", 5]) {
      expect(parseSellRequest(bad)).toEqual({ ok: false, error: "Invalid request." });
    }
    for (const id of [0, -1, 1.5, "3", null, NaN]) {
      expect(parseSellRequest({ documentId: id, priceCents: 500 })).toEqual({ ok: false, error: "Pick a file to sell." });
    }
  });

  it("parseSellRequest reports the price error before the outline error", () => {
    const parsed = parseSellRequest({ documentId: 1, priceCents: 1, outline: "bad" });
    expect(parsed.ok).toBe(false);
    expect((parsed as { error: string }).error).toMatch(/lowest price/);
  });

  it("parseSellRequest keeps an empty sanitized outline", () => {
    expect(parseSellRequest({ documentId: 2, priceCents: 500, outline: [] })).toEqual({
      ok: true,
      value: { documentId: 2, priceCents: 500, outline: [] },
    });
    expect(parseSellRequest({ documentId: 2, priceCents: 500, outline: null }).ok).toBe(false);
  });
});

describe("top-up edge cases", () => {
  const [option] = TOP_UPS;
  const paid = (over: Record<string, unknown> = {}) => ({
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_1",
        mode: "payment",
        payment_status: "paid",
        currency: "usd",
        payment_link: "plink_1",
        amount_subtotal: option.amountCents,
        amount_total: option.amountCents,
        client_reference_id: "user_1",
        ...over,
      },
    },
  });

  it("credits a plain paid Payment Link session", () => {
    expect(topUpForEvent(paid())).toEqual({ sessionId: "cs_1", userId: "user_1", topUp: option.id, amountCents: option.amountCents });
  });

  it("also credits async_payment_succeeded", () => {
    expect(topUpForEvent({ ...paid(), type: "checkout.session.async_payment_succeeded" })).not.toBeNull();
  });

  it("ignores other event types and empty events", () => {
    expect(topUpForEvent({ ...paid(), type: "invoice.paid" })).toBeNull();
    expect(topUpForEvent({ type: "checkout.session.completed" })).toBeNull();
    expect(topUpForEvent({ type: "checkout.session.completed", data: {} })).toBeNull();
  });

  it("ignores unpaid, subscription-mode and non-USD sessions", () => {
    expect(topUpForEvent(paid({ payment_status: "unpaid" }))).toBeNull();
    expect(topUpForEvent(paid({ mode: "subscription" }))).toBeNull();
    expect(topUpForEvent(paid({ currency: "eur" }))).toBeNull();
    expect(topUpForEvent(paid({ currency: "USD" }))).not.toBeNull();
  });

  it("ignores a Payment Link for an amount that is not a top-up", () => {
    expect(topUpForEvent(paid({ amount_subtotal: 999 }))).toBeNull();
  });

  it("matches by pre-tax subtotal even when tax raises the total", () => {
    const credit = topUpForEvent(paid({ amount_total: option.amountCents + 83 }));
    expect(credit?.amountCents).toBe(option.amountCents);
  });

  it("falls back to amount_total when there is no subtotal", () => {
    expect(topUpForEvent(paid({ amount_subtotal: undefined }))?.amountCents).toBe(option.amountCents);
  });

  it("needs a user id and a session id", () => {
    expect(topUpForEvent(paid({ client_reference_id: undefined }))).toBeNull();
    expect(topUpForEvent(paid({ client_reference_id: "" }))).toBeNull();
    expect(topUpForEvent(paid({ client_reference_id: 42 }))).toBeNull();
    expect(topUpForEvent(paid({ id: undefined }))).toBeNull();
    expect(topUpForEvent(paid({ id: 7 }))).toBeNull();
  });

  it("recognises legacy metadata-tagged sessions and takes the user id from metadata", () => {
    const legacy = paid({
      payment_link: undefined,
      client_reference_id: undefined,
      metadata: { purpose: TOP_UP_PURPOSE, top_up: option.id, user_id: "user_9" },
    });
    expect(topUpForEvent(legacy)).toEqual({ sessionId: "cs_1", userId: "user_9", topUp: option.id, amountCents: option.amountCents });
  });

  it("ignores legacy sessions with an unknown top-up id or no tag", () => {
    expect(topUpForEvent(paid({ payment_link: undefined, metadata: { purpose: TOP_UP_PURPOSE, top_up: "usd-9999", user_id: "u" } }))).toBeNull();
    expect(topUpForEvent(paid({ payment_link: undefined, metadata: { purpose: "something_else" } }))).toBeNull();
  });

  it("never credits more than the option, and never zero or negative", () => {
    const legacy = (amount: number) =>
      paid({ payment_link: undefined, amount_subtotal: amount, metadata: { purpose: TOP_UP_PURPOSE, top_up: option.id } });
    expect(topUpForEvent(legacy(option.amountCents * 5))?.amountCents).toBe(option.amountCents);
    expect(topUpForEvent(legacy(0))).toBeNull();
    expect(topUpForEvent(legacy(-500))).toBeNull();
    expect(topUpForEvent(legacy(250.9))?.amountCents).toBe(250);
  });

  it("credits the full amount for a legacy session with no amounts", () => {
    const session = paid({
      payment_link: undefined,
      amount_subtotal: undefined,
      amount_total: undefined,
      metadata: { purpose: TOP_UP_PURPOSE, top_up: option.id },
    });
    expect(topUpForEvent(session)?.amountCents).toBe(option.amountCents);
  });

  it("topUpById only matches known ids", () => {
    expect(topUpById(option.id)).toBe(option);
    expect(topUpById("nope")).toBeNull();
    expect(topUpById(undefined)).toBeNull();
    expect(topUpById(10)).toBeNull();
  });

  it("topUpCheckoutUrl tags the user and prefills email, skipping invalid ids", () => {
    const url = new URL(topUpCheckoutUrl(option, { userId: "user_1-a", email: "a+b@x.com" }));
    expect(url.searchParams.get("client_reference_id")).toBe("user_1-a");
    expect(url.searchParams.get("prefilled_email")).toBe("a+b@x.com");

    const bad = new URL(topUpCheckoutUrl(option, { userId: "has space!", email: null }));
    expect(bad.searchParams.has("client_reference_id")).toBe(false);
    expect(bad.searchParams.has("prefilled_email")).toBe(false);

    const tooLong = new URL(topUpCheckoutUrl(option, { userId: "a".repeat(201) }));
    expect(tooLong.searchParams.has("client_reference_id")).toBe(false);
    const maxLen = new URL(topUpCheckoutUrl(option, { userId: "a".repeat(200) }));
    expect(maxLen.searchParams.get("client_reference_id")).toHaveLength(200);
  });
});
