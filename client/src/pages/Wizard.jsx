import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useBlocker } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Save,
  Send,
  CheckCircle2,
  AlertTriangle,
  Clock3,
  Sparkles,
} from 'lucide-react';
import { useWorkspace } from '../context/Workspace';
import { Button, Input, Select, Textarea, IconButton, Modal } from '../components/demo/ui';
import { Document } from '../components/demo/Document';
import { WizardStepper } from '../components/workflow/WizardStepper';
import { DraftSaveIndicator } from '../components/workflow/DraftSaveIndicator';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { canEdit, canWrite } from '../domain/lifecycle';
import { money } from '../services/mock';
import { agreementsService } from '../services/agreementsService';
import { categoriesService } from '../services/categoriesService';
import { isServiceReal } from '../services/serviceMode';
import s from './pages.module.css';

const steps = ['Details', 'Parties', 'Terms & conditions', 'Payment', 'Review', 'Finalization'];

const blank = () => ({
  title: '',
  categoryId: '',
  category: 'Service Agreement',
  description: '',
  deadline: '2026-12-15',
  signingOrder: 'PARALLEL',
  parties: [
    isServiceReal('agreements-write')
      ? { name: '', email: '', role: 'PRIMARY', signOrder: 1, signed: false }
      : { name: 'Alex Morgan', email: 'alex@agree2met.com', role: 'PRIMARY', signOrder: 1, signed: false },
    { name: '', email: '', role: 'COUNTERPARTY', signOrder: 2, signed: false },
  ],
  clauses: [
    {
      sectionNumber: '1.0',
      title: 'Scope of work',
      text: 'The provider will deliver the services described in the project scope, subject to mutually agreed milestones.',
      isMandatory: true,
    },
    {
      sectionNumber: '2.0',
      title: 'Payment terms',
      text: 'Payment is due within 30 days of invoice receipt.',
      isMandatory: true,
    },
  ],
  paymentType: 'MILESTONE',
  milestones: [{ title: 'Project completion', amount: 0 }],
  value: 0,
  rowVersion: 1,
  status: 'Draft',
  org: 'studio',
  audit: [],
  files: [],
  reminders: [],
  versions: [],
  archived: false,
});

/** @param {any} p @param {number} idx */
export function mapPartyForApi(p, idx) {
  const rawRole = String(p.role || (idx === 0 ? 'PRIMARY' : 'COUNTERPARTY')).toUpperCase();
  let role = 'SIGNER';
  let partyType = 'COUNTERPARTY';
  if (rawRole === 'VIEWER') {
    role = 'VIEWER';
    partyType = 'COUNTERPARTY';
  } else if (rawRole === 'REVIEWER' || rawRole === 'APPROVER') {
    role = 'REVIEWER';
    partyType = 'COUNTERPARTY';
  } else if (rawRole === 'PRIMARY' || rawRole === 'INTERNAL') {
    role = 'SIGNER';
    partyType = 'INTERNAL';
  } else {
    role = 'SIGNER';
    partyType = idx === 0 && rawRole !== 'COUNTERPARTY' ? 'INTERNAL' : 'COUNTERPARTY';
  }
  return {
    name: (p.name || '').trim(),
    email: (p.email || '').trim().toLowerCase(),
    role,
    partyType,
    signingSequence: Number(p.signOrder) || idx + 1,
  };
}

/** @param {unknown} val */
export function mapPaymentSchedule(val) {
  const s = String(val || 'MILESTONE').toUpperCase();
  if (['LUMP_SUM', 'MONTHLY', 'MILESTONE', 'NET_30', 'NET_60'].includes(s)) return s;
  if (s.includes('FIXED') || s.includes('LUMP')) return 'LUMP_SUM';
  if (s.includes('MONTH')) return 'MONTHLY';
  return 'MILESTONE';
}

/** @param {{ edit?: string | null | undefined, categoryId?: string | null | undefined }} props */
export function Wizard({ edit = null, categoryId: requestedCategoryId = null }) {
  const {
    data,
    update,
    toast,
    editAgreement,
    openAiDrawer,
    pendingAiClause,
    clearPendingAiClause,
  } = useWorkspace();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isWriteReal = agreementsService.isWriteReal();

  const existing = data.agreements?.find((a) => a.id === edit);
  const [draft, setDraft] = useState(() => (existing ? structuredClone(existing) : blank()));
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [autosave, setAutosave] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [finalConfirmed, setFinalConfirmed] = useState(false);
  const [maxStep, setMaxStep] = useState(0);
  const [dirty, setDirty] = useState(false);

  // Track highest visited step so users can jump back cleanly without losing edits
  useEffect(() => {
    setMaxStep((prev) => Math.max(prev, step));
  }, [step]);

  // Warn before closing/reloading tab with unsaved edits
  useEffect(() => {
    if (typeof window === 'undefined' || !dirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Guard internal TanStack Router SPA navigation when draft has unsaved edits
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !sending,
    withResolver: true,
    enableBeforeUnload: false,
  });
  const [categories, setCategories] = useState([]);
  const [pendingCategoryApply, setPendingCategoryApply] = useState(null);
  const appliedRequestedCategoryRef = useRef('');
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [conflictStep, setConflictStep] = useState('CHOICE'); // 'CHOICE' | 'CONFIRM_RELOAD' | 'CONFIRM_OVERWRITE' | 'NEW_DRAFT_CREATED'
  const [createdCopy, setCreatedCopy] = useState(null);
  const [serverAgreement, setServerAgreement] = useState(null);

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const formRef = useRef(null);

  const focusFirstInvalidField = () => {
    requestAnimationFrame(() => {
      const container = formRef.current;
      if (!container) return;
      const inputs = Array.from(container.querySelectorAll('input, textarea, select'));
      const firstEmptyOrInvalid =
        inputs.find((el) => !el.checkValidity?.() || (el.hasAttribute('required') && !String(el.value || '').trim())) ||
        inputs.find((el) => !String(el.value || '').trim()) ||
        inputs[0];
      firstEmptyOrInvalid?.focus?.();
    });
  };

  // Insert AI-suggested clause into unsaved draft state only (never auto-persists without user save)
  useEffect(() => {
    if (!pendingAiClause) return;
    if (pendingAiClause.agreementId && draft.id && pendingAiClause.agreementId !== draft.id) {
      return;
    }
    setDraft((prev) => ({
      ...prev,
      clauses: [
        ...(prev.clauses || []),
        {
          sectionNumber: `${(prev.clauses || []).length + 1}.0`,
          title: pendingAiClause.title || 'AI Suggested Clause',
          text: pendingAiClause.text || '',
          isMandatory: false,
        },
      ],
    }));
    setStep(2);
    clearPendingAiClause?.();
  }, [pendingAiClause, draft.id, clearPendingAiClause]);

  // Load categories from API or mock
  useEffect(() => {
    if (isWriteReal && (!data.org || data.org === 'studio' || data.org === 'northstar')) return;
    let active = true;
    categoriesService
      .getCategories(data.org)
      .then((cats) => {
        if (!active || !cats?.length) return;
        setCategories(cats);
        setDraft((d) => {
          if (!d.categoryId) {
            const matchedRequested = requestedCategoryId
              ? cats.find((c) => c.id === requestedCategoryId)
              : null;
            const chosen = matchedRequested || cats[0];
            return {
              ...d,
              categoryId: chosen.id,
              category: chosen.name,
            };
          }
          return d;
        });
      })
      .catch((err) => {
        console.warn('Failed to load categories:', err);
      });
    return () => {
      active = false;
    };
  }, [data.org]);

  // Load agreement if editing in real mode or from localStorage if new
  useEffect(() => {
    let active = true;
    async function init() {
      if (edit) {
        if (isWriteReal) {
          try {
            const real = await agreementsService.getAgreementById(edit, data.org);
            if (active && real) {
              setServerAgreement(real);
              setDraft({
                id: real.id,
                title: real.title,
                categoryId: real.category?.id || '',
                category: real.category?.name || 'General Agreement',
                description: real.description || '',
                deadline: real.expirationDate ? String(real.expirationDate).split('T')[0] : '2026-12-31',
                signingOrder: real.signingOrder || 'PARALLEL',
                parties: (real.parties || []).map((p, idx) => ({
                  name: p.name,
                  email: p.email,
                  role: p.role || (idx === 0 ? 'PRIMARY' : 'COUNTERPARTY'),
                  signOrder: p.signingSequence || idx + 1,
                  signed: p.status === 'SIGNED',
                })),
                clauses: (real.clauses || []).map((c, idx) => ({
                  sectionNumber: c.sectionNumber || `${idx + 1}.0`,
                  title: c.title,
                  text: c.content,
                  isMandatory: Boolean(c.isMandatory),
                })),
                paymentType: real.paymentTerms?.paymentSchedule || 'MILESTONE',
                milestones: (real.paymentTerms?.milestones || []).map((m) => ({
                  title: m.name,
                  amount: m.amount || 0,
                })),
                value: Number(real.paymentTerms?.totalAmount || 0),
                rowVersion: real.rowVersion || 1,
                status: real.status === 'DRAFT' ? 'Draft' : real.status,
                versions: [],
                audit: [],
                files: [],
                reminders: [],
                archived: Boolean(real.isArchived),
              });
            }
          } catch (err) {
            console.warn('Failed to fetch real agreement for edit:', err);
          }
        }
      } else {
        try {
          const raw = localStorage.getItem('agree2met-wizard');
          if (raw) setDraft(JSON.parse(raw));
        } catch {}
      }
      setLoaded(true);
    }
    init();
    return () => {
      active = false;
    };
  }, [edit, isWriteReal, data.org]);

  // Template-to-Wizard handoff via /app/new?categoryId=<id> (never silently overwrites existing draft)
  useEffect(() => {
    if (!loaded || edit || !requestedCategoryId) return;
    if (appliedRequestedCategoryRef.current === requestedCategoryId) return;

    const existingDraftHasContent = (() => {
      try {
        const raw = localStorage.getItem('agree2met-wizard');
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        return Boolean(
          String(parsed?.title || '').trim() ||
            String(parsed?.description || '').trim() ||
            (Array.isArray(parsed?.parties) && parsed.parties.some((p, idx) => idx > 0 && String(p?.name || p?.email || '').trim())),
        );
      } catch {
        return false;
      }
    })();

    const match = categories.find((c) => c.id === requestedCategoryId);
    if (!match && categories.length === 0) return;

    appliedRequestedCategoryRef.current = requestedCategoryId;

    if (existingDraftHasContent) {
      setPendingCategoryApply({
        id: requestedCategoryId,
        name: match?.name || 'selected category',
      });
      return;
    }

    (async () => {
      try {
        const templateClauses = await categoriesService.getTemplateClauses(requestedCategoryId, data.org);
        setDraft((d) => ({
          ...d,
          categoryId: match?.id || requestedCategoryId,
          category: match?.name || d.category,
          ...(templateClauses?.length
            ? {
                clauses: templateClauses.map((tc, idx) => ({
                  sectionNumber: tc.sectionNumber || `${idx + 1}.0`,
                  title: tc.title,
                  text: tc.content,
                  isMandatory: Boolean(tc.isMandatory),
                })),
              }
            : {}),
        }));
        if (templateClauses?.length) {
          toast(`Starter clauses loaded for ${match?.name || 'category'}`);
        }
      } catch {
        toast('Failed to load category starter clauses');
      }
    })();
  }, [loaded, edit, requestedCategoryId, categories, data.org, toast]);

  // Debounced Autosave (2s)
  useEffect(() => {
    if (!loaded) return;
    setAutosave('Saving…');

    const timer = setTimeout(async () => {
      try {
        const cur = draftRef.current;
        // Mock / local storage save
        localStorage.setItem(
          edit ? `agree2met-wizard-${edit}` : 'agree2met-wizard',
          JSON.stringify(cur)
        );

        // Real mode autosave if agreement exists on server
        if (isWriteReal && (cur.id || edit)) {
          const targetId = cur.id || edit;
          const totalVal = (cur.milestones || []).reduce((sum, m) => sum + Number(m.amount || 0), 0);
          const autosaveRes = await agreementsService.autosaveAgreement(
            targetId,
            {
              expectedRowVersion: cur.rowVersion,
              title: cur.title,
              description: cur.description || null,
              categoryId: cur.categoryId || undefined,
              signingOrder: cur.signingOrder,
              expirationDate: cur.deadline ? new Date(cur.deadline + 'T23:59:59Z').toISOString() : null,
              parties: (cur.parties || []).map((p, idx) => mapPartyForApi(p, idx)),
              clauses: (cur.clauses || []).map((c, idx) => ({
                sectionNumber: c.sectionNumber || `${idx + 1}.0`,
                title: c.title,
                content: c.text,
                isMandatory: Boolean(c.isMandatory),
                displayOrder: idx + 1,
              })),
              paymentTerms: {
                totalAmount: totalVal,
                currency: 'USD',
                paymentSchedule: mapPaymentSchedule(cur.paymentType),
                milestones: (cur.milestones || []).map((m) => ({
                  name: m.title,
                  amount: Number(m.amount) || 0,
                  percentage: totalVal > 0 ? Math.round(((Number(m.amount) || 0) / totalVal) * 100) : 0,
                  status: 'PENDING',
                })),
              },
            },
            data.org
          );

          setDraft((d) => ({ ...d, rowVersion: autosaveRes.rowVersion }));
        }

        setAutosave('All changes saved');
        setDirty(false);
      } catch (err) {
        if (
          err.statusCode === 409 ||
          err.status === 409 ||
          err.code === 'CONCURRENT_MODIFICATION' ||
          err.code === 'CONFLICT'
        ) {
          setAutosave('Conflict detected');
          const conflictId = draftRef.current?.id || edit;
          if (conflictId) {
            agreementsService.getAgreementById(conflictId, data.org).then((latest) => {
              if (latest) setServerAgreement(latest);
            }).catch(() => {});
          }
          setConflictStep('CHOICE');
          setConflictModalOpen(true);
        } else {
          setAutosave('Failed to save — Retry');
        }
      }
    }, 2000);

    return () => clearTimeout(timer);
  }, [draft, loaded, edit, isWriteReal, data.org]);

  function change(key, value) {
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
    setError('');
  }

  function item(key, index, field, value) {
    change(
      key,
      draft[key].map((p, i) => (i === index ? { ...p, [field]: value } : p))
    );
  }

  async function applyCategoryTemplate(catId) {
    if (!catId) return;
    try {
      const templateClauses = await categoriesService.getTemplateClauses(catId, data.org);
      if (templateClauses && templateClauses.length > 0) {
        change(
          'clauses',
          templateClauses.map((tc, idx) => ({
            sectionNumber: tc.sectionNumber || `${idx + 1}.0`,
            title: tc.title,
            text: tc.content,
            isMandatory: tc.isMandatory,
          }))
        );
        toast('Category template clauses applied');
      }
    } catch {
      toast('Failed to load category clauses');
    }
  }

  function validate(index) {
    if (index === 0 && (!draft.title.trim() || !draft.deadline)) {
      return 'Add an agreement name and deadline.';
    }
    if (
      index === 1 &&
      (draft.parties.length < 2 ||
        draft.parties.some((p) => !p.name.trim() || !/^\S+@\S+\.\S+$/.test(p.email)))
    ) {
      return 'Add at least two parties with a name and valid email.';
    }
    if (
      index === 2 &&
      (!draft.clauses.length || draft.clauses.some((c) => !c.title.trim() || !c.text.trim()))
    ) {
      return 'Each clause needs a heading and text.';
    }
    if (
      index === 3 &&
      draft.milestones.some(
        (m) => !m.title.trim() || !Number.isFinite(Number(m.amount)) || Number(m.amount) < 0
      )
    ) {
      return 'Add a milestone name and a non-negative amount.';
    }
    return '';
  }

  function next() {
    const message = validate(step);
    if (message) {
      setError(message);
      focusFirstInvalidField();
      return;
    }
    setStep((v) => Math.min(5, v + 1));
  }

  async function handleReloadLatest() {
    const targetId = draft.id || edit;
    if (!targetId) {
      setConflictModalOpen(false);
      return;
    }
    try {
      const fresh = await agreementsService.getAgreementById(targetId, data.org);
      setDraft((d) => ({
        ...d,
        rowVersion: fresh.rowVersion,
        title: fresh.title,
        description: fresh.description || '',
        clauses: (fresh.clauses || []).map((c, idx) => ({
          sectionNumber: c.sectionNumber || `${idx + 1}.0`,
          title: c.title,
          text: c.content,
          isMandatory: Boolean(c.isMandatory),
        })),
      }));
      setServerAgreement(fresh);
      setConflictModalOpen(false);
      setConflictStep('CHOICE');
      toast('Reloaded latest server version');
    } catch {
      toast('Failed to reload agreement');
    }
  }

  // "Keep my version" saves user local edits as a NEW draft copy (not overwriting server version)
  async function handleKeepMyVersionAsNewDraft() {
    try {
      const totalVal = (draft.milestones || []).reduce((sum, m) => sum + Number(m.amount || 0), 0);
      const newTitle = `${draft.title || 'Untitled Agreement'} (my changes)`;
      const payload = {
        title: newTitle,
        description: draft.description ? `${draft.description}\n(Forked from concurrent edit conflict)` : null,
        categoryId: draft.categoryId || undefined,
        signingOrder: draft.signingOrder || 'PARALLEL',
        expirationDate: draft.deadline ? new Date(draft.deadline + 'T23:59:59Z').toISOString() : null,
        parties: draft.parties.map((p, idx) => mapPartyForApi(p, idx)),
        clauses: draft.clauses.map((c, idx) => ({
          sectionNumber: c.sectionNumber || `${idx + 1}.0`,
          title: c.title.trim(),
          content: (c.text || '').trim(),
          isMandatory: Boolean(c.isMandatory),
          displayOrder: idx + 1,
        })),
        paymentTerms: {
          totalAmount: totalVal,
          currency: 'USD',
          paymentSchedule: mapPaymentSchedule(draft.paymentType),
          milestones: draft.milestones.map((m) => ({
            name: m.title.trim(),
            amount: Number(m.amount) || 0,
            percentage: totalVal > 0 ? Math.round(((Number(m.amount) || 0) / totalVal) * 100) : 0,
            status: 'PENDING',
          })),
        },
      };

      const idempotencyKey = crypto.randomUUID();
      const created = await agreementsService.createAgreement(payload, idempotencyKey, data.org);
      await queryClient.invalidateQueries({ queryKey: ['agreements'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      setCreatedCopy({
        id: created.id,
        referenceNumber: created.referenceNumber,
        title: created.title,
      });
      setConflictStep('NEW_DRAFT_CREATED');
      toast('Saved your changes as a new draft copy');
    } catch {
      toast('Failed to save changes as new draft');
    }
  }

  // Force overwrite path with explicit second confirmation showing what will be lost
  async function handleForceOverwrite() {
    const targetId = draft.id || edit;
    if (!targetId || !serverAgreement) return;
    try {
      const totalVal = (draft.milestones || []).reduce((sum, m) => sum + Number(m.amount || 0), 0);
      const payload = {
        title: draft.title.trim(),
        description: draft.description?.trim() || null,
        categoryId: draft.categoryId || undefined,
        signingOrder: draft.signingOrder || 'PARALLEL',
        expirationDate: draft.deadline ? new Date(draft.deadline + 'T23:59:59Z').toISOString() : null,
        parties: draft.parties.map((p, idx) => mapPartyForApi(p, idx)),
        clauses: draft.clauses.map((c, idx) => ({
          sectionNumber: c.sectionNumber || `${idx + 1}.0`,
          title: c.title.trim(),
          content: (c.text || '').trim(),
          isMandatory: Boolean(c.isMandatory),
          displayOrder: idx + 1,
        })),
        paymentTerms: {
          totalAmount: totalVal,
          currency: 'USD',
          paymentSchedule: mapPaymentSchedule(draft.paymentType),
          milestones: draft.milestones.map((m) => ({
            name: m.title.trim(),
            amount: Number(m.amount) || 0,
            percentage: totalVal > 0 ? Math.round(((Number(m.amount) || 0) / totalVal) * 100) : 0,
            status: 'PENDING',
          })),
        },
        expectedRowVersion: serverAgreement.rowVersion,
      };

      const updated = await agreementsService.updateAgreement(targetId, payload, data.org);
      setDraft((d) => ({ ...d, rowVersion: updated.rowVersion }));
      await queryClient.invalidateQueries({ queryKey: ['agreements'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setConflictModalOpen(false);
      setConflictStep('CHOICE');
      toast('Server version overwritten with local edits');
    } catch {
      toast('Failed to force overwrite agreement');
    }
  }

  async function save(actionType = 'DRAFT') {
    if (sending) return;

    // Validate all 4 initial steps for review or send
    if (actionType === 'REVIEW' || actionType === 'SEND') {
      for (let i = 0; i < 4; i++) {
        const message = validate(i);
        if (message) {
          setStep(i);
          setError(message);
          return;
        }
      }
    }

    // Require explicit confirmation before dispatching signatures (cannot be bypassed via UI/keyboard/programmatic calls)
    if (actionType === 'SEND' && !finalConfirmed) {
      setStep(5);
      setError('Please confirm that you have reviewed the agreement before sending for signature.');
      requestAnimationFrame(() => {
        const el = document.getElementById('wizard-final-confirm');
        el?.focus?.();
      });
      return;
    }

    setSending(true);
    setError('');

    const value = draft.milestones.reduce((sum, m) => sum + Number(m.amount || 0), 0);

    // REAL BACKEND WRITE
    if (isWriteReal) {
      try {
        const payload = {
          title: draft.title.trim(),
          description: draft.description?.trim() || null,
          categoryId: draft.categoryId || undefined,
          signingOrder: draft.signingOrder || 'PARALLEL',
          expirationDate: draft.deadline ? new Date(draft.deadline + 'T23:59:59Z').toISOString() : null,
          parties: draft.parties.map((p, idx) => mapPartyForApi(p, idx)),
          clauses: draft.clauses.map((c, idx) => ({
            sectionNumber: c.sectionNumber || `${idx + 1}.0`,
            title: c.title.trim(),
            content: (c.text || '').trim(),
            isMandatory: Boolean(c.isMandatory),
            displayOrder: idx + 1,
          })),
          paymentTerms: {
            totalAmount: value,
            currency: 'USD',
            paymentSchedule: mapPaymentSchedule(draft.paymentType),
            milestones: draft.milestones.map((m) => ({
              name: m.title.trim(),
              amount: Number(m.amount) || 0,
              percentage: value > 0 ? Math.round(((Number(m.amount) || 0) / value) * 100) : 0,
              status: 'PENDING',
            })),
          },
        };

        let targetId = draft.id || edit;

        if (targetId) {
          await agreementsService.updateAgreement(
            targetId,
            { ...payload, expectedRowVersion: draft.rowVersion },
            data.org
          );
        } else {
          const idempotencyKey = crypto.randomUUID();
          const created = await agreementsService.createAgreement(payload, idempotencyKey, data.org);
          targetId = created.id;
        }

        if (actionType === 'REVIEW') {
          await agreementsService.changeStatus(targetId, 'PENDING_REVIEW', 'Marked ready for review', data.org);
        } else if (actionType === 'SEND') {
          await agreementsService.sendAgreementForSignature(targetId, {}, data.org);
        }

        // Cache Invalidation
        await queryClient.invalidateQueries({ queryKey: ['agreements'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        await queryClient.invalidateQueries({ queryKey: ['analytics'] });

        localStorage.removeItem(edit ? `agree2met-wizard-${edit}` : 'agree2met-wizard');
        toast(
          actionType === 'SEND'
            ? 'Agreement sent for signature'
            : actionType === 'REVIEW'
              ? 'Agreement marked ready for review'
              : 'Draft saved'
        );
        navigate({ to: '/app/agreements/$id', params: { id: targetId } });
        return;
      } catch (err) {
        if (
          err.statusCode === 409 ||
          err.status === 409 ||
          err.code === 'CONCURRENT_MODIFICATION' ||
          err.code === 'CONFLICT'
        ) {
          setConflictStep('CHOICE');
          setConflictModalOpen(true);
          setError('Conflict: This agreement was modified in another session.');
        } else {
          setError(err.message || 'Failed to save agreement.');
        }
        setSending(false);
        return;
      }
    }

    // MOCK WRITE
    const id = existing?.id ?? `AG-2026-${Date.now()}`;
    const a = {
      ...draft,
      id,
      org: data.org,
      value,
      status: actionType === 'SEND' ? 'Sent' : actionType === 'REVIEW' ? 'Pending Review' : 'Draft',
      client: draft.parties[1]?.name || 'New client',
      created: existing?.created ?? new Date().toISOString().slice(0, 10),
      token: existing?.token ?? `demo-${Date.now()}`,
      versions: [
        ...draft.versions,
        {
          name: `Version ${draft.versions.length + 1}`,
          date: new Date().toISOString().slice(0, 10),
          text: draft.clauses.map((c) => `${c.title}: ${c.text}`).join('\n'),
        },
      ],
    };

    if (existing) {
      await editAgreement(
        id,
        a,
        actionType === 'SEND' ? 'Agreement sent (demo)' : actionType === 'REVIEW' ? 'Marked ready for review' : 'Draft saved'
      );
    } else {
      update((d) => ({
        ...d,
        agreements: [a, ...d.agreements],
        notifications:
          actionType === 'SEND'
            ? [{ id: Date.now(), title: 'Agreement sent (demo)', text: a.title, read: false, agreement: id }, ...d.notifications]
            : d.notifications,
      }));
      toast(
        actionType === 'SEND'
          ? 'Agreement sent in demo mode'
          : actionType === 'REVIEW'
            ? 'Agreement marked ready for review'
            : 'Draft saved'
      );
    }

    localStorage.removeItem(edit ? `agree2met-wizard-${edit}` : 'agree2met-wizard');
    navigate({ to: '/app/agreements/$id', params: { id } });
  }

  if (!canWrite(data.demoRole) || (existing && !canEdit(existing.status))) {
    return (
      <main className={s.page}>
        <div className={s.error}>This agreement cannot be edited in its current state or role.</div>
      </main>
    );
  }

  const preview = {
    ...draft,
    value: draft.milestones.reduce((sum, m) => sum + Number(m.amount || 0), 0),
  };

  const categoryOptions = categories.length
    ? categories.map((c) => ({ label: c.name, value: c.id }))
    : data.categories || ['Service Agreement'];

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[var(--primary)]">
            {existing || edit ? 'Agreement Editor' : 'Guided Builder'}
          </p>
          <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-foreground leading-tight sm:text-[26px]">
            {existing || edit ? 'Edit agreement' : 'Create an agreement'}
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Bring the details together. Make it official.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <DraftSaveIndicator status={autosave} />
          <Button icon={Save} disabled={sending} onClick={() => save('DRAFT')}>
            Save draft
          </Button>
        </div>
      </header>

      <WizardStepper
        steps={steps}
        currentStep={step}
        maxReachedStep={maxStep}
        onSelectStep={(idx) => setStep(idx)}
      />

      <div className={s.wizardGrid}>
        <section className="min-w-0 rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)] overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border bg-subtle/40 px-5 py-3.5 sm:px-6">
            <h2 className="text-[15px] font-semibold text-foreground">{steps[step]}</h2>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              Step {step + 1} of {steps.length}
            </span>
          </div>

          <form
            ref={formRef}
            noValidate
            className={`${s.panelBody} ${s.stack}`}
            onSubmit={(e) => {
              e.preventDefault();
              if (step === 5) {
                save(isWriteReal ? 'DRAFT' : 'SEND');
              } else {
                next();
              }
            }}
          >
            {error && (
              <div id="wizard-form-error" role="alert" className={s.error}>
                {error}
              </div>
            )}

            {/* Step 0: Details */}
            {step === 0 && (
              <>
                <Input
                  label="Agreement name"
                  placeholder="e.g. Master Services Agreement"
                  value={draft.title}
                  aria-invalid={Boolean(error && !draft.title.trim()) || undefined}
                  aria-describedby={error ? 'wizard-form-error' : undefined}
                  onChange={(e) => change('title', e.target.value)}
                  required
                />
                <div className={s.formGrid}>
                  <Select
                    label="Category"
                    options={categoryOptions}
                    value={draft.categoryId || draft.category}
                    onChange={(e) => {
                      const selectedCat = categories.find((c) => c.id === e.target.value);
                      if (selectedCat) {
                        change('categoryId', selectedCat.id);
                        change('category', selectedCat.name);
                      } else {
                        change('category', e.target.value);
                      }
                    }}
                  />
                  <Input
                    label="Deadline / Expiration date"
                    type="date"
                    value={draft.deadline}
                    onChange={(e) => change('deadline', e.target.value)}
                    required
                  />
                </div>
                <div className={s.formGrid}>
                  <Select
                    label="Signing order"
                    options={[
                      { label: 'Parallel (sign anytime)', value: 'PARALLEL' },
                      { label: 'Sequential (sign in order)', value: 'SEQUENTIAL' },
                    ]}
                    value={draft.signingOrder}
                    onChange={(e) => change('signingOrder', e.target.value)}
                  />
                </div>
                <Textarea
                  label="Description / Project scope"
                  placeholder="Project context and an executive summary of this agreement…"
                  value={draft.description}
                  onChange={(e) => change('description', e.target.value)}
                />
              </>
            )}

            {/* Step 1: Parties */}
            {step === 1 && (
              <>
                {draft.parties.map((p, i) => (
                  <div className={s.clause} key={i}>
                    <div className={s.between}>
                      <h3>
                        Party {i + 1} ({p.role || (i === 0 ? 'PRIMARY' : 'COUNTERPARTY')})
                      </h3>
                      {i > 1 && (
                        <IconButton
                          icon={Trash2}
                          label="Remove party"
                          onClick={() =>
                            change(
                              'parties',
                              draft.parties.filter((_, j) => j !== i)
                            )
                          }
                        />
                      )}
                    </div>
                    <div className={s.formGrid}>
                      <Input
                        label="Full name / organization"
                        value={p.name}
                        required
                        onChange={(e) => item('parties', i, 'name', e.target.value)}
                      />
                      <Input
                        label="Email address"
                        type="email"
                        required
                        value={p.email}
                        onChange={(e) => item('parties', i, 'email', e.target.value)}
                      />
                    </div>
                    <div className={s.formGrid} style={{ marginTop: 8 }}>
                      <Select
                        label="Role"
                        options={[
                          { label: 'Primary (Creator)', value: 'PRIMARY' },
                          { label: 'Counterparty (Signer)', value: 'COUNTERPARTY' },
                          { label: 'Reviewer (Approver)', value: 'REVIEWER' },
                          { label: 'Viewer (CC only)', value: 'VIEWER' },
                        ]}
                        value={p.role || (i === 0 ? 'PRIMARY' : 'COUNTERPARTY')}
                        onChange={(e) => item('parties', i, 'role', e.target.value)}
                      />
                      <Input
                        label="Signing sequence"
                        type="number"
                        min="1"
                        value={p.signOrder || i + 1}
                        onChange={(e) => item('parties', i, 'signOrder', Number(e.target.value) || 1)}
                      />
                    </div>
                  </div>
                ))}
                <Button
                  icon={Plus}
                  onClick={() =>
                    change('parties', [
                      ...draft.parties,
                      {
                        name: '',
                        email: '',
                        role: 'COUNTERPARTY',
                        signOrder: draft.parties.length + 1,
                        signed: false,
                      },
                    ])
                  }
                >
                  Add party
                </Button>
              </>
            )}

            {/* Step 2: Terms & Conditions */}
            {step === 2 && (
              <>
                <div className={s.between}>
                  <Select
                    label="Apply category template"
                    options={[
                      { label: 'Choose a category template to prefill clauses…', value: '' },
                      ...categories.map((c) => ({ label: `${c.name} Template`, value: c.id })),
                    ]}
                    onChange={(e) => {
                      if (e.target.value) {
                        applyCategoryTemplate(e.target.value);
                      }
                    }}
                  />
                  <Button
                    icon={Sparkles}
                    variant="secondary"
                    onClick={() =>
                      openAiDrawer?.({
                        mode: 'Draft clause',
                        agreementId: draft.id || undefined,
                        prompt: `Draft a standard clause for "${draft.title || 'this agreement'}"`,
                        draftContext: {
                          title: draft.title,
                          categorySlug: categories.find((c) => c.id === draft.categoryId)?.slug,
                          clauses: (draft.clauses || []).map((cl, idx) => ({
                            sectionNumber: cl.sectionNumber || `${idx + 1}.0`,
                            title: cl.title,
                            content: cl.text,
                          })),
                        },
                      })
                    }
                  >
                    Help me draft
                  </Button>
                </div>
                {draft.clauses.map((c, i) => (
                  <div className={`${s.clause} ${s.stack}`} key={i}>
                    <div className={s.between}>
                      <b>
                        Section {c.sectionNumber || `${i + 1}.0`}
                        {c.isMandatory ? ' (Mandatory)' : ''}
                      </b>
                      <div className={s.flex}>
                        <Button
                          variant="ghost"
                          icon={Sparkles}
                          onClick={() =>
                            openAiDrawer?.({
                              mode: 'Explain clause',
                              clauseTitle: c.title,
                              clauseText: c.text,
                              agreementId: draft.id || undefined,
                            })
                          }
                        >
                          Explain
                        </Button>
                        <IconButton
                          icon={ChevronUp}
                          label="Move clause up"
                          disabled={i === 0}
                          onClick={() => {
                            const a = [...draft.clauses];
                            [a[i - 1], a[i]] = [a[i], a[i - 1]];
                            change('clauses', a);
                          }}
                        />
                        <IconButton
                          icon={ChevronDown}
                          label="Move clause down"
                          disabled={i === draft.clauses.length - 1}
                          onClick={() => {
                            const a = [...draft.clauses];
                            [a[i], a[i + 1]] = [a[i + 1], a[i]];
                            change('clauses', a);
                          }}
                        />
                        <IconButton
                          icon={Trash2}
                          label="Remove clause"
                          onClick={() =>
                            change(
                              'clauses',
                              draft.clauses.filter((_, j) => j !== i)
                            )
                          }
                        />
                      </div>
                    </div>
                    <Input
                      label="Heading"
                      value={c.title}
                      required
                      onChange={(e) => item('clauses', i, 'title', e.target.value)}
                    />
                    <Textarea
                      label="Clause text"
                      required
                      value={c.text}
                      onChange={(e) => item('clauses', i, 'text', e.target.value)}
                    />
                    <label className={s.checkRow}>
                      <input
                        type="checkbox"
                        checked={Boolean(c.isMandatory)}
                        onChange={(e) => item('clauses', i, 'isMandatory', e.target.checked)}
                      />
                      Standard mandatory clause
                    </label>
                  </div>
                ))}
                <Button
                  icon={Plus}
                  onClick={() =>
                    change('clauses', [
                      ...draft.clauses,
                      {
                        sectionNumber: `${draft.clauses.length + 1}.0`,
                        title: '',
                        text: '',
                        isMandatory: false,
                      },
                    ])
                  }
                >
                  Add clause
                </Button>
              </>
            )}

            {/* Step 3: Payment */}
            {step === 3 && (
              <>
                <div className={s.formGrid}>
                  <Select
                    label="Payment schedule / type"
                    options={[
                      { label: 'Milestone-based', value: 'MILESTONE' },
                      { label: 'Fixed price', value: 'FIXED' },
                      { label: 'Hourly rate', value: 'HOURLY' },
                      { label: 'Net 30 invoice', value: 'NET_30' },
                    ]}
                    value={draft.paymentType}
                    onChange={(e) => change('paymentType', e.target.value)}
                  />
                  <Input label="Currency" value="USD" disabled />
                </div>

                {draft.milestones.map((m, i) => (
                  <div key={i} className={s.formGrid}>
                    <Input
                      label="Milestone name"
                      value={m.title}
                      required
                      onChange={(e) => item('milestones', i, 'title', e.target.value)}
                    />
                    <div className={s.flex}>
                      <Input
                        label="Amount (USD)"
                        type="number"
                        min="0"
                        step="0.01"
                        value={m.amount}
                        onChange={(e) => item('milestones', i, 'amount', e.target.value)}
                      />
                      <IconButton
                        icon={Trash2}
                        label="Remove milestone"
                        onClick={() =>
                          change(
                            'milestones',
                            draft.milestones.filter((_, j) => j !== i)
                          )
                        }
                      />
                    </div>
                  </div>
                ))}

                <Button
                  icon={Plus}
                  onClick={() =>
                    change('milestones', [...draft.milestones, { title: '', amount: 0 }])
                  }
                >
                  Add milestone
                </Button>

                <div className={s.between}>
                  <b>Total agreement value</b>
                  <b>{money(preview.value)}</b>
                </div>
              </>
            )}

            {/* Step 4: Review */}
            {step === 4 && (
              <>
                <div className={s.notice}>
                  Your agreement is ready for review. Confirm the names, clauses, and payment terms before finalizing.
                </div>
                <h3>{draft.title || 'Untitled Agreement'}</h3>
                <p>
                  <b>Category:</b> {draft.category} · <b>Deadline:</b> {draft.deadline}
                </p>
                <p>
                  <b>Parties:</b>{' '}
                  {draft.parties.map((p) => `${p.name} (${p.email}) [${p.role || 'COUNTERPARTY'}]`).join(' ↔ ')}
                </p>
                <p>
                  <b>Terms:</b> {draft.clauses.length} clauses · {draft.milestones.length} milestones ·{' '}
                  {money(preview.value)}
                </p>
                <Button onClick={() => setStep(0)}>Edit details</Button>
              </>
            )}

            {/* Step 5: Finalization */}
            {step === 5 && (
              <>
                {isWriteReal ? (
                  <div className={s.notice}>
                    Review your agreement before finalizing. Save as a draft, mark ready for internal review, or send directly for electronic signature.
                  </div>
                ) : (
                  <div className={s.notice}>
                    Demo delivery creates a shareable signing link. No invitation emails will be sent.
                  </div>
                )}

                <h3>Ready to finalize?</h3>
                <p>
                  <b>Signers:</b> {draft.parties.map((p) => p.email).join(', ')}
                </p>

                <label className={s.checkRow} htmlFor="wizard-final-confirm">
                  <input
                    id="wizard-final-confirm"
                    type="checkbox"
                    required
                    checked={finalConfirmed}
                    aria-invalid={Boolean(error && !finalConfirmed) || undefined}
                    aria-describedby={error ? 'wizard-form-error' : undefined}
                    onChange={(e) => {
                      setFinalConfirmed(e.target.checked);
                      setError('');
                    }}
                  />
                  I have reviewed the agreement and confirm the details are correct.
                </label>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
                  <Button icon={Save} disabled={sending} onClick={() => save('DRAFT')}>
                    Save as draft
                  </Button>
                  <Button icon={Clock3} disabled={sending} onClick={() => save('REVIEW')}>
                    Mark ready for review
                  </Button>
                  <Button
                    variant="primary"
                    icon={Send}
                    disabled={sending || !finalConfirmed}
                    onClick={() => save('SEND')}
                  >
                    Send for signature
                  </Button>
                </div>
              </>
            )}

            <div className={s.between} style={{ marginTop: 24 }}>
              <Button icon={ArrowLeft} disabled={step === 0} onClick={() => setStep((v) => v - 1)}>
                Back
              </Button>
              {step < 5 && (
                <Button type="button" variant="primary" icon={ArrowRight} onClick={next}>
                  Continue
                </Button>
              )}
            </div>
          </form>
        </section>

        <aside className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-foreground">Live document preview</h3>
            <span className="rounded border border-border bg-subtle px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              {draft.status || 'Draft'}
            </span>
          </div>
          <Document agreement={preview} />
        </aside>
      </div>

      {/* Non-destructive Template-to-Wizard confirmation when an unsaved draft already exists */}
      <ConfirmDialog
        open={Boolean(pendingCategoryApply)}
        onOpenChange={(open) => {
          if (!open) setPendingCategoryApply(null);
        }}
        title="Existing unsaved draft found"
        description={
          pendingCategoryApply
            ? `You already have an unsaved agreement draft in progress. Apply "${pendingCategoryApply.name}" starter clauses and replace the current draft clauses, or keep your existing draft?`
            : ''
        }
        confirmLabel="Apply starter clauses"
        cancelLabel="Keep existing draft"
        onConfirm={async () => {
          const target = pendingCategoryApply;
          setPendingCategoryApply(null);
          if (!target) return;
          try {
            const templateClauses = await categoriesService.getTemplateClauses(target.id, data.org);
            setDraft((d) => ({
              ...d,
              categoryId: target.id,
              category: target.name,
              ...(templateClauses?.length
                ? {
                    clauses: templateClauses.map((tc, idx) => ({
                      sectionNumber: tc.sectionNumber || `${idx + 1}.0`,
                      title: tc.title,
                      text: tc.content,
                      isMandatory: Boolean(tc.isMandatory),
                    })),
                  }
                : {}),
            }));
            setDirty(true);
            toast(`Starter clauses applied for ${target.name}`);
          } catch {
            toast('Failed to load category starter clauses');
          }
        }}
      />

      {/* Unsaved-changes confirmation for internal SPA navigation */}
      <ConfirmDialog
        open={blocker?.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker?.status === 'blocked') {
            blocker.reset?.();
          }
        }}
        title="Leave without saving?"
        description="You have unsaved changes in this agreement draft. If you leave now, changes not yet saved to the server may be lost."
        confirmLabel="Leave page"
        cancelLabel="Stay on editor"
        variant="destructive"
        onConfirm={() => {
          blocker?.proceed?.();
        }}
      />

      {/* Concurrent Modification Conflict Modal */}
      <Modal
        open={conflictModalOpen}
        onClose={() => {
          setConflictModalOpen(false);
          setConflictStep('CHOICE');
        }}
        title="Concurrent Modification Conflict"
      >
        <div className={s.stack}>
          {conflictStep === 'CHOICE' && (
            <>
              <div className={s.error} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={20} />
                <span>This agreement was modified in another session. Your local changes conflict with the latest server version.</span>
              </div>
              <p>
                To prevent accidental data loss, you can save your local edits as a <b>new draft copy</b>, reload the latest version from the server, or force overwrite the server version after confirming what will be replaced.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end', marginTop: 16 }}>
                <Button variant="default" onClick={() => setConflictStep('CONFIRM_RELOAD')}>
                  Reload latest…
                </Button>
                <Button
                  variant="default"
                  onClick={async () => {
                    const conflictId = draft.id || edit;
                    if (conflictId) {
                      const latest = await agreementsService.getAgreementById(conflictId, data.org).catch(() => null);
                      if (latest) setServerAgreement(latest);
                    }
                    setConflictStep('CONFIRM_OVERWRITE');
                  }}
                >
                  Overwrite server version…
                </Button>
                <Button variant="primary" onClick={handleKeepMyVersionAsNewDraft}>
                  Keep my version as new draft
                </Button>
              </div>
            </>
          )}

          {conflictStep === 'NEW_DRAFT_CREATED' && createdCopy && (
            <>
              <div className={s.success} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={20} />
                <span>Your local edits have been safely preserved in a new draft copy without overwriting the server version.</span>
              </div>
              <p>
                <b>New Draft Copy:</b> {createdCopy.title} ({createdCopy.referenceNumber})
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
                <Button
                  variant="default"
                  onClick={() => {
                    setConflictModalOpen(false);
                    setConflictStep('CHOICE');
                  }}
                >
                  Close
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setConflictModalOpen(false);
                    navigate({ to: '/app/agreements/$id', params: { id: createdCopy.id } });
                  }}
                >
                  Open new draft copy →
                </Button>
              </div>
            </>
          )}

          {conflictStep === 'CONFIRM_RELOAD' && (
            <>
              <div className={s.error} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={20} />
                <span>Confirm Discard & Reload</span>
              </div>
              <p>
                Are you sure you want to discard your local edits? Your unsaved changes in this session will be permanently replaced with the latest server version (v{serverAgreement?.rowVersion || 1}).
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
                <Button variant="default" onClick={() => setConflictStep('CHOICE')}>
                  Cancel
                </Button>
                <Button variant="danger" onClick={handleReloadLatest}>
                  Discard local edits & reload
                </Button>
              </div>
            </>
          )}

          {conflictStep === 'CONFIRM_OVERWRITE' && (
            <>
              <div className={s.error} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={20} />
                <span>Confirm Force Overwrite</span>
              </div>
              <p>
                <b>What will be lost:</b> Changes made in the other session on the server (v{serverAgreement?.rowVersion || 1}) will be permanently overwritten by your local draft.
              </p>
              <p className={s.muted}>
                Server title: <i>{serverAgreement?.title || 'Unknown'}</i> ({serverAgreement?.clauses?.length || 0} clauses).
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
                <Button variant="default" onClick={() => setConflictStep('CHOICE')}>
                  Cancel
                </Button>
                <Button variant="danger" onClick={handleForceOverwrite}>
                  Confirm force overwrite
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </main>
  );
}
