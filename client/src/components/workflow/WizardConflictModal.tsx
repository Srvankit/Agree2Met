import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button, Modal } from '@/components/demo/ui';
import s from '@/pages/pages.module.css';

export type ConflictStep = 'CHOICE' | 'CONFIRM_RELOAD' | 'CONFIRM_OVERWRITE' | 'NEW_DRAFT_CREATED';

export interface WizardConflictModalProps {
  open: boolean;
  step: ConflictStep;
  serverAgreement: {
    title?: string;
    rowVersion?: number;
    clauses?: Array<unknown>;
  } | null;
  createdCopy: {
    id: string;
    referenceNumber?: string;
    title: string;
  } | null;
  onClose: () => void;
  onStepChange: (step: ConflictStep) => void;
  onPrepareOverwrite: () => void | Promise<void>;
  onKeepAsNewDraft: () => void | Promise<void>;
  onReloadLatest: () => void | Promise<void>;
  onForceOverwrite: () => void | Promise<void>;
  onOpenCopy: (id: string) => void;
}

/**
 * Extracted 3-path concurrent modification conflict resolution modal for Wizard.jsx:
 * 1. Keep my version as a new draft copy (safe default)
 * 2. Reload latest server version (explicit discard confirmation)
 * 3. Force overwrite server version (explicit second confirmation showing what will be lost)
 */
export function WizardConflictModal({
  open,
  step,
  serverAgreement,
  createdCopy,
  onClose,
  onStepChange,
  onPrepareOverwrite,
  onKeepAsNewDraft,
  onReloadLatest,
  onForceOverwrite,
  onOpenCopy,
}: WizardConflictModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="Concurrent Modification Conflict">
      <div className={s['stack']}>
        {step === 'CHOICE' && (
          <>
            <div className={s['error']} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={20} />
              <span>
                This agreement was modified in another session. Your local changes conflict with the
                latest server version.
              </span>
            </div>
            <p>
              To prevent accidental data loss, you can save your local edits as a{' '}
              <b>new draft copy</b>, reload the latest version from the server, or force overwrite
              the server version after confirming what will be replaced.
            </p>
            <div
              style={{
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
                justifyContent: 'flex-end',
                marginTop: 16,
              }}
            >
              <Button variant="default" onClick={() => onStepChange('CONFIRM_RELOAD')}>
                Reload latest…
              </Button>
              <Button variant="default" onClick={onPrepareOverwrite}>
                Overwrite server version…
              </Button>
              <Button variant="primary" onClick={onKeepAsNewDraft}>
                Keep my version as new draft
              </Button>
            </div>
          </>
        )}

        {step === 'NEW_DRAFT_CREATED' && createdCopy && (
          <>
            <div className={s['success']} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={20} />
              <span>
                Your local edits have been safely preserved in a new draft copy without overwriting
                the server version.
              </span>
            </div>
            <p>
              <b>New Draft Copy:</b> {createdCopy.title} ({createdCopy.referenceNumber})
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <Button variant="default" onClick={onClose}>
                Close
              </Button>
              <Button variant="primary" onClick={() => onOpenCopy(createdCopy.id)}>
                Open new draft copy →
              </Button>
            </div>
          </>
        )}

        {step === 'CONFIRM_RELOAD' && (
          <>
            <div className={s['error']} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={20} />
              <span>Confirm Discard &amp; Reload</span>
            </div>
            <p>
              Are you sure you want to discard your local edits? Your unsaved changes in this
              session will be permanently replaced with the latest server version (v
              {serverAgreement?.rowVersion || 1}).
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <Button variant="default" onClick={() => onStepChange('CHOICE')}>
                Cancel
              </Button>
              <Button variant="danger" onClick={onReloadLatest}>
                Discard local edits &amp; reload
              </Button>
            </div>
          </>
        )}

        {step === 'CONFIRM_OVERWRITE' && (
          <>
            <div className={s['error']} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={20} />
              <span>Confirm Force Overwrite</span>
            </div>
            <p>
              <b>What will be lost:</b> Changes made in the other session on the server (v
              {serverAgreement?.rowVersion || 1}) will be permanently overwritten by your local
              draft.
            </p>
            <p className={s['muted']}>
              Server title: <i>{serverAgreement?.title || 'Unknown'}</i> (
              {serverAgreement?.clauses?.length || 0} clauses).
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <Button variant="default" onClick={() => onStepChange('CHOICE')}>
                Cancel
              </Button>
              <Button variant="danger" onClick={onForceOverwrite}>
                Confirm force overwrite
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
