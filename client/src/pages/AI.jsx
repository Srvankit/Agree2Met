import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  Send,
  Plus,
  MessageSquare,
  Trash2,
  Pencil,
  Check,
  X,
  Copy,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  AlertOctagon,
  AlertTriangle,
  Info,
  ShieldAlert,
  FilePlus2,
  Ban,
} from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { useWorkspace } from '../context/Workspace';
import { Button, Select, Textarea, Input, Skeleton } from '../components/demo/ui';
import { aiDisclaimer } from '../domain/lifecycle';
import { isServiceReal } from '../services/serviceMode';
import { aiService } from '../services/aiService';
import { agreementsService } from '../services/agreementsService';
import s from './pages.module.css';

const MODE_LABEL_TO_KEY = {
  'Draft clause': 'draft-clause',
  'Explain clause': 'explain-clause',
  Summarize: 'summarize',
  'Review for risks': 'review-risks',
  Chat: 'chat',
};

const MODE_KEY_TO_LABEL = {
  'draft-clause': 'Draft clause',
  'explain-clause': 'Explain clause',
  summarize: 'Summarize',
  'review-risks': 'Review for risks',
  chat: 'Chat',
};

const SEVERITY_META = {
  HIGH: { Icon: AlertOctagon, color: 'var(--danger, #dc2626)', bg: 'var(--danger-bg, #fef2f2)', label: 'HIGH risk' },
  MEDIUM: { Icon: AlertTriangle, color: '#d97706', bg: '#fffbeb', label: 'MEDIUM risk' },
  LOW: { Icon: Info, color: 'var(--primary, #2563eb)', bg: 'var(--accent, #eff6ff)', label: 'LOW risk' },
};

const AGREEMENT_PRIVACY_NOTICE =
  'The text of this agreement will be sent to the AI provider (contact details are removed first)';

const FROZEN_AGREEMENT_STATUSES = ['SENT', 'AWAITING_SIGNATURES', 'PARTIALLY_SIGNED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'];

export function AI({ compact = false, onCloseDrawer = null }) {
  const {
    data,
    update,
    toast,
    user,
    aiLaunchRequest,
    clearAiLaunchRequest,
    setPendingAiClause,
  } = useWorkspace();

  const navigate = useNavigate();
  const isAiReal = Boolean(isServiceReal('ai') && user && user.id !== 'usr-demo-01');
  const orgId = data.org;
  const userRole = String(user?.role || data.demoRole || 'MEMBER').toUpperCase();
  const canInsertClause = userRole !== 'VIEWER';

  const [mode, setMode] = useState('Draft clause');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);

  // Mock state
  const [conversation, setConversation] = useState(null);
  const mockMessages = data.conversations.find((c) => c.id === conversation)?.messages ?? [];

  // Real state
  const [orgAiSettings, setOrgAiSettings] = useState(null);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [convLoading, setConvLoading] = useState(false);
  const [activeConvId, setActiveConvId] = useState(null);
  const [realMessages, setRealMessages] = useState([]);
  const [attachedAgreementId, setAttachedAgreementId] = useState('');
  const [draftContextOverride, setDraftContextOverride] = useState(null);
  const [clauseTitleInput, setClauseTitleInput] = useState('');
  const [clauseTextInput, setClauseTextInput] = useState('');
  const [agreementsList, setAgreementsList] = useState([]);
  const [editingConvId, setEditingConvId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [privacyNoticeDismissed, setPrivacyNoticeDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('agree2met-ai-attach-notice-ack') === '1';
    } catch {
      return false;
    }
  });
  const [aiError, setAiError] = useState(null);
  const [lastPayload, setLastPayload] = useState(null);
  const [liveStatus, setLiveStatus] = useState('');

  const abortRef = useRef(null);

  const loadRealInitial = useCallback(async () => {
    if (!isAiReal || !orgId) return;
    setSettingsLoading(true);
    setConvLoading(true);
    try {
      const [settingsRes, convRes, agRes] = await Promise.all([
        aiService.getOrgAiSettings(orgId, true).catch(() => null),
        aiService.listConversations({ limit: 30 }, orgId).catch(() => ({ items: [] })),
        agreementsService.getAgreements({ limit: 40 }, orgId).catch(() => ({ agreements: [] })),
      ]);
      setOrgAiSettings(settingsRes);
      setConversations(convRes?.items || []);
      setAgreementsList(agRes?.agreements || agRes?.items || agRes?.data || []);
    } finally {
      setSettingsLoading(false);
      setConvLoading(false);
    }
  }, [isAiReal, orgId]);

  useEffect(() => {
    setActiveConvId(null);
    setRealMessages([]);
    setAttachedAgreementId('');
    setDraftContextOverride(null);
    setAiError(null);
    if (isAiReal) {
      aiService.clearCache(orgId);
      loadRealInitial();
    }
  }, [orgId, isAiReal, loadRealInitial]);

  useEffect(() => {
    if (!aiLaunchRequest) return;
    if (aiLaunchRequest.mode) {
      setMode(aiLaunchRequest.mode);
    }
    if (aiLaunchRequest.agreementId) {
      setAttachedAgreementId(aiLaunchRequest.agreementId);
      setActiveConvId(null);
      setRealMessages([]);
    }
    if (aiLaunchRequest.draftContext) {
      setDraftContextOverride(aiLaunchRequest.draftContext);
    }
    if (aiLaunchRequest.clauseTitle !== undefined) {
      setClauseTitleInput(aiLaunchRequest.clauseTitle || '');
    }
    if (aiLaunchRequest.clauseText !== undefined) {
      setClauseTextInput(aiLaunchRequest.clauseText || '');
    }
    if (aiLaunchRequest.prompt !== undefined) {
      setPrompt(aiLaunchRequest.prompt || '');
    }
    clearAiLaunchRequest();
  }, [aiLaunchRequest, clearAiLaunchRequest]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  const selectConversation = async (convId) => {
    if (!isAiReal) {
      setConversation(convId);
      return;
    }
    setActiveConvId(convId);
    setAiError(null);
    try {
      const detail = await aiService.getConversation(convId, orgId);
      setRealMessages(detail.messages || []);
      if (detail.agreementId) {
        setAttachedAgreementId(detail.agreementId);
      }
      if (detail.mode && MODE_KEY_TO_LABEL[detail.mode]) {
        setMode(MODE_KEY_TO_LABEL[detail.mode]);
      }
    } catch (err) {
      setAiError({ message: err?.message || 'Failed to load conversation.', code: err?.code });
    }
  };

  const handleNewConversation = () => {
    setConversation(null);
    setActiveConvId(null);
    setRealMessages([]);
    setPrompt('');
    setClauseTitleInput('');
    setClauseTextInput('');
    setAiError(null);
  };

  const handleRenameConversation = async (convId) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) return;
    try {
      const updated = await aiService.renameConversation(convId, trimmed, orgId);
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, title: updated.title } : c)));
      setEditingConvId(null);
      toast('Conversation renamed');
    } catch (err) {
      toast(err?.message || 'Failed to rename conversation');
    }
  };

  const handleDeleteConversation = async (convId) => {
    try {
      await aiService.deleteConversation(convId, orgId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        handleNewConversation();
      }
      setConfirmDeleteId(null);
      toast('Conversation deleted');
    } catch (err) {
      toast(err?.message || 'Failed to delete conversation');
    }
  };

  const handleCancelGeneration = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setBusy(false);
    setLiveStatus('AI request cancelled.');
    toast('Request cancelled');
  };

  const executeRealSend = async (modeKey, payload) => {
    if (abortRef.current) abortRef.current.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setBusy(true);
    setAiError(null);
    setLastPayload({ modeKey, payload });
    setLiveStatus('Generating AI response...');

    try {
      const res = await aiService.runMode(modeKey, payload, orgId, ac.signal);
      setActiveConvId(res.conversation.id);
      setRealMessages((prev) => [
        ...prev,
        {
          id: `user-${Date.now()}`,
          role: 'USER',
          mode: modeKey,
          content: payload.prompt || payload.clauseText || 'Agreement analysis request',
          structuredResult: null,
          status: 'OK',
          createdAt: new Date().toISOString(),
        },
        res.message,
      ]);

      setConversations((prev) => {
        const exists = prev.some((c) => c.id === res.conversation.id);
        const entry = {
          id: res.conversation.id,
          title: res.conversation.title,
          mode: res.conversation.mode,
          agreementId: res.conversation.agreementId,
          updatedAt: res.conversation.updatedAt,
        };
        return exists
          ? [entry, ...prev.filter((c) => c.id !== res.conversation.id)]
          : [entry, ...prev];
      });

      setLiveStatus('AI response ready.');
      setPrompt('');
    } catch (err) {
      if (err?.name === 'AbortError' || err?.code === 'AI_REQUEST_CANCELLED') {
        setLiveStatus('AI request cancelled.');
        return;
      }
      const errObj = {
        message: err?.message || 'Failed to generate AI response.',
        code: err?.code || 'AI_ERROR',
        retryAfterSeconds: err?.retryAfterSeconds,
      };
      setAiError(errObj);
      setLiveStatus(`AI error: ${errObj.message}`);
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  async function send(e) {
    e.preventDefault();
    if (busy) return;

    if (!isAiReal) {
      if (!prompt.trim()) return;
      const input = prompt.trim();
      setPrompt('');
      setBusy(true);
      let id = conversation;
      if (!id) {
        id = Date.now();
        setConversation(id);
        update((d) => ({
          ...d,
          conversations: [{ id, title: input.slice(0, 36), messages: [{ role: 'user', text: input }] }, ...d.conversations],
        }));
      } else {
        update((d) => ({
          ...d,
          conversations: d.conversations.map((c) =>
            c.id === id ? { ...c, messages: [...c.messages, { role: 'user', text: input }] } : c
          ),
        }));
      }
      await new Promise((r) => setTimeout(r, 400));
      const text =
        mode === 'Draft clause'
          ? `Suggested clause — ${input.slice(0, 70)}\n\nThe parties agree to document all deliverables, responsibilities, and acceptance criteria in writing before work begins.`
          : mode === 'Explain clause'
            ? `Plain-language explanation\n\nThis provision describes what each party is responsible for regarding "${input}".`
            : mode === 'Summarize'
              ? `Agreement summary\n\nSubject: ${input.slice(0, 100)}\n• Scope: delivery of agreed professional services.`
              : `Potential issues to review\n\n1. Ambiguous deliverables — specify objective acceptance criteria.\n2. Jurisdiction — confirm governing law.`;
      update((d) => ({
        ...d,
        conversations: d.conversations.map((c) =>
          c.id === id ? { ...c, messages: [...c.messages, { role: 'assistant', text, mode }] } : c
        ),
      }));
      setBusy(false);
      return;
    }

    const modeKey = MODE_LABEL_TO_KEY[mode] || 'chat';
    if (attachedAgreementId && !privacyNoticeDismissed) {
      try {
        sessionStorage.setItem('agree2met-ai-attach-notice-ack', '1');
      } catch {}
      setPrivacyNoticeDismissed(true);
    }

    const payload = {
      ...(prompt.trim() ? { prompt: prompt.trim() } : {}),
      ...(clauseTitleInput.trim() ? { clauseTitle: clauseTitleInput.trim() } : {}),
      ...(clauseTextInput.trim() ? { clauseText: clauseTextInput.trim() } : {}),
      ...(attachedAgreementId ? { agreementId: attachedAgreementId } : {}),
      ...(activeConvId ? { conversationId: activeConvId } : {}),
      ...(draftContextOverride && !attachedAgreementId ? { draftContext: draftContextOverride } : {}),
    };

    if (!payload.prompt && !payload.clauseText && !payload.agreementId && !payload.draftContext) {
      toast('Enter a prompt, clause text, or attach an agreement first.');
      return;
    }

    await executeRealSend(modeKey, payload);
  }

  const handleFeedback = async (msgId, fb) => {
    try {
      const res = await aiService.submitFeedback(msgId, fb, orgId);
      setRealMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, feedback: res.feedback } : m)));
      toast(fb === 'UP' ? 'Marked helpful' : 'Feedback saved');
    } catch (err) {
      toast(err?.message || 'Failed to record feedback');
    }
  };

  const handleInsertIntoAgreement = (title, clauseText) => {
    const attachedAg = agreementsList.find((a) => a.id === attachedAgreementId);
    const rawStatus = String(attachedAg?.rawStatus || attachedAg?.status || '').toUpperCase();
    if (attachedAg && FROZEN_AGREEMENT_STATUSES.includes(rawStatus)) {
      toast('Agreement is frozen after send and cannot be edited.');
      return;
    }

    setPendingAiClause({
      agreementId: attachedAgreementId || null,
      title: title || 'AI Suggested Clause',
      text: clauseText || '',
    });

    if (onCloseDrawer) onCloseDrawer();
    navigate({
      to: '/app/new',
      search: attachedAgreementId ? { edit: attachedAgreementId } : {},
    });
    toast('Inserted AI clause into unsaved draft');
  };

  const attachedAgreement = agreementsList.find((a) => a.id === attachedAgreementId);
  const attachedIsFrozen = Boolean(
    attachedAgreement &&
      FROZEN_AGREEMENT_STATUSES.includes(String(attachedAgreement.rawStatus || attachedAgreement.status || '').toUpperCase())
  );

  if (!isAiReal) {
    return (
      <div className={compact ? 'space-y-4' : 'grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]'}>
        {!compact && (
          <aside className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-xs)] lg:min-h-[540px]">
            <Button
              icon={Plus}
              onClick={() => {
                setConversation(null);
                setPrompt('');
              }}
            >
              New conversation
            </Button>
            <span className="mt-1 font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
              Recent conversations
            </span>
            <div className="flex flex-col gap-1">
              {data.conversations.map((c) => (
                <Button variant="ghost" icon={MessageSquare} key={c.id} onClick={() => setConversation(c.id)}>
                  {c.title}
                </Button>
              ))}
            </div>
          </aside>
        )}
        <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6">
          {!mockMessages.length && (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-subtle/40 px-6 py-10 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--primary)]">
                <Sparkles size={22} />
              </div>
              <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-foreground">
                A little clarity goes a long way.
              </h2>
              <p className="mt-1 max-w-md text-[13px] text-muted-foreground">
                Choose a mode and ask about a clause, or click a starter prompt to populate the composer.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {[
                  'Draft a mutual confidentiality clause',
                  'Explain a 30-day termination notice term',
                  'Review payment milestone obligations',
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setPrompt(suggestion)}
                    className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-[var(--primary)]/50 hover:bg-[var(--accent)]/50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Select
            label="Assistant mode"
            options={['Draft clause', 'Explain clause', 'Summarize', 'Review for risks']}
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          />
          {mockMessages.map((m, i) => (
            <div key={i} className={`${s.message} ${m.role === 'user' ? s.messageUser : ''}`}>
              <b>{m.role === 'user' ? 'You' : `Agree2Met AI · ${m.mode}`}</b>
              <p>{m.text}</p>
              {m.role === 'assistant' && (
                <>
                  <small>{aiDisclaimer}</small>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      navigator.clipboard
                        .writeText(m.text)
                        .then(() => toast('Response copied'))
                        .catch(() => toast('Clipboard unavailable'));
                    }}
                  >
                    Copy response
                  </Button>
                </>
              )}
            </div>
          ))}
          {busy && (
            <div className={s.notice} role="status">
              Preparing your response…
            </div>
          )}
          <form className={s.stack} onSubmit={send}>
            <Textarea
              aria-label="Message AI assistant"
              placeholder="Ask about a clause, or describe what you need…"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              required
            />
            <div className={s.between}>
              <span className={s.muted}>Simulated AI · Demo mode</span>
              <Button type="submit" variant="primary" icon={Send} disabled={busy || !prompt.trim()}>
                Send
              </Button>
            </div>
          </form>
          <small className={s.muted}>{aiDisclaimer}</small>
        </div>
      </div>
    );
  }

  const providerConfigured = orgAiSettings ? orgAiSettings.providerConfigured !== false : true;
  const aiEnabled = orgAiSettings ? orgAiSettings.aiEnabled : true;
  const aiUsable = providerConfigured && aiEnabled;
  const activeModeKey = MODE_LABEL_TO_KEY[mode] || 'chat';
  const disclaimerText = orgAiSettings?.disclaimer || aiDisclaimer;

  return (
    <div className={compact ? 'space-y-4' : 'grid grid-cols-1 gap-5 lg:grid-cols-[290px_1fr]'}>
      {!compact && (
        <aside className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-xs)] lg:min-h-[580px]">
          <Button icon={Plus} onClick={handleNewConversation}>
            New conversation
          </Button>
          <span className="mt-1 font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
            Recent conversations
          </span>
          {convLoading ? (
            <Skeleton />
          ) : conversations.length === 0 ? (
            <p className={s.muted}>No conversations yet.</p>
          ) : (
            conversations.map((c) => (
              <div key={c.id} className={s.stack} style={{ gap: 4 }}>
                {editingConvId === c.id ? (
                  <div className={s.flex}>
                    <Input
                      aria-label="Rename conversation"
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                    />
                    <Button variant="ghost" icon={Check} onClick={() => handleRenameConversation(c.id)} aria-label="Save conversation name" />
                    <Button variant="ghost" icon={X} onClick={() => setEditingConvId(null)} aria-label="Cancel rename" />
                  </div>
                ) : confirmDeleteId === c.id ? (
                  <div className={s.panel} style={{ padding: 8 }}>
                    <small>Delete permanently?</small>
                    <div className={s.flex} style={{ marginTop: 4 }}>
                      <Button variant="danger" onClick={() => handleDeleteConversation(c.id)}>
                        Confirm delete
                      </Button>
                      <Button variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className={s.between} style={{ gap: 4, minWidth: 0 }}>
                    <Button
                      variant={activeConvId === c.id ? 'secondary' : 'ghost'}
                      icon={MessageSquare}
                      style={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', overflow: 'hidden' }}
                      onClick={() => selectConversation(c.id)}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.title}
                      </span>
                    </Button>
                    <div className={s.flex} style={{ gap: 2, flexShrink: 0 }}>
                      <Button
                        variant="ghost"
                        icon={Pencil}
                        aria-label={`Rename ${c.title}`}
                        onClick={() => {
                          setEditingConvId(c.id);
                          setEditingTitle(c.title);
                        }}
                      />
                      <Button
                        variant="ghost"
                        icon={Trash2}
                        aria-label={`Delete ${c.title}`}
                        onClick={() => setConfirmDeleteId(c.id)}
                      />
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </aside>
      )}

      <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6">
        <div
          aria-live="polite"
          aria-atomic="true"
          style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}
        >
          {liveStatus}
        </div>

        {!settingsLoading && !providerConfigured && (
          <div
            className={s.notice}
            role="alert"
            data-testid="ai-not-configured-banner"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--foreground)' }}
          >
            <Ban size={18} />
            <div style={{ flex: 1 }}>
              <strong>AI Assistant is not configured on this server.</strong>
              <p className={s.muted} style={{ marginTop: 4 }}>
                No external AI provider is configured (AI_PROVIDER=off). AI generation requests are disabled.
              </p>
            </div>
          </div>
        )}

        {!settingsLoading && providerConfigured && !aiEnabled && (
          <div className={s.notice} role="alert" style={{ borderColor: 'var(--warning)', background: 'var(--warning-bg)', color: 'var(--foreground)' }}>
            <ShieldAlert size={18} />
            <div style={{ flex: 1 }}>
              <strong>AI Assistant is disabled for this organization.</strong>
              <p className={s.muted} style={{ marginTop: 4 }}>
                An organization Owner or Admin can enable Agree2Met AI under Settings → Organization.
              </p>
              <Button
                variant="ghost"
                onClick={() => {
                  if (onCloseDrawer) onCloseDrawer();
                  navigate({ to: '/app/$page', params: { page: 'settings' } });
                }}
              >
                Open Organization Settings
              </Button>
            </div>
          </div>
        )}

        {!realMessages.length && aiUsable && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-subtle/40 px-6 py-10 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--primary)]">
              <Sparkles size={22} />
            </div>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-foreground">
              Agree2Met AI Assistant
            </h2>
            <p className="mt-1 max-w-md text-[13px] text-muted-foreground">
              Draft clauses, review risks against category checklists, explain language, or summarize terms.
            </p>
            {orgAiSettings?.limits && (
              <p className="mt-3 rounded-full border border-border bg-surface px-3 py-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                Org limits: {orgAiSettings.limits.userPerHour}/hr per user · {orgAiSettings.limits.orgPerDay}/day per org
              </p>
            )}
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {[
                'Draft a limitation of liability clause',
                'Summarize key payment & termination obligations',
                'Identify ambiguous deliverables or missing terms',
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setPrompt(suggestion)}
                  className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-[var(--primary)]/50 hover:bg-[var(--accent)]/50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className={s.split}>
          <Select
            label="Assistant mode"
            options={[
              'Draft clause',
              'Explain clause',
              'Summarize',
              'Review for risks',
              'Chat',
            ]}
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          />
          <Select
            label="Attach agreement context (optional)"
            options={[
              { label: 'None (general request)', value: '' },
              ...agreementsList.map((ag) => ({
                label: `${ag.referenceNumber || ag.id} · ${ag.title}`,
                value: ag.id,
              })),
            ]}
            value={attachedAgreementId}
            onChange={(e) => setAttachedAgreementId(e.target.value)}
          />
        </div>

        {attachedAgreementId && (
          <div className={s.notice} role="note">
            <Info size={16} />
            <span>{AGREEMENT_PRIVACY_NOTICE}</span>
          </div>
        )}

        {activeModeKey === 'explain-clause' && (
          <div className={s.stack}>
            <Input
              label="Clause title (optional)"
              placeholder="e.g., Mutual Confidentiality Obligations"
              value={clauseTitleInput}
              onChange={(e) => setClauseTitleInput(e.target.value)}
            />
            <Textarea
              label="Clause text to explain"
              placeholder="Paste clause wording here…"
              value={clauseTextInput}
              onChange={(e) => setClauseTextInput(e.target.value)}
            />
          </div>
        )}

        <div className={s.stack}>
          {realMessages.map((m) => {
            const sr = m.structuredResult || {};
            const risks = Array.isArray(sr.risks) ? sr.risks : [];
            const missingSections = Array.isArray(sr.missingSections) ? sr.missingSections : [];
            const missingNotes = Array.isArray(sr.missingSectionNotes) ? sr.missingSectionNotes : [];
            const keyTerms = Array.isArray(sr.keyTerms) ? sr.keyTerms : [];
            const obligations = Array.isArray(sr.keyObligations) ? sr.keyObligations : [];
            const insertableTitle = sr.title || sr.suggestedClauseDraft?.title;
            const insertableText = sr.clauseText || sr.suggestedClauseDraft?.clauseText;

            return (
              <div key={m.id} className={`${s.message} ${m.role === 'USER' ? s.messageUser : ''}`}>
                <b>{m.role === 'USER' ? 'You' : `Agree2Met AI · ${MODE_KEY_TO_LABEL[m.mode] || m.mode}`}</b>
                <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p>

                {m.role === 'ASSISTANT' && (
                  <div className={s.stack} style={{ marginTop: 8, gap: 8 }}>
                    {sr.explanation && (
                      <p className={s.muted}>
                        <strong>Rationale:</strong> {sr.explanation}
                      </p>
                    )}

                    {Array.isArray(sr.cautions) && sr.cautions.length > 0 && (
                      <div>
                        <strong>Review points:</strong>
                        <ul>
                          {sr.cautions.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {obligations.length > 0 && (
                      <div>
                        <strong>Key obligations:</strong>
                        <ul>
                          {obligations.map((ob, idx) => (
                            <li key={idx}>{ob}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {keyTerms.length > 0 && (
                      <div>
                        <strong>Key terms:</strong>
                        <ul>
                          {keyTerms.map((kt, idx) => (
                            <li key={idx}>
                              <b>{kt.label}:</b> {kt.value}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {risks.length > 0 && (
                      <div className={s.stack}>
                        <strong>Identified risks:</strong>
                        {risks.map((risk, idx) => {
                          const sev = SEVERITY_META[risk.severity] || SEVERITY_META.LOW;
                          const SevIcon = sev.Icon;
                          return (
                            <div
                              key={idx}
                              className={s.panel}
                              style={{ padding: 10, borderColor: sev.color, background: sev.bg }}
                            >
                              <div className={s.flex} style={{ color: sev.color, fontWeight: 600 }}>
                                <SevIcon size={15} />
                                <span>{sev.label}</span>
                                <span className={s.muted}>· {risk.clauseRef}</span>
                              </div>
                              <div style={{ fontWeight: 600, marginTop: 4 }}>{risk.title}</div>
                              <p style={{ marginTop: 4 }}>{risk.description}</p>
                              {risk.suggestedRevision && (
                                <p className={s.muted} style={{ marginTop: 4 }}>
                                  Suggested revision: {risk.suggestedRevision}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {missingSections.length > 0 && (
                      <div className={s.panel} style={{ padding: 10 }}>
                        <strong>Missing expected sections ({missingSections.length}):</strong>
                        <ul>
                          {missingSections.map((ms) => (
                            <li key={ms.key}>
                              <b>{ms.label}</b> ({ms.required ? 'Required' : 'Recommended'}) — {ms.description}
                            </li>
                          ))}
                        </ul>
                        {missingNotes.map((mn, idx) => (
                          <div key={idx} style={{ marginTop: 6 }}>
                            <small>
                              Suggested draft for <b>{mn.label}</b>: {mn.suggestedDraft}
                            </small>
                          </div>
                        ))}
                      </div>
                    )}

                    {sr.suggestedClauseDraft && (
                      <div className={s.panel} style={{ padding: 10 }}>
                        <strong>{sr.suggestedClauseDraft.title}</strong>
                        <p style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>
                          {sr.suggestedClauseDraft.clauseText}
                        </p>
                      </div>
                    )}

                    {sr.sourceGroundingNote && <small className={s.muted}>{sr.sourceGroundingNote}</small>}
                    <small className={s.muted}>{sr.disclaimer || disclaimerText}</small>

                    <div className={s.flex} style={{ flexWrap: 'wrap' }}>
                      <Button
                        variant="ghost"
                        icon={Copy}
                        onClick={() => {
                          const textToCopy = insertableText || m.content;
                          navigator.clipboard
                            .writeText(textToCopy)
                            .then(() => toast('Response copied'))
                            .catch(() => toast('Clipboard unavailable'));
                        }}
                      >
                        Copy response
                      </Button>

                      {insertableText && !sr.offTopicRefusal && (
                        <Button
                          variant="secondary"
                          icon={FilePlus2}
                          disabled={!canInsertClause || attachedIsFrozen}
                          title={
                            !canInsertClause
                              ? 'Viewers cannot edit agreements'
                              : attachedIsFrozen
                                ? 'Agreement is locked after sending for signature'
                                : 'Insert into agreement draft'
                          }
                          onClick={() => handleInsertIntoAgreement(insertableTitle, insertableText)}
                        >
                          Insert into agreement
                        </Button>
                      )}

                      {lastPayload && (
                        <Button
                          variant="ghost"
                          icon={RefreshCw}
                          disabled={busy}
                          onClick={() => executeRealSend(lastPayload.modeKey, lastPayload.payload)}
                        >
                          Regenerate
                        </Button>
                      )}

                      {!String(m.id).startsWith('user-') && (
                        <>
                          <Button
                            variant={m.feedback === 'UP' ? 'secondary' : 'ghost'}
                            icon={ThumbsUp}
                            aria-label="Helpful"
                            onClick={() => handleFeedback(m.id, m.feedback === 'UP' ? null : 'UP')}
                          />
                          <Button
                            variant={m.feedback === 'DOWN' ? 'secondary' : 'ghost'}
                            icon={ThumbsDown}
                            aria-label="Not helpful"
                            onClick={() => handleFeedback(m.id, m.feedback === 'DOWN' ? null : 'DOWN')}
                          />
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {busy && (
          <div className={s.stack}>
            <div className={s.between} role="status">
              <span>Generating response with privacy redaction…</span>
              <Button variant="ghost" icon={Ban} onClick={handleCancelGeneration}>
                Cancel
              </Button>
            </div>
            <Skeleton />
          </div>
        )}

        {aiError && (
          <div className={s.notice} role="alert" style={{ borderColor: 'var(--danger, #dc2626)' }}>
            <AlertTriangle size={16} />
            <div style={{ flex: 1 }}>
              <strong>{aiError.message}</strong>
              {aiError.retryAfterSeconds ? (
                <p className={s.muted}>Retry available in {aiError.retryAfterSeconds}s.</p>
              ) : null}
            </div>
            {lastPayload && aiError.code !== 'AI_DISABLED_FOR_ORGANIZATION' && (
              <Button
                variant="secondary"
                icon={RefreshCw}
                onClick={() => executeRealSend(lastPayload.modeKey, lastPayload.payload)}
              >
                Retry
              </Button>
            )}
          </div>
        )}

        <form className={s.stack} onSubmit={send}>
          <Textarea
            aria-label="Message AI assistant"
            placeholder={
              activeModeKey === 'draft-clause'
                ? 'Describe the clause you want to draft…'
                : activeModeKey === 'summarize'
                  ? 'Optional focus instructions for agreement summary…'
                  : 'Ask about a clause or agreement…'
            }
            disabled={!aiUsable}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <div className={s.between}>
            <span className={s.muted}>
              {activeModeKey === 'draft-clause' && !canInsertClause
                ? 'Viewer role: drafting is restricted to Members & Admins'
                : 'Contact details redacted before AI processing'}
            </span>
            <Button
              type="submit"
              variant="primary"
              icon={Send}
              disabled={
                busy ||
                !aiUsable ||
                (activeModeKey === 'draft-clause' && !canInsertClause)
              }
            >
              Send
            </Button>
          </div>
        </form>
        <small className={s.muted}>{disclaimerText}</small>
      </div>
    </div>
  );
}
