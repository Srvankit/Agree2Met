import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { aiService } from '../../src/services/ai/ai.service.js';
import {
  DisabledAiProvider,
  createConfiguredProvider,
} from '../../src/services/ai/provider.js';
import { setAiProviderOverride } from '../../test-support/test-overrides.js';

describe('AI_PROVIDER=off configuration and fail-closed behavior (12B.4)', () => {
  const originalProvider = env.AI_PROVIDER;

  afterEach(() => {
    env.AI_PROVIDER = originalProvider;
    setAiProviderOverride(aiService, null);
    vi.restoreAllMocks();
  });

  it('createConfiguredProvider returns DisabledAiProvider when AI_PROVIDER=off', async () => {
    env.AI_PROVIDER = 'off';
    const provider = createConfiguredProvider();
    expect(provider).toBeInstanceOf(DisabledAiProvider);
    expect(provider.name).toBe('off');

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await expect(
      provider.generate({
        system: 'test',
        messages: [{ role: 'user', text: 'hi' }],
        maxOutputTokens: 100,
        temperature: 0.2,
        timeoutMs: 1000,
      }),
    ).rejects.toMatchObject({ statusCode: 503, code: 'AI_NOT_CONFIGURED' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('executeAssistance throws 503 AI_NOT_CONFIGURED with zero outbound network calls when provider is off', async () => {
    env.AI_PROVIDER = 'off';
    setAiProviderOverride(aiService, new DisabledAiProvider());

    vi.spyOn(prisma.organizationAiSetting, 'findUnique').mockResolvedValue({
      id: 'setting-1',
      organizationId: 'org-1',
      aiEnabled: true,
      enabledBy: 'user-1',
      enabledAt: new Date(),
      dataNoticeVersion: 'v1',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const settings = await aiService.getOrgAiSettings('org-1');
    expect(settings.providerConfigured).toBe(false);

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await expect(
      aiService.executeAssistance({
        organizationId: 'org-1',
        userId: 'user-1',
        userRole: 'OWNER',
        userName: 'Owner',
        userEmail: 'owner@example.com',
        input: { mode: 'chat', prompt: 'Summarize obligations' },
      }),
    ).rejects.toMatchObject({ statusCode: 503, code: 'AI_NOT_CONFIGURED' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
