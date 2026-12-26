import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Copy, Archive, Download, Trash2, Eye, PenLine, X } from 'lucide-react';
import { Button, Badge, Menu, Avatar, EmptyState } from './ui';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { AgreementLink } from './Shell';
import { useWorkspace } from '../../context/Workspace';
import { canEdit, canDelete, validActions, canWrite } from '../../domain/lifecycle';
import { download, documentText, money, dateLabel } from '../../services/mock';
import { isServiceReal } from '../../services/serviceMode';
import { agreementsService } from '../../services/agreementsService';
import { documentsService } from '../../services/documentsService';
import s from '../../pages/pages.module.css';

export function AgreementActions({ agreement: a }) {
  const { update, editAgreement, data, toast } = useWorkspace();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isReal = isServiceReal('agreements') || isServiceReal('agreements-write');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function duplicate() {
    if (isReal) {
      try {
        const copy = await agreementsService.duplicateAgreement(a.id, data.org);
        await queryClient.invalidateQueries({ queryKey: ['agreements'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        await queryClient.invalidateQueries({ queryKey: ['analytics'] });
        toast('Agreement duplicated');
        navigate({ to: '/app/agreements/$id', params: { id: copy.id } });
      } catch (err) {
        toast('Failed to duplicate agreement');
      }
      return;
    }

    const copy = {
      ...a,
      id: `AG-2026-${Date.now()}`,
      title: `${a.title} (copy)`,
      status: 'Draft',
      token: `demo-${Date.now()}`,
      audit: [],
      archived: false,
      parties: (a.parties || []).map((p) => ({ ...p, signed: false })),
    };
    update((d) => ({ ...d, agreements: [copy, ...d.agreements] }));
    toast('Agreement duplicated');
  }

  async function toggleArchive() {
    if (isReal) {
      try {
        await agreementsService.archiveAgreement(a.id, !a.archived, data.org);
        await queryClient.invalidateQueries({ queryKey: ['agreements'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        toast(a.archived ? 'Agreement restored' : 'Agreement archived');
      } catch (err) {
        toast('Failed to update archive status');
      }
      return;
    }

    await editAgreement(
      a.id,
      { archived: !a.archived },
      a.archived ? 'Agreement restored' : 'Agreement archived'
    );
  }

  async function cancelAgreement() {
    if (isReal) {
      try {
        await agreementsService.changeStatus(a.id, 'CANCELLED', 'Agreement cancelled', data.org);
        await queryClient.invalidateQueries({ queryKey: ['agreements'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        toast('Agreement cancelled');
      } catch (err) {
        toast(err.message || 'Failed to cancel agreement');
      }
      return;
    }

    await editAgreement(a.id, { status: 'Cancelled' }, 'Agreement cancelled');
  }

  async function executeDeleteAgreement() {
    setDeleting(true);
    try {
      if (isReal) {
        await agreementsService.deleteAgreement(a.id, data.org);
        await queryClient.invalidateQueries({ queryKey: ['agreements'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        await queryClient.invalidateQueries({ queryKey: ['shell'] });
        toast('Agreement deleted');
        setConfirmDeleteOpen(false);
        return;
      }

      update((d) => ({ ...d, agreements: d.agreements.filter((x) => x.id !== a.id) }));
      toast('Agreement deleted');
      setConfirmDeleteOpen(false);
    } catch (err) {
      toast(err?.message || 'Failed to delete agreement');
    } finally {
      setDeleting(false);
    }
  }

  async function downloadPdf() {
    if (documentsService.isReal()) {
      try {
        toast('Requesting PDF generation...');
        const doc = await documentsService.requestPdf(a.id, {}, data.org);
        let readyDoc = doc;
        if (doc.status !== 'READY') {
          toast('Rendering PDF document...');
          readyDoc = await documentsService.pollPdfUntilReady(doc.id, 30, 1500, data.org);
        }
        const dl = await documentsService.downloadDocument(readyDoc.id, data.org);
        await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename);
        toast('PDF downloaded successfully');
      } catch (err) {
        toast(err.message || 'Failed to download PDF');
      }
      return;
    }

    download(`${a.id}.txt`, documentText(a));
  }

  const isEditable = canEdit(a.status);
  const isDeletable = canDelete(a.status);
  const canCancel =
    validActions(a.status).includes('Cancelled') ||
    validActions(a.status).includes('CANCELLED') ||
    ['Draft', 'DRAFT', 'Pending Review', 'PENDING_REVIEW'].includes(a.status);

  return (
    <>
    <Menu>
      <Button
        variant="ghost"
        icon={Eye}
        onClick={() => navigate({ to: '/app/agreements/$id', params: { id: a.id } })}
      >
        View agreement
      </Button>

      {canWrite(data.demoRole) && (
        <>
          {isEditable && (
            <Button
              variant="ghost"
              icon={PenLine}
              onClick={() => navigate({ to: '/app/new', search: { edit: a.id } })}
            >
              Edit agreement
            </Button>
          )}

          <Button variant="ghost" icon={Copy} onClick={duplicate}>
            Duplicate
          </Button>

          <Button variant="ghost" icon={Archive} onClick={toggleArchive}>
            {a.archived ? 'Restore' : 'Archive'}
          </Button>

          {canCancel && (
            <Button variant="ghost" icon={X} onClick={cancelAgreement}>
              Cancel agreement
            </Button>
          )}

          {isDeletable && (
            <Button variant="danger" icon={Trash2} onClick={() => setConfirmDeleteOpen(true)}>
              Delete
            </Button>
          )}
        </>
      )}

      <Button variant="ghost" icon={Download} onClick={downloadPdf}>
        Download PDF
      </Button>
    </Menu>
    <ConfirmDialog
      open={confirmDeleteOpen}
      onOpenChange={setConfirmDeleteOpen}
      title="Delete agreement?"
      description={`Delete “${a.title}”? This cannot be undone.`}
      confirmLabel="Delete agreement"
      variant="destructive"
      loading={deleting}
      onConfirm={executeDeleteAgreement}
    />
    </>
  );
}

export function AgreementTable({
  rows,
  selectable = false,
  selected = [],
  onSelect = () => {},
  compact = false,
}) {
  if (!rows.length) return <EmptyState />;

  return (
    <>
      <div className={`${s.tableWrap} ${s.tableDesktop}`}>
        <table className={s.table}>
          <thead>
            <tr>
              {selectable && (
                <th>
                  <input
                    className={s.check}
                    type="checkbox"
                    aria-label="Select all agreements"
                    checked={rows.every((a) => selected.includes(a.id))}
                    onChange={(e) => onSelect(e.target.checked ? rows.map((a) => a.id) : [])}
                  />
                </th>
              )}
              <th>Agreement name</th>
              {!compact && <th>Category</th>}
              <th>Status</th>
              <th className={compact ? s.hideTablet : ''}>Parties</th>
              {!compact && <th>Value</th>}
              <th>{compact ? 'Last updated' : 'Deadline'}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                {selectable && (
                  <td>
                    <input
                      className={s.check}
                      type="checkbox"
                      aria-label={`Select ${a.title}`}
                      checked={selected.includes(a.id)}
                      onChange={(e) =>
                        onSelect(
                          e.target.checked ? [...selected, a.id] : selected.filter((x) => x !== a.id)
                        )
                      }
                    />
                  </td>
                )}
                <td>
                  <AgreementLink id={a.id} className={s.tableTitle}>
                    <span className={s.fileIcon}>
                      <FileText />
                    </span>
                    <div>
                      <strong>{a.title}</strong>
                      <div className={s.reference}>{a.referenceNumber || a.id}</div>
                    </div>
                  </AgreementLink>
                </td>
                {!compact && <td className={s.muted}>{a.category}</td>}
                <td>
                  <Badge status={a.status} />
                </td>
                <td className={compact ? s.hideTablet : ''}>
                  <div className={s.flex}>
                    {(a.parties || []).slice(0, 2).map((p) => (
                      <Avatar key={p.email || p.name} name={p.name} />
                    ))}
                  </div>
                </td>
                {!compact && <td>{money(a.value)}</td>}
                <td className={s.muted}>{dateLabel(compact ? a.created : a.deadline)}</td>
                <td>
                  <AgreementActions agreement={a} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={s.mobileCards}>
        {rows.map((a) => (
          <article key={a.id} className={s.mobileCard}>
            <div className={s.between}>
              <div className={s.flex} style={{ minWidth: 0 }}>
                {selectable && (
                  <input
                    className={s.check}
                    type="checkbox"
                    aria-label={`Select ${a.title}`}
                    checked={selected.includes(a.id)}
                    onChange={(e) =>
                      onSelect(
                        e.target.checked ? [...selected, a.id] : selected.filter((x) => x !== a.id)
                      )
                    }
                  />
                )}
                <AgreementLink id={a.id} className={s.tableTitle} style={{ minWidth: 0 }}>
                  <div>
                    <strong>{a.title}</strong>
                    <div className={s.reference}>{a.referenceNumber || a.id}</div>
                  </div>
                </AgreementLink>
              </div>
              <AgreementActions agreement={a} />
            </div>
            <div className={s.between} style={{ flexWrap: 'wrap' }}>
              <Badge status={a.status} />
              <span className={s.muted} style={{ fontSize: 11 }}>
                {compact ? dateLabel(a.created) : `${a.category} · ${dateLabel(a.deadline)}`}
              </span>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
