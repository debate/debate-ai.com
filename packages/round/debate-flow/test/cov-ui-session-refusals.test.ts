import { beforeEach, describe, expect, it } from "vite-plus/test";

import { seedDoc } from "../src/lib/collab/doc";
import { helloFrom, VERSION_SKEW } from "../src/lib/collab/handshake";
import { merge } from "../src/lib/collab/merge";
import type { WireMessage } from "../src/lib/collab/peerLink";
import { createMemoryNet } from "../src/lib/collab/peerLinkMemory";
import { forgetRoundPeers } from "../src/lib/collab/roundPeers";
import { startCollabSession, type CollabSession } from "../src/lib/collab/session";
import type { CollabDoc } from "../src/lib/collab/types";
import { makeFlowRound } from "../src/lib/model/flow";

const flush = async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

const A = "a".repeat(64);
const B = "b".repeat(64);

beforeEach(() => forgetRoundPeers());

async function host(net: ReturnType<typeof createMemoryNet>, roundId: string, doc: CollabDoc): Promise<CollabSession> {
    let current = doc;
    const session = await startCollabSession({
        createLink: net.create(A),
        roundId,
        appVersion: "1.0.0",
        settings: () => ({ enabled: true, relay: false, listen: false }),
        doc: () => current,
        apply: (incoming) => {
            const r = merge(current, incoming);
            current = r.doc;
            return r.dropped;
        },
    });
    return session!;
}

describe("session refusals", () => {
    it("tells a dialler running another protocol version why it was refused, then hangs up", async () => {
        const net = createMemoryNet();
        const round = makeFlowRound();
        const session = await host(net, round.id, seedDoc(round));
        const ticket = await session.share("editor");

        const raw = await net.create(B)({ discovery: "off", relay: false });
        const conn = await raw.dial(A);
        const got: WireMessage[] = [];
        let closed = false;
        conn.onMessage((m) => got.push(m));
        conn.onClose(() => (closed = true));
        const hello = helloFrom({ endpointId: B, roundId: round.id, role: "editor", appVersion: "1", ticket: ticket.secret });
        conn.send({ ...hello, protocol: 999 } as WireMessage);
        await flush();

        expect(got).toEqual([{ type: "helloAck", ok: false, reason: VERSION_SKEW }]);
        expect(closed).toBe(true);
        await session.stop();
    });

    it("refuses an unknown peer in silence: nothing crosses the wire but the close", async () => {
        const net = createMemoryNet();
        const round = makeFlowRound();
        const session = await host(net, round.id, seedDoc(round));

        const raw = await net.create(B)({ discovery: "off", relay: false });
        const conn = await raw.dial(A);
        const got: WireMessage[] = [];
        let closed = false;
        conn.onMessage((m) => got.push(m));
        conn.onClose(() => (closed = true));
        conn.send(helloFrom({ endpointId: B, roundId: round.id, role: "editor", appVersion: "1", ticket: "wrong" }));
        await flush();

        expect(got).toEqual([]);
        expect(closed).toBe(true);
        await session.stop();
    });
});
