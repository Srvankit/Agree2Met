import { apiClient } from './api';

export type AiModeKey =
  | 'draft-clause'
  | 'explain-clause'
  | 'summarize'
  | 'review-risks'
  | 'chat';

export interface AiExecutionPayload {
  prompt?: string;
  clauseTitle?: string;
  clauseText?: string;
  agreementId?: string;
  categoryId?: string;
  conversationId?: string;
  draftContext?: {
    title?: string;
    categorySlug?: string;
    clauses?: Array<{ sectionNumber?: string; title: string; content: string }>;
  };
}

export interface AiMessageDto {
  id: string;
  conversationId?: string;
  role: 'USER' | 'ASSISTANT';
  mode: AiModeKey;
  content: string;
  structuredResult: Record<string, any> | null;
  status: 'OK' | 'ERROR' | 'BLOCKED';
  errorCode?: string | null;
  feedback?: 'UP' | 'DOWN' | null;
  provider?: string | null;
  model?: string | null;
  latencyMs?: number;
  createdAt: string;
}

export interface AiConversationSummary {
  id: string;
  title: string;
  mode: AiModeKey;
  agreementId: string | null;
  agreement?: { id: string; title: string; referenceNumber: string; status?: string } | null;
  messageCount?: number;
  createdAt?: string;
  updatedAt: string;
}

export interface AiConversationDetail extends AiConversationSummary {
  messages: AiMessageDto[];
}

export interface AiAssistanceResponse {
  conversation: {
    id: string;
    title: string;
    mode: AiModeKey;
    agreementId: string | null;
    updatedAt: string;
  };
  message: AiMessageDto;
  checklist?: {
    hasChecklist: boolean;
    expectedCount: number;
    presentCount: number;
    presentSections: string[];
    missingSections: Array<{
      key: string;
      label: string;
      required: boolean;
      description: string;
    }>;
  };
  disclaimer: string;
}

export interface OrgAiSettingsDto {
  organizationId: string;
  aiEnabled: boolean;
  providerConfigured?: boolean;
  enabledBy: string | null;
  enabledAt: string | null;
  dataNoticeVersion: string;
  disclaimer: string;
  privacyNotice: string;
  limits: {
    userPerHour: number;
    orgPerDay: number;
    maxInputChars: number;
  };
}

const orgHeaders = (organizationId?: string): Record<string, string> =>
  organizationId ? { 'X-Organization-ID': organizationId } : {};

const settingsCacheByOrg = new Map<string, OrgAiSettingsDto>();
const conversationsCacheByOrg = new Map<string, AiConversationSummary[]>();

export const aiService = {
  clearCache(organizationId?: string): void {
    if (organizationId) {
      settingsCacheByOrg.delete(organizationId);
      conversationsCacheByOrg.delete(organizationId);
    } else {
      settingsCacheByOrg.clear();
      conversationsCacheByOrg.clear();
    }
  },

  async runMode(
    mode: AiModeKey,
    payload: AiExecutionPayload,
    organizationId?: string,
    signal?: AbortSignal,
  ): Promise<AiAssistanceResponse> {
    const endpointMap: Record<AiModeKey, string> = {
      'draft-clause': '/ai/draft-clause',
      'explain-clause': '/ai/explain-clause',
      summarize: '/ai/summarize',
      'review-risks': '/ai/review-risks',
      chat: '/ai/chat',
    };
    const res = await apiClient.post(endpointMap[mode], payload, orgHeaders(organizationId), signal);
    if (organizationId) {
      conversationsCacheByOrg.delete(organizationId);
    }
    return res.data;
  },

  draftClause(payload: AiExecutionPayload, organizationId?: string, signal?: AbortSignal) {
    return this.runMode('draft-clause', payload, organizationId, signal);
  },

  explainClause(payload: AiExecutionPayload, organizationId?: string, signal?: AbortSignal) {
    return this.runMode('explain-clause', payload, organizationId, signal);
  },

  summarize(payload: AiExecutionPayload, organizationId?: string, signal?: AbortSignal) {
    return this.runMode('summarize', payload, organizationId, signal);
  },

  reviewRisks(payload: AiExecutionPayload, organizationId?: string, signal?: AbortSignal) {
    return this.runMode('review-risks', payload, organizationId, signal);
  },

  chat(payload: AiExecutionPayload, organizationId?: string, signal?: AbortSignal) {
    return this.runMode('chat', payload, organizationId, signal);
  },

  async listConversations(
    params: { limit?: number; cursor?: string } = {},
    organizationId?: string,
  ): Promise<{ items: AiConversationSummary[]; hasMore: boolean; nextCursor: string | null }> {
    const q = new URLSearchParams();
    if (params.limit) q.set('limit', String(params.limit));
    if (params.cursor) q.set('cursor', params.cursor);
    const qs = q.toString();
    const res = await apiClient.get(`/ai/conversations${qs ? `?${qs}` : ''}`, orgHeaders(organizationId));
    if (organizationId && !params.cursor) {
      conversationsCacheByOrg.set(organizationId, res.data?.items || []);
    }
    return res.data;
  },

  async getConversation(id: string, organizationId?: string): Promise<AiConversationDetail> {
    const res = await apiClient.get(`/ai/conversations/${id}`, orgHeaders(organizationId));
    return res.data;
  },

  async renameConversation(
    id: string,
    title: string,
    organizationId?: string,
  ): Promise<AiConversationSummary> {
    const res = await apiClient.patch(`/ai/conversations/${id}`, { title }, orgHeaders(organizationId));
    if (organizationId) conversationsCacheByOrg.delete(organizationId);
    return res.data;
  },

  async deleteConversation(id: string, organizationId?: string): Promise<{ deleted: boolean; id: string }> {
    const res = await apiClient.delete(`/ai/conversations/${id}`, orgHeaders(organizationId));
    if (organizationId) conversationsCacheByOrg.delete(organizationId);
    return res.data;
  },

  async submitFeedback(
    messageId: string,
    feedback: 'UP' | 'DOWN' | null,
    organizationId?: string,
  ): Promise<{ id: string; feedback: 'UP' | 'DOWN' | null }> {
    const res = await apiClient.post(
      `/ai/messages/${messageId}/feedback`,
      { feedback },
      orgHeaders(organizationId),
    );
    return res.data;
  },

  async getOrgAiSettings(organizationId: string, forceRefresh = false): Promise<OrgAiSettingsDto> {
    if (!forceRefresh && settingsCacheByOrg.has(organizationId)) {
      return settingsCacheByOrg.get(organizationId)!;
    }
    const res = await apiClient.get(`/organizations/${organizationId}/ai-settings`, orgHeaders(organizationId));
    settingsCacheByOrg.set(organizationId, res.data);
    return res.data;
  },

  async updateOrgAiSettings(
    organizationId: string,
    payload: { aiEnabled: boolean; dataNoticeVersion?: string },
  ): Promise<OrgAiSettingsDto> {
    const res = await apiClient.put(`/organizations/${organizationId}/ai-settings`, payload, orgHeaders(organizationId));
    settingsCacheByOrg.set(organizationId, res.data);
    return res.data;
  },
};

if (typeof window !== 'undefined') {
  window.addEventListener('agree2met:clear-workspace-caches', () => {
    aiService.clearCache();
  });
}
