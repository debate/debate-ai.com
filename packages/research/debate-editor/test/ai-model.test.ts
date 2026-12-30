import { describe, it, expect, afterEach, vi } from "vite-plus/test";
import {
  resolveAiModel,
  DEFAULT_MODEL,
  OPENROUTER_FREE_MODEL,
  activeApiKey,
  aiConfigured,
  callLlm,
  LlmError,
} from '../src/editor/ai/llm.js';
import { settings } from '../src/editor/settings.js';

describe('resolveAiModel (custom model override)', () => {
  afterEach(() => settings.set('aiModelOverride', ''));

  it('uses the default when no override is set', () => {
    settings.set('aiModelOverride', '');
    expect(resolveAiModel()).toBe(DEFAULT_MODEL);
  });

  it('uses a well-formed override verbatim', () => {
    settings.set('aiModelOverride', 'claude-opus-4-8');
    expect(resolveAiModel()).toBe('claude-opus-4-8');
  });

  it('reverts to the default on a malformed override', () => {
    for (const bad of ['  ', 'x', 'has space', 'bad/slash']) {
      settings.set('aiModelOverride', bad);
      expect(resolveAiModel(), `bad="${bad}"`).toBe(DEFAULT_MODEL);
    }
  });

  it('trims surrounding whitespace', () => {
    settings.set('aiModelOverride', '  claude-sonnet-4-6  ');
    expect(resolveAiModel()).toBe('claude-sonnet-4-6');
  });
});

describe('resolveAiModel (OpenRouter provider)', () => {
  afterEach(() => {
    settings.set('aiProvider', 'anthropic');
    settings.set('openrouterModel', '');
    settings.set('aiModelOverride', '');
  });

  it('always returns the free-model router, whatever openrouterModel holds', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('openrouterModel', 'anthropic/claude-sonnet-4-6');
    expect(resolveAiModel()).toBe(OPENROUTER_FREE_MODEL);
  });

  it('ignores a slash-form openrouterModel and still uses the free router', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('openrouterModel', 'anthropic/claude-sonnet-4-6');
    expect(resolveAiModel()).toBe(OPENROUTER_FREE_MODEL);
  });

  it('ignores whitespace around a stored openrouterModel', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('openrouterModel', '  anthropic/claude-sonnet-4-6  ');
    expect(resolveAiModel()).toBe(OPENROUTER_FREE_MODEL);
  });

  it('still returns the free router when openrouterModel is empty', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('openrouterModel', '');
    expect(resolveAiModel()).toBe(OPENROUTER_FREE_MODEL);
  });

  it('ignores aiModelOverride when provider is openrouter', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('openrouterModel', 'mistral/mistral-7b');
    settings.set('aiModelOverride', 'claude-opus-4-8');
    expect(resolveAiModel()).toBe(OPENROUTER_FREE_MODEL);
  });
});

describe('activeApiKey', () => {
  afterEach(() => {
    settings.set('aiProvider', 'anthropic');
    settings.set('anthropicApiKey', '');
    settings.set('openrouterApiKey', '');
  });

  it('returns the anthropicApiKey by default (when provider is anthropic)', () => {
    settings.set('aiProvider', 'anthropic');
    settings.set('anthropicApiKey', 'sk-ant-test-key-123');
    expect(activeApiKey()).toBe('sk-ant-test-key-123');
  });

  it('returns the openrouterApiKey when provider is openrouter', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('openrouterApiKey', 'sk-or-test-key-456');
    expect(activeApiKey()).toBe('sk-or-test-key-456');
  });

  it('trims whitespace from anthropic key', () => {
    settings.set('aiProvider', 'anthropic');
    settings.set('anthropicApiKey', '  sk-ant-test-key-123  ');
    expect(activeApiKey()).toBe('sk-ant-test-key-123');
  });

  it('trims whitespace from openrouter key', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('openrouterApiKey', '  sk-or-test-key-456  ');
    expect(activeApiKey()).toBe('sk-or-test-key-456');
  });

  it('ignores the openrouter key when provider is anthropic', () => {
    settings.set('aiProvider', 'anthropic');
    settings.set('anthropicApiKey', 'sk-ant-active');
    settings.set('openrouterApiKey', 'sk-or-ignored');
    expect(activeApiKey()).toBe('sk-ant-active');
  });

  it('ignores the anthropic key when provider is openrouter', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('anthropicApiKey', 'sk-ant-ignored');
    settings.set('openrouterApiKey', 'sk-or-active');
    expect(activeApiKey()).toBe('sk-or-active');
  });

  it('returns empty string when the active provider has no key', () => {
    settings.set('aiProvider', 'anthropic');
    settings.set('anthropicApiKey', '');
    expect(activeApiKey()).toBe('');
  });
});

describe('aiConfigured', () => {
  afterEach(() => {
    settings.set('aiProvider', 'anthropic');
    settings.set('aiFeaturesEnabled', false);
    settings.set('anthropicApiKey', '');
    settings.set('openrouterApiKey', '');
  });

  it('returns false when aiFeaturesEnabled is false, even with a key', () => {
    settings.set('aiFeaturesEnabled', false);
    settings.set('anthropicApiKey', 'sk-ant-test-key-123');
    expect(aiConfigured()).toBe(false);
  });

  it('returns false when enabled but no anthropic key is set', () => {
    settings.set('aiProvider', 'anthropic');
    settings.set('aiFeaturesEnabled', true);
    settings.set('anthropicApiKey', '');
    expect(aiConfigured()).toBe(false);
  });

  it('returns false when enabled but no openrouter key is set', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('aiFeaturesEnabled', true);
    settings.set('openrouterApiKey', '');
    expect(aiConfigured()).toBe(false);
  });

  it('returns true when enabled and anthropic key is set', () => {
    settings.set('aiProvider', 'anthropic');
    settings.set('aiFeaturesEnabled', true);
    settings.set('anthropicApiKey', 'sk-ant-test-key-123');
    expect(aiConfigured()).toBe(true);
  });

  it('returns true when enabled and openrouter key is set', () => {
    settings.set('aiProvider', 'openrouter');
    settings.set('aiFeaturesEnabled', true);
    settings.set('openrouterApiKey', 'sk-or-test-key-456');
    expect(aiConfigured()).toBe(true);
  });

  it('returns false when enabled but key is only whitespace', () => {
    settings.set('aiProvider', 'anthropic');
    settings.set('aiFeaturesEnabled', true);
    settings.set('anthropicApiKey', '   ');
    expect(aiConfigured()).toBe(false);
  });

  it('ignores the inactive provider key', () => {
    settings.set('aiProvider', 'anthropic');
    settings.set('aiFeaturesEnabled', true);
    settings.set('anthropicApiKey', 'sk-ant-test-key-123');
    settings.set('openrouterApiKey', ''); // inactive provider's key
    expect(aiConfigured()).toBe(true);
  });
});

describe('callLlm (OpenRouter free-model router)', () => {
  afterEach(() => {
    settings.set('aiProvider', 'anthropic');
    settings.set('openrouterApiKey', '');
    settings.set('openrouterModel', '');
    settings.set('aiFeaturesEnabled', false);
  });

  it('sends every OpenRouter call to the free router even when no model is stored', async () => {
    settings.set('aiFeaturesEnabled', true);
    settings.set('aiProvider', 'openrouter');
    settings.set('openrouterApiKey', 'sk-test');
    settings.set('openrouterModel', '');
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const reply = await callLlm({ apiKey: 'sk-test', messages: [{ role: 'user', content: 'hi' }] });
      expect(reply.text).toBe('ok');
      const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}')) as { model?: string };
      expect(body.model).toBe(OPENROUTER_FREE_MODEL);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
