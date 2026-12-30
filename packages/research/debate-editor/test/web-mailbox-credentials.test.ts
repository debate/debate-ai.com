import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { __resetAccountSyncForTests, setAccountSyncSession } from '../src/editor/collab/account-sync';
import {
  __resetWebMailboxForTests,
  onWebPairingUnauthorized,
  webPairingConfigure,
  webPairingSend,
} from '../src/editor/pairing/web-mailbox';
import { webOwnPublicCode } from '../src/editor/pairing/web-pairing-crypto';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('web mailbox obtains the signed-in account', () => {
  beforeEach(() => {
    __resetAccountSyncForTests();
    __resetWebMailboxForTests();
  });

  afterEach(() => {
    __resetWebMailboxForTests();
    __resetAccountSyncForTests();
    vi.unstubAllGlobals();
  });

  it('refreshes credentials before polling and sends the session cookie', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/account')) return json({ signedIn: true, email: 'ada@example.com', name: 'Ada' });
      if (url.includes('/messages')) return json({ messages: [] });
      if (url.includes('/stream')) return new Response('', { status: 200 });
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    await webPairingConfigure({
      enabled: true,
      displayName: 'Ada',
      schemaVersion: '1',
      minReceiverVersion: '',
      pollSeconds: 30,
      relayUrl: '',
      relayToken: '',
    });

    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/account'))).toBe(true);
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/messages'))).toBe(true);
    });

    const messageCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/messages') && !String(url).includes('/account')) as
      | [RequestInfo | URL, RequestInit?]
      | undefined;
    expect(messageCall?.[1]).toEqual(expect.objectContaining({ credentials: 'same-origin' }));
    const headers = messageCall?.[1]?.headers as Record<string, string> | undefined;
    expect(headers?.Authorization).toBeUndefined();
  });

  it('retries a 401 after refreshing the account and does not require a stored token', async () => {
    setAccountSyncSession({ email: 'ada@example.com', name: 'Ada' });
    let messageGets = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/account')) return json({ signedIn: true, email: 'ada@example.com', name: 'Ada' });
      if (url.includes('/messages') && (!init?.method || init.method === 'GET')) {
        messageGets += 1;
        if (messageGets === 1) return json({ detail: 'sign in' }, 401);
        return json({ messages: [] });
      }
      if (url.includes('/stream')) return new Response('', { status: 200 });
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    const unauthorized = vi.fn();
    onWebPairingUnauthorized(unauthorized);

    await webPairingConfigure({
      enabled: true,
      displayName: 'Ada',
      schemaVersion: '1',
      minReceiverVersion: '',
      pollSeconds: 30,
      relayUrl: '',
      relayToken: '',
    });

    await vi.waitFor(() => expect(messageGets).toBeGreaterThanOrEqual(2));
    expect(unauthorized).not.toHaveBeenCalled();
  });

  it('sends with the account credential after a silent refresh', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/account')) return json({ signedIn: true, email: 'ada@example.com', name: 'Ada' });
      if (url.includes('/messages') && init?.method === 'POST') return json({ msgId: 'm1' });
      return json({ messages: [] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const recipient = await webOwnPublicCode();
    const result = await webPairingSend({
      recipientCodes: [recipient],
      item: { label: 'Card', type: 'card', sliceJson: {} },
    });
    expect(result.authFail).toBe(0);
    const post = fetchMock.mock.calls.find((call) => (call as [unknown, RequestInit?])[1]?.method === 'POST') as
      | [RequestInfo | URL, RequestInit?]
      | undefined;
    expect(post?.[1]).toEqual(expect.objectContaining({ credentials: 'same-origin' }));
    const headers = post?.[1]?.headers as Record<string, string> | undefined;
    expect(headers?.Authorization).toBeUndefined();
  });
});
