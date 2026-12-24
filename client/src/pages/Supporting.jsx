import { useState, useEffect } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  Plus,
  Trash2,
  PenLine,
  FileText,
  Download,
  Check,
  CalendarDays,
  List,
  ChevronLeft,
  ChevronRight,
  Users,
  Search,
  Mail,
  Info,
  Eye,
  HardDrive,
} from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { useWorkspace } from '../context/Workspace';
import {
  Button,
  Input,
  Select,
  Textarea,
  Modal,
  EmptyState,
  Tabs,
  IconButton,
  Avatar,
  Badge,
  Skeleton,
} from '../components/demo/ui';
import { AgreementLink } from '../components/demo/Shell';
import { AttachmentPreviewModal } from '../components/demo/AttachmentPreviewModal';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { ActivityChart, CategoryBars, StatusDonut } from '../components/demo/Charts';
import { attachmentsService } from '../services/attachmentsService';
import { stats, download, documentText, dateLabel } from '../services/mock';
import { canManage } from '../domain/lifecycle';
import { organizationsService } from '../services/organizationsService';
import { analyticsService } from '../services/analyticsService';
import { dashboardService } from '../services/dashboardService';
import { documentsService } from '../services/documentsService';
import { notificationsService } from '../services/notificationsService';
import { remindersService } from '../services/remindersService';
import { isServiceReal } from '../services/serviceMode';
import { Deadlines } from './Deadlines';
import { Notifications } from './Notifications';
import { Team } from './Team';
import s from './pages.module.css';

export function Supporting({ page }) {
  if (page === 'deadlines') return <Deadlines />;
  if (page === 'notifications') return <Notifications />;
  if (page === 'team') return <Team />;
  return <SupportingLegacy page={page} />;
}

function SupportingLegacy({ page }) {
  const { data, update, toast, user } = useWorkspace();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('MEMBER');
  const [editing, setEditing] = useState(null);
  const [tab, setTab] = useState('All');
  const [range, setRange] = useState('This month');
  const [view, setView] = useState('Calendar');
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [year, setYear] = useState(() => new Date().getFullYear());

  // Real service modes
  const isOrgReal = isServiceReal('organizations');
  const isAnalyticsReal = isServiceReal('analytics');
  const isDashboardReal = isServiceReal('dashboard');
  const isDocumentsReal = documentsService.isReal();
  const isNotificationsReal = Boolean(user && user.id !== 'usr-demo-01' && notificationsService.isReal());
  const isRemindersReal = Boolean(user && user.id !== 'usr-demo-01' && remindersService.isReal());

  const [realMembers, setRealMembers] = useState([]);
  const [realInvitations, setRealInvitations] = useState([]);
  const [loadingTeam, setLoadingTeam] = useState(false);

  const [realAnalytics, setRealAnalytics] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [realDeadlines, setRealDeadlines] = useState([]);
  const [realReminders, setRealReminders] = useState([]);
  const [loadingDeadlines, setLoadingDeadlines] = useState(false);

  const [realNotifications, setRealNotifications] = useState([]);
  const [notifNextCursor, setNotifNextCursor] = useState(null);
  const [notifHasMore, setNotifHasMore] = useState(false);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [notifFilterEvent, setNotifFilterEvent] = useState('');

  const [realDocuments, setRealDocuments] = useState([]);
  const [loadingDocuments, setLoadingDocuments] = useState(false);
  const [docPage, setDocPage] = useState(1);
  const [docTotalPages, setDocTotalPages] = useState(1);
  const [docKind, setDocKind] = useState('ALL');
  const [storageUsage, setStorageUsage] = useState(null);
  const [libPreviewOpen, setLibPreviewOpen] = useState(false);
  const [libPreviewAtt, setLibPreviewAtt] = useState(null);
  const [libPreviewUrl, setLibPreviewUrl] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const rows = data.agreements.filter((a) => a.org === data.org && !a.archived);

  // RBAC permission check
  const currentUserRole = (user?.role || data.demoRole || 'Member').toUpperCase();
  const admin = isOrgReal
    ? ['OWNER', 'ADMIN'].includes(currentUserRole)
    : canManage(data.demoRole);

  const titles = {
    documents: 'Documents',
    templates: 'Templates',
    deadlines: 'Deadlines',
    notifications: 'Notifications',
    analytics: 'Analytics',
    team: 'Team',
  };

  const loadTeamData = async () => {
    if (!isOrgReal) return;
    setLoadingTeam(true);
    try {
      const res = await organizationsService.getMembers(data.org || undefined);
      setRealMembers(res.members || []);
      setRealInvitations(res.invitations || []);
    } catch (e) {
      console.warn('Failed to load team members:', e);
    } finally {
      setLoadingTeam(false);
    }
  };

  const loadAnalyticsData = async () => {
    if (!isAnalyticsReal) return;
    setLoadingAnalytics(true);
    try {
      const res = await analyticsService.getOverview({ granularity: 'month' }, data.org);
      setRealAnalytics(res);
    } catch (e) {
      console.warn('Failed to load analytics overview:', e);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const loadDeadlinesData = async () => {
    if (!isDashboardReal && !isRemindersReal) return;
    setLoadingDeadlines(true);
    try {
      const monthStart = new Date(Date.UTC(year, month, 1)).toISOString();
      const monthEnd = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59)).toISOString();
      const [deadlinesRes, remRes] = await Promise.all([
        isDashboardReal && user && user.id !== 'usr-demo-01'
          ? dashboardService.getDeadlines(60, data.org).catch(() => [])
          : Promise.resolve([]),
        isRemindersReal
          ? remindersService.listOrgReminders({ from: monthStart, to: monthEnd }, data.org).catch(() => [])
          : Promise.resolve([]),
      ]);
      setRealDeadlines(Array.isArray(deadlinesRes) ? deadlinesRes : []);
      setRealReminders(Array.isArray(remRes) ? remRes : []);
    } catch (e) {
      console.warn('Failed to load deadlines/reminders:', e);
    } finally {
      setLoadingDeadlines(false);
    }
  };

  const loadNotificationsData = async (cursor = null, append = false) => {
    if (!isNotificationsReal) return;
    setLoadingNotifs(true);
    try {
      const res = await notificationsService.list(
        {
          unreadOnly: tab === 'Unread',
          eventType: notifFilterEvent || undefined,
          cursor: cursor || undefined,
          limit: 20,
        },
        data.org
      );
      setRealNotifications((prev) => (append ? [...prev, ...(res.items || [])] : res.items || []));
      setNotifNextCursor(res.nextCursor || null);
      setNotifHasMore(Boolean(res.hasMore));
    } catch (e) {
      console.warn('Failed to load notifications:', e);
    } finally {
      setLoadingNotifs(false);
    }
  };

  const loadDocumentsData = async () => {
    if (!isDocumentsReal) return;
    setLoadingDocuments(true);
    try {
      if (attachmentsService.isLibraryReal()) {
        const [libRes, usageRes] = await Promise.all([
          attachmentsService.listUnifiedLibrary(
            {
              page: docPage,
              limit: 12,
              kind: docKind,
              search: search.trim() || undefined,
            },
            data.org
          ),
          attachmentsService.getStorageUsage(data.org).catch(() => null),
        ]);
        setRealDocuments(libRes.items || []);
        setDocTotalPages(libRes.pagination?.totalPages || 1);
        if (usageRes) setStorageUsage(usageRes);
      } else {
        const res = await documentsService.listOrganizationDocuments(
          { page: docPage, limit: 12, search: search.trim() || undefined },
          data.org
        );
        setRealDocuments(res.documents || []);
        setDocTotalPages(res.pagination?.totalPages || 1);
      }
    } catch (e) {
      console.warn('Failed to load org documents:', e);
    } finally {
      setLoadingDocuments(false);
    }
  };

  useEffect(() => {
    // Clear cached organization-scoped feeds when switching organization
    setRealNotifications([]);
    setRealDeadlines([]);
    setRealReminders([]);
    setNotifNextCursor(null);
    setNotifHasMore(false);

    if (page === 'team' && isOrgReal) {
      loadTeamData();
    } else if (page === 'analytics' && isAnalyticsReal) {
      loadAnalyticsData();
    } else if (page === 'deadlines' && (isDashboardReal || isRemindersReal)) {
      loadDeadlinesData();
    } else if (page === 'documents' && isDocumentsReal) {
      loadDocumentsData();
    } else if (page === 'notifications' && isNotificationsReal) {
      loadNotificationsData(null, false);
    }
  }, [page, isOrgReal, isAnalyticsReal, isDashboardReal, isDocumentsReal, isNotificationsReal, isRemindersReal, docPage, docKind, search, data.org, tab, notifFilterEvent, month, year]);

  async function exportCSV() {
    if (isAnalyticsReal) {
      try {
        const blob = await analyticsService.exportCsv({}, data.org);
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `agree2met-analytics-${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        toast('Analytics exported successfully.');
      } catch {
        toast('Failed to export analytics CSV.');
      }
    } else {
      download(
        'agree2met-analytics.csv',
        `Metric,Value\n${Object.entries(stats(rows))
          .map(([key, value]) => `${key},${value}`)
          .join('\n')}`,
        'text/csv'
      );
    }
  }

  async function save(e) {
    e.preventDefault();
    if (page === 'templates') {
      if (
        data.categories.some(
          (c) => c.toLowerCase() === name.trim().toLowerCase() && c !== editing
        )
      ) {
        toast('A category with that name already exists');
        return;
      }
      update((d) => ({
        ...d,
        categories: editing
          ? d.categories.map((c) => (c === editing ? name.trim() : c))
          : [...d.categories, name.trim()],
      }));
      toast(editing ? 'Category updated' : 'Category created');
    } else {
      // Team invitation
      if (isOrgReal) {
        try {
          await organizationsService.inviteMember(
            data.org || 'default',
            email.trim(),
            role.toUpperCase()
          );
          toast(`Invitation sent to ${email.trim()}`);
          await loadTeamData();
        } catch (err) {
          toast(err?.message || 'Failed to send invitation');
        }
      } else {
        update((d) => ({
          ...d,
          team: [
            ...d.team,
            { id: Date.now(), name: name.trim(), email, role, status: 'Invited' },
          ],
        }));
        toast('Team invitation created (demo)');
      }
    }
    setOpen(false);
    setName('');
    setEmail('');
    setEditing(null);
  }

  async function handleRoleChange(memberId, newRole) {
    if (isOrgReal) {
      try {
        await organizationsService.updateMemberRole(
          data.org || 'default',
          memberId,
          newRole.toUpperCase()
        );
        toast('Member role updated');
        await loadTeamData();
      } catch (err) {
        toast(err?.message || 'Failed to update member role');
      }
    } else {
      update((d) => ({
        ...d,
        team: d.team.map((m) => (m.id === memberId ? { ...m, role: newRole } : m)),
      }));
      toast('Demo role updated');
    }
  }

  async function executeRemoveMember(memberId) {
    if (isOrgReal) {
      try {
        await organizationsService.removeMember(data.org || 'default', memberId);
        toast('Member removed');
        await loadTeamData();
      } catch (err) {
        toast(err?.message || 'Failed to remove member');
      }
    } else {
      update((d) => ({
        ...d,
        team: d.team.filter((m) => m.id !== memberId),
      }));
      toast('Member removed');
    }
  }

  function handleRemoveMember(memberId, memberName) {
    setPendingConfirm({
      title: 'Remove team member?',
      description: `Remove ${memberName} from the team? They will lose access to this workspace.`,
      confirmLabel: 'Remove member',
      onConfirm: () => executeRemoveMember(memberId),
    });
  }

  function moveMonth(direction) {
    const date = new Date(year, month + direction, 1);
    setMonth(date.getMonth());
    setYear(date.getFullYear());
  }

  return (
    <main className={s.page}>
      <div className={s.heading}>
        <div>
          <h1>{titles[page]}</h1>
          <p>
            {
              {
                documents: 'Your agreement documents, all in one place.',
                templates: 'A strong starting point for every agreement.',
                deadlines: 'Stay one step ahead of what’s next.',
                notifications: 'Updates that keep everyone on the same page.',
                analytics: 'The bigger picture behind your agreements.',
                team: 'Good agreements start with great people.',
              }[page]
            }
          </p>
        </div>
        <div className={s.headingActions}>
          {page === 'analytics' && (
            <>
              <Select
                aria-label="Analytics range"
                options={['This month', 'Last 7 days']}
                value={range}
                onChange={(e) => setRange(e.target.value)}
              />
              <Button icon={Download} onClick={exportCSV}>
                Export CSV
              </Button>
            </>
          )}
          {['templates', 'team'].includes(page) && admin && (
            <Button
              variant="primary"
              icon={Plus}
              onClick={() => {
                setEditing(null);
                setName('');
                setOpen(true);
              }}
            >
              {page === 'team' ? 'Invite member' : 'New category'}
            </Button>
          )}
          {page === 'notifications' && (
            <Button
              icon={Check}
              onClick={async () => {
                if (isNotificationsReal) {
                  try {
                    await notificationsService.markAllRead(data.org);
                    setRealNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                    window.dispatchEvent(new Event('agree2met:notifications-changed'));
                    toast('All notifications marked read');
                  } catch (err) {
                    toast(err?.message || 'Failed to mark notifications read');
                  }
                  return;
                }
                update((d) => ({
                  ...d,
                  notifications: d.notifications.map((n) => ({ ...n, read: true })),
                }));
                toast('All notifications marked read');
              }}
            >
              Mark all read
            </Button>
          )}
        </div>
      </div>

      {page === 'documents' && (
        <>
          <div className={s.toolbar}>
            <div className={s.search}>
              <Search />
              <Input
                placeholder="Search documents…"
                aria-label="Search documents"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setDocPage(1);
                }}
              />
            </div>
            {isDocumentsReal && attachmentsService.isLibraryReal() && (
              <Select
                label="Type"
                aria-label="Filter document type"
                value={docKind}
                onChange={(e) => {
                  setDocKind(e.target.value);
                  setDocPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All files' },
                  { value: 'PDF', label: 'Generated PDFs' },
                  { value: 'ATTACHMENT', label: 'Attachments' },
                ]}
              />
            )}
          </div>
          {isDocumentsReal && storageUsage && (
            <div className={s.panel} style={{ marginBottom: 16 }}>
              <div className={s.between}>
                <strong>
                  <HardDrive size={15} /> Storage Usage
                </strong>
                <span className={s.muted}>
                  {Math.round(storageUsage.usedBytes / (1024 * 1024) * 10) / 10} MB of{' '}
                  {Math.round(storageUsage.quotaBytes / (1024 * 1024))} MB ({storageUsage.percentUsed}%) ·{' '}
                  {storageUsage.documentCount} PDFs · {storageUsage.attachmentCount} attachments
                </span>
              </div>
              <div
                style={{
                  marginTop: 8,
                  height: 8,
                  borderRadius: 999,
                  background: 'var(--bg-subtle, #e2e8f0)',
                  overflow: 'hidden',
                }}
                role="progressbar"
                aria-label="Organization storage quota usage"
                aria-valuenow={storageUsage.percentUsed}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  style={{
                    width: `${Math.min(100, storageUsage.percentUsed)}%`,
                    height: '100%',
                    background: storageUsage.percentUsed > 85 ? 'var(--danger, #dc2626)' : 'var(--accent, #2563eb)',
                  }}
                />
              </div>
            </div>
          )}
          {isDocumentsReal ? (
            loadingDocuments ? (
              <Skeleton />
            ) : realDocuments.length ? (
              <>
                <div className={s.listCards}>
                  {realDocuments.map((doc) => {
                    const isAttachment = doc.kind === 'ATTACHMENT';
                    const title = doc.agreementTitle || doc.agreement?.title || 'Agreement Document';
                    const agId = doc.agreementId || doc.agreement?.id;
                    const refNum = doc.referenceNumber || doc.agreement?.referenceNumber || agId;
                    const filename = doc.filename || `${title}.pdf`;
                    const sizeKb = doc.fileSizeBytes ? Math.max(1, Math.round(Number(doc.fileSizeBytes) / 1024)) : null;

                    const handleOpenPreview = async () => {
                      try {
                        if (isAttachment) {
                          const dl = await attachmentsService.getDownloadUrl(agId, doc.id, 'inline', data.org);
                          setLibPreviewAtt({
                            id: doc.id,
                            originalFilename: dl.filename || filename,
                            mimeType: dl.mimeType || doc.mimeType,
                            fileSizeBytes: dl.fileSizeBytes ?? doc.fileSizeBytes,
                            sha256: dl.sha256 || doc.sha256,
                          });
                          setLibPreviewUrl(dl.downloadUrl);
                          setLibPreviewOpen(true);
                        } else {
                          const dl = await documentsService.downloadDocument(doc.id, data.org);
                          setLibPreviewAtt({
                            id: doc.id,
                            originalFilename: dl.filename || filename,
                            mimeType: 'application/pdf',
                            fileSizeBytes: doc.fileSizeBytes,
                            sha256: doc.sha256,
                          });
                          setLibPreviewUrl(dl.downloadUrl);
                          setLibPreviewOpen(true);
                        }
                      } catch (err) {
                        toast(err.message || 'Preview failed');
                      }
                    };

                    const handleDownload = async () => {
                      try {
                        if (isAttachment) {
                          const dl = await attachmentsService.getDownloadUrl(agId, doc.id, 'attachment', data.org);
                          await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename || filename);
                        } else {
                          const dl = await documentsService.downloadDocument(doc.id, data.org);
                          await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename || filename);
                        }
                      } catch (err) {
                        toast(err.message || 'Download failed');
                      }
                    };

                    return (
                      <article className={s.agreementCard} key={`${doc.kind || 'PDF'}-${doc.id}`}>
                        <FileText className={s.muted} />
                        {agId ? (
                          <AgreementLink id={agId}>
                            <h3>{filename}</h3>
                          </AgreementLink>
                        ) : (
                          <h3>{filename}</h3>
                        )}
                        <p>
                          {title} · {refNum}
                          {doc.versionNumber ? ` · v${doc.versionNumber}` : ''}
                          {isAttachment ? ' · Attachment' : ' · Generated PDF'}
                        </p>
                        <div className={s.between}>
                          <Badge
                            status={
                              doc.status === 'READY' || doc.status === 'CLEAN' || doc.status === 'SKIPPED'
                                ? 'Completed'
                                : doc.status === 'FAILED' || doc.status === 'INFECTED'
                                  ? 'Rejected'
                                  : 'Pending Review'
                            }
                          />
                          <span className={s.muted}>
                            {doc.pageCount ? `${doc.pageCount} p. · ` : ''}
                            {sizeKb ? `${sizeKb} KB` : ''}
                          </span>
                        </div>
                        {doc.status === 'READY' || isAttachment ? (
                          <div className={s.rowActions}>
                            <Button icon={Eye} onClick={handleOpenPreview}>
                              Preview
                            </Button>
                            <Button icon={Download} onClick={handleDownload}>
                              Download
                            </Button>
                          </div>
                        ) : doc.status === 'FAILED' ? (
                          <span className={s.error}>{doc.errorMessage || 'Generation failed'}</span>
                        ) : (
                          <Button disabled icon={Download}>
                            Rendering…
                          </Button>
                        )}
                      </article>
                    );
                  })}
                </div>
                {docTotalPages > 1 && (
                  <div className={s.between} style={{ marginTop: 12 }}>
                    <Button disabled={docPage <= 1} onClick={() => setDocPage((p) => Math.max(1, p - 1))}>
                      Previous
                    </Button>
                    <span className={s.muted}>
                      Page {docPage} of {docTotalPages}
                    </span>
                    <Button disabled={docPage >= docTotalPages} onClick={() => setDocPage((p) => p + 1)}>
                      Next
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <EmptyState title="No documents found" text="Generate a PDF or upload supporting attachments inside any agreement to populate your documents library." />
            )
          ) : (
            <>
              <div className={s.listCards}>
                {rows
                  .filter((a) => a.title.toLowerCase().includes(search.toLowerCase()))
                  .map((a) => (
                    <article className={s.agreementCard} key={a.id}>
                      <FileText className={s.muted} />
                      <AgreementLink id={a.id}>
                        <h3>{a.title}</h3>
                      </AgreementLink>
                      <p>
                        {a.id} · {a.category}
                      </p>
                      <Badge status={a.status} />
                      <Button icon={Download} onClick={() => download(`${a.id}.txt`, documentText(a))}>
                        Download document
                      </Button>
                    </article>
                  ))}
              </div>
              {!rows.some((a) => a.title.toLowerCase().includes(search.toLowerCase())) && (
                <EmptyState title="No documents found" />
              )}
            </>
          )}
        </>
      )}

      {page === 'templates' && (
        <>
          <div className={s.listCards}>
            {data.categories.map((category, i) => (
              <article className={s.agreementCard} key={category}>
                <div className={s.between}>
                  <FileText className={s.muted} />
                  <span className={s.eyebrow}>Template {String(i + 1).padStart(2, '0')}</span>
                </div>
                <h3>{category}</h3>
                <p>Scope, payment terms, confidentiality and termination.</p>
                <div className={s.between}>
                  <Button
                    onClick={() => {
                      localStorage.setItem(
                        'agree2met-wizard',
                        JSON.stringify({
                          title: '',
                          category,
                          description: '',
                          deadline: '2026-12-15',
                          parties: [
                            { name: data.profile.name, email: data.profile.email, signed: false },
                            { name: '', email: '', signed: false },
                          ],
                          clauses: [
                            {
                              title: `${category} scope`,
                              text: `The parties agree to the deliverables, duties and scope described in this ${category.toLowerCase()}.`,
                            },
                            {
                              title: 'Confidentiality',
                              text: 'Both parties will protect confidential information and use it only for the purposes of this agreement.',
                            },
                          ],
                          milestones: [{ title: 'Completion', amount: 0 }],
                          value: 0,
                          status: 'Draft',
                          audit: [],
                          versions: [],
                          files: [],
                          reminders: [],
                          archived: false,
                        })
                      );
                      navigate({ to: '/app/new' });
                    }}
                  >
                    Use template
                  </Button>
                  {admin && (
                    <div className={s.flex}>
                      <IconButton
                        icon={PenLine}
                        label={`Edit ${category}`}
                        onClick={() => {
                          setEditing(category);
                          setName(category);
                          setOpen(true);
                        }}
                      />
                      <IconButton
                        icon={Trash2}
                        label={`Delete ${category}`}
                        onClick={() => {
                          setPendingConfirm({
                            title: 'Delete category?',
                            description: `Delete the ${category} category? Existing agreements will not change.`,
                            confirmLabel: 'Delete category',
                            onConfirm: () => {
                              update((d) => ({
                                ...d,
                                categories: d.categories.filter((c) => c !== category),
                              }));
                              toast('Category deleted');
                            },
                          });
                        }}
                      />
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
          {!data.categories.length && (
            <EmptyState
              title="No categories yet"
              text="Create your first category to organize reusable agreements."
            />
          )}
        </>
      )}

      {page === 'deadlines' && (
        <>
          <div className={s.toolbar}>
            <Button
              icon={view === 'Calendar' ? List : CalendarDays}
              onClick={() => setView(view === 'Calendar' ? 'List' : 'Calendar')}
            >
              {view === 'Calendar' ? 'List view' : 'Calendar view'}
            </Button>
            <div className={s.flex}>
              <IconButton icon={ChevronLeft} label="Previous month" onClick={() => moveMonth(-1)} />
              <b>
                {new Date(year, month).toLocaleDateString('en-US', {
                  month: 'long',
                  year: 'numeric',
                })}
              </b>
              <IconButton icon={ChevronRight} label="Next month" onClick={() => moveMonth(1)} />
            </div>
          </div>
          {(() => {
            const deadlineEvents = isRemindersReal || (isDashboardReal && realDeadlines.length > 0)
              ? [
                  ...realDeadlines.map((d) => ({
                    id: `dl-${d.id}`,
                    agreementId: d.id,
                    title: d.title,
                    dateKey: (d.expirationDate || '').slice(0, 10),
                    subtitle: `${d.referenceNumber || ''} · Expires`,
                    status: d.status,
                  })),
                  ...realReminders.map((r) => ({
                    id: `rem-${r.id}`,
                    agreementId: r.agreementId,
                    title: `${r.agreement?.title || 'Reminder'} (${r.recipientName})`,
                    dateKey: (r.scheduledFor || '').slice(0, 10),
                    subtitle: `${r.isAuto ? 'Auto' : 'Manual'} reminder · ${r.status}`,
                    status: r.status,
                  })),
                ]
              : rows.map((a) => ({
                  id: a.id,
                  agreementId: a.id,
                  title: a.title,
                  dateKey: a.deadline,
                  subtitle: a.client,
                  status: a.status,
                }));

            if (loadingDeadlines) {
              return <Skeleton />;
            }

            if (view === 'Calendar') {
              return (
                <div className={s.tableWrap}>
                  <div className={s.calendar}>
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                      <div className={s.calendarHeader} key={day}>
                        {day}
                      </div>
                    ))}
                    {Array.from({ length: new Date(year, month, 1).getDay() }, (_, i) => (
                      <div key={`blank${i}`} className={s.calendarCell} />
                    ))}
                    {Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => {
                      const day = i + 1;
                      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                      return (
                        <div key={day} className={s.calendarCell}>
                          {day}
                          {deadlineEvents
                            .filter((ev) => ev.dateKey === key)
                            .map((ev) => (
                              <AgreementLink key={ev.id} id={ev.agreementId} title={ev.title}>
                                {ev.title}
                              </AgreementLink>
                            ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            return (
              <section className={s.panel}>
                {deadlineEvents.length === 0 ? (
                  <EmptyState title="No upcoming deadlines or reminders" text="Scheduled reminders and expiring agreements appear here." />
                ) : (
                  [...deadlineEvents]
                    .sort((a, b) => (a.dateKey || '').localeCompare(b.dateKey || ''))
                    .map((ev) => (
                      <div key={ev.id} className={s.notification}>
                        <CalendarDays size={20} />
                        <div style={{ flex: 1 }}>
                          <AgreementLink id={ev.agreementId}>
                            <h3>{ev.title}</h3>
                          </AgreementLink>
                          <p>
                            {ev.dateKey ? dateLabel(ev.dateKey) : 'Scheduled'} · {ev.subtitle}
                          </p>
                        </div>
                        <Badge status={ev.status} />
                        <AgreementLink id={ev.agreementId} className={s.textLink}>
                          Open →
                        </AgreementLink>
                      </div>
                    ))
                )}
              </section>
            );
          })()}
        </>
      )}

      {page === 'notifications' && (
        <>
          <div className={s.toolbar}>
            <Tabs items={['All', 'Unread']} value={tab} onChange={setTab} />
            {isNotificationsReal && (
              <Select
                aria-label="Filter notifications by event"
                options={[
                  { value: '', label: 'All events' },
                  { value: 'AGREEMENT_SIGNED', label: 'Signatures recorded' },
                  { value: 'AGREEMENT_COMPLETED', label: 'Agreements completed' },
                  { value: 'INVITATION_VIEWED', label: 'Invitation viewed' },
                  { value: 'AGREEMENT_EXPIRING_SOON', label: 'Expiring soon' },
                  { value: 'REMINDER_SENT', label: 'Reminders sent' },
                ]}
                value={notifFilterEvent}
                onChange={(e) => setNotifFilterEvent(e.target.value)}
              />
            )}
          </div>
          <section className={s.panel}>
            {isNotificationsReal ? (
              loadingNotifs && realNotifications.length === 0 ? (
                <Skeleton />
              ) : realNotifications.length > 0 ? (
                <>
                  {realNotifications.map((n) => (
                    <div
                      key={n.id}
                      className={`${s.notification} ${!n.isRead ? s.notificationUnread : ''}`}
                    >
                      <div style={{ flex: 1 }}>
                        {n.linkPath ? (
                          <a
                            href={n.linkPath}
                            onClick={(e) => {
                              e.preventDefault();
                              navigate({ to: n.linkPath });
                            }}
                          >
                            <h3>{n.title}</h3>
                          </a>
                        ) : (
                          <h3>{n.title}</h3>
                        )}
                        <p>{n.body}</p>
                        <small className={s.muted}>
                          {n.eventType} · {new Date(n.createdAt).toLocaleString()}
                        </small>
                      </div>
                      <div className={s.flex}>
                        <Button
                          onClick={async () => {
                            try {
                              if (n.isRead) {
                                await notificationsService.markUnread(n.id, data.org);
                              } else {
                                await notificationsService.markRead(n.id, data.org);
                              }
                              setRealNotifications((prev) =>
                                prev.map((x) => (x.id === n.id ? { ...x, isRead: !x.isRead } : x))
                              );
                              window.dispatchEvent(new Event('agree2met:notifications-changed'));
                            } catch (err) {
                              toast(err?.message || 'Action failed');
                            }
                          }}
                        >
                          {n.isRead ? 'Mark unread' : 'Mark read'}
                        </Button>
                        <IconButton
                          icon={Trash2}
                          label="Delete notification"
                          onClick={async () => {
                            try {
                              await notificationsService.remove(n.id, data.org);
                              setRealNotifications((prev) => prev.filter((x) => x.id !== n.id));
                              window.dispatchEvent(new Event('agree2met:notifications-changed'));
                              toast('Notification removed');
                            } catch (err) {
                              toast(err?.message || 'Delete failed');
                            }
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {notifHasMore && notifNextCursor && (
                    <div className={s.centerActions} style={{ padding: '12px' }}>
                      <Button
                        disabled={loadingNotifs}
                        onClick={() => loadNotificationsData(notifNextCursor, true)}
                      >
                        {loadingNotifs ? 'Loading…' : 'Load more'}
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <EmptyState title="You’re all caught up" text="No notifications match this filter." />
              )
            ) : (
              <>
                {data.notifications
                  .filter((n) => tab === 'All' || !n.read)
                  .map((n) => (
                    <div
                      key={n.id}
                      className={`${s.notification} ${!n.read ? s.notificationUnread : ''}`}
                    >
                      <div style={{ flex: 1 }}>
                        {n.agreement ? (
                          <AgreementLink id={n.agreement}>
                            <h3>{n.title}</h3>
                          </AgreementLink>
                        ) : (
                          <h3>{n.title}</h3>
                        )}
                        <p>{n.text}</p>
                      </div>
                      <Button
                        onClick={() =>
                          update((d) => ({
                            ...d,
                            notifications: d.notifications.map((x) =>
                              x.id === n.id ? { ...x, read: !x.read } : x
                            ),
                          }))
                        }
                      >
                        {n.read ? 'Mark unread' : 'Mark read'}
                      </Button>
                    </div>
                  ))}
                {!data.notifications.some((n) => tab === 'All' || !n.read) && (
                  <EmptyState title="You’re all caught up" text="No unread notifications." />
                )}
              </>
            )}
          </section>
        </>
      )}

      {page === 'analytics' &&
        (() => {
          if (isAnalyticsReal && loadingAnalytics && !realAnalytics) {
            return <Skeleton />;
          }
          const filtered = rows.filter(
            (a) => range === 'This month' || a.created >= '2026-11-20'
          );
          const metric = stats(filtered);
          return (
            <>
              <div className={s.grid}>
                {[
                  ['Total agreements', isAnalyticsReal && realAnalytics ? realAnalytics.summary.totalCreated : metric.total, 'Total agreements created in this workspace within the selected range.'],
                  ['Completion rate', isAnalyticsReal && realAnalytics ? `${realAnalytics.summary.completionRate}%` : `${metric.rate}%`, 'Percentage of resolved agreements signed: completed / (completed + rejected + cancelled + expired).'],
                  ['Completed', isAnalyticsReal && realAnalytics ? realAnalytics.summary.totalCompleted : metric.completed, 'Total agreements fully signed and legally executed.'],
                  ['Avg turnaround', isAnalyticsReal && realAnalytics ? `${realAnalytics.turnaroundMetrics.avgTurnaroundHours}h` : '32.5h', 'Average time from agreement creation to completion in hours.'],
                  ['Total value', isAnalyticsReal && realAnalytics ? `$${Number(realAnalytics.summary.totalValue).toLocaleString()}` : `$${(metric.total * 15000).toLocaleString()}`, 'Total monetary contract value across payment milestones.'],
                ].map(([label, value, definition]) => (
                  <section className={s.metric} key={label}>
                    <div className={s.metricTop}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{label}</span>
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                aria-label={`Definition of ${label}`}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  minWidth: 24,
                                  minHeight: 24,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: 'var(--muted)',
                                }}
                              >
                                <Info size={13} />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top" style={{ maxWidth: '240px', fontSize: '11px', lineHeight: '1.4' }}>
                              <p>{definition}</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </div>
                    </div>
                    <div className={s.metricNumber}>{value}</div>
                  </section>
                ))}
              </div>
              <div className={s.chartGrid}>
                <section className={s.panel}>
                  <div className={s.panelHead}>
                    <h2>Agreement trends</h2>
                  </div>
                  <div className={s.panelBody}>
                    <ActivityChart rows={filtered} />
                  </div>
                </section>
                <section className={s.panel}>
                  <div className={s.panelHead}>
                    <h2>Status breakdown</h2>
                  </div>
                  <StatusDonut rows={filtered} />
                </section>
              </div>
              <section className={s.panel}>
                <div className={s.panelHead}>
                  <h2>Category performance</h2>
                </div>
                <div className={s.panelBody}>
                  <CategoryBars rows={filtered} />
                </div>
              </section>
            </>
          );
        })()}

      {page === 'team' && (
        <>
          <div className={s.notice}>
            {isOrgReal
              ? `Signed in as ${user?.name || user?.email || 'User'} (${currentUserRole}). Real organization access controls apply.`
              : 'Demo team permissions apply only to simulated workspace actions. Real account profiles remain private.'}
          </div>

          {!isOrgReal && (
            <div className={s.toolbar}>
              <Select
                label="Preview demo role"
                options={['Owner', 'Admin', 'Member', 'Viewer']}
                value={data.demoRole}
                onChange={(e) => update((d) => ({ ...d, demoRole: e.target.value }))}
              />
            </div>
          )}

          <section className={s.panel}>
            {isOrgReal ? (
              <>
                {realMembers.map((member) => {
                  const mName =
                    member.name ||
                    member.user?.profile?.displayName ||
                    `${member.user?.profile?.firstName || ''} ${member.user?.profile?.lastName || ''}`.trim() ||
                    member.email ||
                    member.user?.email ||
                    'Team Member';
                  const mEmail = member.email || member.user?.email || '';
                  const mRole = member.role;
                  const isOwner = mRole === 'OWNER';

                  return (
                    <div key={member.id} className={s.notification}>
                      <Avatar name={mName} />
                      <div style={{ flex: 1 }}>
                        <h3>{mName}</h3>
                        <p>{mEmail} · Active</p>
                      </div>
                      {admin && !isOwner ? (
                        <Select
                          aria-label={`Role for ${mName}`}
                          options={['ADMIN', 'MEMBER', 'VIEWER']}
                          value={mRole}
                          onChange={(e) => handleRoleChange(member.id, e.target.value)}
                        />
                      ) : (
                        <b>{mRole}</b>
                      )}
                      {admin && !isOwner && (
                        <IconButton
                          icon={Trash2}
                          label={`Remove ${mName}`}
                          onClick={() => handleRemoveMember(member.id, mName)}
                        />
                      )}
                    </div>
                  );
                })}

                {realInvitations.map((inv) => (
                  <div key={inv.id} className={s.notification}>
                    <Avatar name={inv.email} />
                    <div style={{ flex: 1 }}>
                      <h3>{inv.email}</h3>
                      <p>Invited as {inv.role} · Pending</p>
                    </div>
                    <b>{inv.role}</b>
                  </div>
                ))}
              </>
            ) : (
              data.team.map((member) => (
                <div key={member.id} className={s.notification}>
                  <Avatar name={member.name} />
                  <div style={{ flex: 1 }}>
                    <h3>{member.name}</h3>
                    <p>
                      {member.email} · {member.status}
                    </p>
                  </div>
                  {admin && member.role !== 'Owner' ? (
                    <Select
                      aria-label={`Role for ${member.name}`}
                      options={['Admin', 'Member', 'Viewer']}
                      value={member.role}
                      onChange={(e) => handleRoleChange(member.id, e.target.value)}
                    />
                  ) : (
                    <b>{member.role}</b>
                  )}
                  {admin && member.role !== 'Owner' && (
                    <IconButton
                      icon={Trash2}
                      label={`Remove ${member.name}`}
                      onClick={() => handleRemoveMember(member.id, member.name)}
                    />
                  )}
                </div>
              ))
            )}
          </section>
        </>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={
          page === 'templates'
            ? editing
              ? 'Edit category'
              : 'New category'
            : 'Invite team member'
        }
      >
        <form className={s.stack} onSubmit={save}>
          <Input
            label={page === 'templates' ? 'Category name' : 'Full name'}
            value={name}
            required={page === 'templates' || !isOrgReal}
            onChange={(e) => setName(e.target.value)}
          />
          {page === 'team' && (
            <>
              <Input
                label="Email address"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Select
                label="Role"
                options={isOrgReal ? ['ADMIN', 'MEMBER', 'VIEWER'] : ['Admin', 'Member', 'Viewer']}
                value={role}
                onChange={(e) => setRole(e.target.value)}
              />
              <p className={s.muted}>
                {isOrgReal
                  ? 'An email invitation link will be sent to this address.'
                  : 'This is a demo invitation; no email is sent.'}
              </p>
            </>
          )}
          <Button type="submit" variant="primary">
            {editing
              ? 'Save changes'
              : page === 'templates'
                ? 'Create category'
                : 'Invite member'}
          </Button>
        </form>
      </Modal>
      <AttachmentPreviewModal
        open={libPreviewOpen}
        onClose={() => {
          setLibPreviewOpen(false);
          setLibPreviewUrl('');
        }}
        attachment={libPreviewAtt}
        previewUrl={libPreviewUrl}
        onDownload={async () => {
          if (!libPreviewAtt) return;
          try {
            if (libPreviewAtt.mimeType === 'application/pdf' && docKind === 'PDF') {
              const dl = await documentsService.downloadDocument(libPreviewAtt.id, data.org);
              await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename);
            } else {
              await documentsService.triggerBrowserDownload(libPreviewUrl, libPreviewAtt.originalFilename);
            }
          } catch (err) {
            toast(err.message || 'Download failed');
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        onOpenChange={(isOpen) => {
          if (!isOpen && !confirmBusy) setPendingConfirm(null);
        }}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
        variant="destructive"
        loading={confirmBusy}
        onConfirm={async () => {
          if (!pendingConfirm) return;
          setConfirmBusy(true);
          try {
            await pendingConfirm.onConfirm();
          } finally {
            setConfirmBusy(false);
            setPendingConfirm(null);
          }
        }}
      />
    </main>
  );
}
