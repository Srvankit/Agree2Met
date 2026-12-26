import { useState, useEffect, useCallback } from 'react';
import { Link } from '@tanstack/react-router';
import { Save, Download, Trash2, Monitor, LogOut, ShieldAlert, Bell, Clock, Sparkles, HardDrive } from 'lucide-react';
import { useWorkspace } from '../context/Workspace';
import { Button, Input, Select, Modal, Badge, Skeleton } from '../components/demo/ui';
import { download } from '../services/mock';
import { preferencesService } from '../services/preferencesService';
import { remindersService } from '../services/remindersService';
import { aiService } from '../services/aiService';
import { attachmentsService } from '../services/attachmentsService';
import { userService } from '../services/userService';
import { isServiceReal } from '../services/serviceMode';
import s from './pages.module.css';

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function Settings() {
  const { data, update, theme, setTheme, toast, reset, user, logout } = useWorkspace();
  const [tab, setTab] = useState('Profile');
  const [name, setName] = useState(data.profile.name);
  const [email, setEmail] = useState(data.profile.email);
  const [organization, setOrganization] = useState(data.organization[data.org]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmation, setConfirmation] = useState('');

  const isRealSession = Boolean(user && user.id !== 'usr-demo-01');
  const isPrefReal = isRealSession && preferencesService.isReal();
  const isRemReal = isRealSession && remindersService.isReal();
  const isAiReal = isRealSession && isServiceReal('ai');
  const isStorageReal = isRealSession && attachmentsService.isReal();
  const isOrgAdmin = ['OWNER', 'ADMIN'].includes((user?.role || data.demoRole || '').toUpperCase());

  const [prefLoading, setPrefLoading] = useState(false);
  const [prefSaving, setPrefSaving] = useState(false);
  const [notifSettings, setNotifSettings] = useState({
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    digestMode: 'IMMEDIATE',
    digestHour: 8,
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
  });
  const [notifEvents, setNotifEvents] = useState([]);
  const [securityNotice, setSecurityNotice] = useState(
    'Security-critical emails (account verification, password resets, and access-code lockouts) are always enabled and bypass quiet hours and digest batching.'
  );

  const [orgDefLoading, setOrgDefLoading] = useState(false);
  const [orgDefSaving, setOrgDefSaving] = useState(false);
  const [orgDefaults, setOrgDefaults] = useState({
    enabled: true,
    signingDaysText: '2, 5',
    expirationDaysText: '7, 3, 1',
    maxDailyPerSigner: 2,
    defaultSendHour: 9,
  });

  const [orgAiLoading, setOrgAiLoading] = useState(false);
  const [orgAiSaving, setOrgAiSaving] = useState(false);
  const [orgAiSettings, setOrgAiSettings] = useState({
    aiEnabled: false,
    privacyNotice:
      'When enabled, submitted agreement text is redacted to remove emails, phone numbers, and government IDs before sending to the AI provider.',
    limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
  });
  const [confirmAiNoticeAck, setConfirmAiNoticeAck] = useState(false);

  const [storageLoading, setStorageLoading] = useState(false);
  const [storageSaving, setStorageSaving] = useState(false);
  const [storageSettings, setStorageSettings] = useState({
    storageQuotaMb: 1024,
    maxUploadMb: 10,
    purgeRetentionDays: 30,
  });

  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const timezoneOptions = Array.from(new Set([browserTz, ...COMMON_TIMEZONES])).map((tz) => ({
    value: tz,
    label: tz,
  }));

  const loadPreferences = useCallback(async () => {
    if (!isPrefReal) return;
    setPrefLoading(true);
    try {
      const res = await preferencesService.getPreferences(data.org);
      if (res.settings) setNotifSettings(res.settings);
      setNotifEvents(res.events || []);
      if (res.securityEmailPolicy?.notice) {
        setSecurityNotice(res.securityEmailPolicy.notice);
      }
    } catch (e) {
      console.warn('Failed to load notification preferences:', e);
    } finally {
      setPrefLoading(false);
    }
  }, [isPrefReal, data.org]);

  const loadOrgDefaults = useCallback(async () => {
    if (!isRemReal || !data.org) return;
    setOrgDefLoading(true);
    try {
      const res = await remindersService.getOrgDefaults(data.org);
      setOrgDefaults({
        enabled: res.enabled,
        signingDaysText: (res.signingReminderDays || [2, 5]).join(', '),
        expirationDaysText: (res.expirationReminderDays || [7, 3, 1]).join(', '),
        maxDailyPerSigner: res.maxDailyPerSigner ?? 2,
        defaultSendHour: res.defaultSendHour ?? 9,
      });
    } catch (e) {
      console.warn('Failed to load organization reminder defaults:', e);
    } finally {
      setOrgDefLoading(false);
    }
  }, [isRemReal, data.org]);

  const loadOrgAiSettings = useCallback(async () => {
    if (!isAiReal || !data.org) return;
    setOrgAiLoading(true);
    try {
      const res = await aiService.getOrgAiSettings(data.org, true);
      setOrgAiSettings({
        aiEnabled: Boolean(res.aiEnabled),
        privacyNotice: res.privacyNotice || '',
        limits: res.limits || { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
      });
      setConfirmAiNoticeAck(Boolean(res.aiEnabled));
    } catch (e) {
      console.warn('Failed to load organization AI settings:', e);
    } finally {
      setOrgAiLoading(false);
    }
  }, [isAiReal, data.org]);

  const loadOrgStorageSettings = useCallback(async () => {
    if (!isStorageReal || !data.org) return;
    setStorageLoading(true);
    try {
      const res = await attachmentsService.getOrgStorageSettings(data.org);
      setStorageSettings({
        storageQuotaMb: Math.max(10, Math.round((res.storageQuotaBytes || 1073741824) / (1024 * 1024))),
        maxUploadMb: Math.max(1, Math.round((res.maxUploadBytes || 10485760) / (1024 * 1024))),
        purgeRetentionDays: res.purgeRetentionDays ?? 30,
      });
    } catch (e) {
      console.warn('Failed to load organization storage settings:', e);
    } finally {
      setStorageLoading(false);
    }
  }, [isStorageReal, data.org]);

  // Clear & refetch org-scoped preferences, reminder defaults, AI, and storage settings when organization changes
  useEffect(() => {
    setNotifEvents([]);
    if (isPrefReal && tab === 'Notifications') {
      loadPreferences();
    }
    if (isRemReal && tab === 'Organization') {
      loadOrgDefaults();
    }
    if (isAiReal && tab === 'Organization') {
      loadOrgAiSettings();
    }
    if (isStorageReal && tab === 'Organization') {
      loadOrgStorageSettings();
    }
  }, [
    tab,
    data.org,
    isPrefReal,
    isRemReal,
    isAiReal,
    isStorageReal,
    loadPreferences,
    loadOrgDefaults,
    loadOrgAiSettings,
    loadOrgStorageSettings,
  ]);

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    if (!isPrefReal) return;
    setPrefSaving(true);
    try {
      const updated = await preferencesService.updatePreferences(
        {
          settings: {
            timezone: notifSettings.timezone,
            digestMode: notifSettings.digestMode,
            digestHour: Number(notifSettings.digestHour),
            quietHoursEnabled: Boolean(notifSettings.quietHoursEnabled),
            quietHoursStart: notifSettings.quietHoursStart,
            quietHoursEnd: notifSettings.quietHoursEnd,
          },
          events: notifEvents.map((ev) => ({
            eventType: ev.eventType,
            inAppEnabled: Boolean(ev.inAppEnabled),
            emailEnabled: Boolean(ev.emailEnabled),
          })),
        },
        data.org
      );
      if (updated.settings) setNotifSettings(updated.settings);
      setNotifEvents(updated.events || []);
      toast('Notification preferences saved');
    } catch (err) {
      toast(err?.message || 'Failed to save notification preferences');
    } finally {
      setPrefSaving(false);
    }
  };

  const handleSaveOrgDefaults = async (e) => {
    e.preventDefault();
    if (!isRemReal) return;
    const parseDays = (txt) =>
      txt
        .split(',')
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 90);

    const signingReminderDays = parseDays(orgDefaults.signingDaysText);
    const expirationReminderDays = parseDays(orgDefaults.expirationDaysText);
    if (signingReminderDays.length === 0 || expirationReminderDays.length === 0) {
      toast('Enter at least one valid day offset (1-90) for signing and expiration reminders.');
      return;
    }

    setOrgDefSaving(true);
    try {
      const saved = await remindersService.updateOrgDefaults(data.org, {
        enabled: orgDefaults.enabled,
        signingReminderDays,
        expirationReminderDays,
        maxDailyPerSigner: Number(orgDefaults.maxDailyPerSigner),
        defaultSendHour: Number(orgDefaults.defaultSendHour),
      });
      setOrgDefaults({
        enabled: saved.enabled,
        signingDaysText: saved.signingReminderDays.join(', '),
        expirationDaysText: saved.expirationReminderDays.join(', '),
        maxDailyPerSigner: saved.maxDailyPerSigner,
        defaultSendHour: saved.defaultSendHour,
      });
      toast('Organization reminder defaults saved');
    } catch (err) {
      toast(err?.message || 'Failed to save organization reminder defaults');
    } finally {
      setOrgDefSaving(false);
    }
  };

  const handleSaveOrgAiSettings = async (e) => {
    e.preventDefault();
    if (!isAiReal) return;
    if (orgAiSettings.aiEnabled && !confirmAiNoticeAck) {
      toast('Please confirm the AI data privacy notice before enabling AI for your organization.');
      return;
    }
    setOrgAiSaving(true);
    try {
      const saved = await aiService.updateOrgAiSettings(data.org, {
        aiEnabled: Boolean(orgAiSettings.aiEnabled),
        dataNoticeVersion: 'v1',
      });
      setOrgAiSettings((prev) => ({
        ...prev,
        aiEnabled: Boolean(saved.aiEnabled),
      }));
      toast(saved.aiEnabled ? 'AI assistant enabled for organization' : 'AI assistant disabled for organization');
    } catch (err) {
      toast(err?.message || 'Failed to save organization AI settings');
    } finally {
      setOrgAiSaving(false);
    }
  };

  const tabs = ['Profile', 'Security', 'Notifications', 'Appearance', 'Organization', 'Data & account'];

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1200px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="space-y-1">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[var(--primary)]">
          Configuration
        </p>
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground leading-tight">
          Settings
        </h1>
        <p className="text-[13px] text-muted-foreground">
          Configure notifications, appearance, reminders, AI controls, and storage policies.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[210px_1fr]">
        <aside className="flex flex-row gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
          {tabs.map((item) => (
            <Button key={item} variant={tab === item ? 'primary' : 'ghost'} onClick={() => setTab(item)}>
              {item}
            </Button>
          ))}
        </aside>

        <section className="min-w-0 space-y-5 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6">
          <h2 className="border-b border-border pb-3 text-[16px] font-semibold tracking-[-0.015em] text-foreground">
            {tab}
          </h2>

          {tab === 'Profile' && (
            <div className={s.stack}>
              {isRealSession ? (
                <div className="space-y-3 rounded-lg border border-border bg-subtle/40 p-4">
                  <p className="text-[13px] text-foreground">
                    Your personal profile, avatar, password, and active sessions are managed on your dedicated account page.
                  </p>
                  <Link to="/account" className={s.textLink}>
                    Manage your private profile →
                  </Link>
                </div>
              ) : (
                <>
                  <div className={s.notice}>
                    This is your demo profile. <Link to="/auth">Sign in</Link> to save a private profile to Agree2Met.
                  </div>
                  <form
                    className={s.stack}
                    onSubmit={(e) => {
                      e.preventDefault();
                      update((d) => ({ ...d, profile: { name, email } }));
                      toast('Demo profile saved');
                    }}
                  >
                    <Input
                      label="Demo display name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                    <Input
                      label="Demo email address"
                      type="email"
                      value={email}
                      required
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <Button type="submit" variant="primary" icon={Save}>
                      Save demo profile
                    </Button>
                  </form>
                </>
              )}
            </div>
          )}

          {tab === 'Security' && (
            <div className={s.stack}>
              <div className={s.notification}>
                <Monitor />
                <div>
                  <h3>Current browser</h3>
                  <p>{user ? 'Signed-in session' : isServiceReal('auth') ? 'Not signed in' : 'Demo mode · not authenticated'}</p>
                </div>
                {user && (
                  <Button icon={LogOut} onClick={logout}>
                    Sign out
                  </Button>
                )}
              </div>
              {user ? (
                <Link to="/account" className={s.textLink}>
                  Change your password →
                </Link>
              ) : (
                <Link to="/auth" className={s.textLink}>
                  Sign in to manage account security →
                </Link>
              )}
            </div>
          )}

          {tab === 'Notifications' && (
            <div className={s.stack}>
              {isPrefReal ? (
                prefLoading && notifEvents.length === 0 ? (
                  <Skeleton />
                ) : (
                  <form className={s.stack} onSubmit={handleSavePreferences}>
                    <fieldset
                      className={s.stack}
                      disabled={prefSaving}
                      style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
                    >
                    <div className={s.notice}>
                      <ShieldAlert size={16} />
                      <span>{securityNotice}</span>
                    </div>

                    <div className={s.split}>
                      <Select
                        label="Timezone (IANA)"
                        options={timezoneOptions}
                        value={notifSettings.timezone}
                        onChange={(e) =>
                          setNotifSettings((prev) => ({ ...prev, timezone: e.target.value }))
                        }
                      />
                      <Select
                        label="Email delivery mode"
                        options={[
                          { value: 'IMMEDIATE', label: 'Immediate emails' },
                          { value: 'DAILY_DIGEST', label: 'Daily digest summary' },
                        ]}
                        value={notifSettings.digestMode}
                        onChange={(e) =>
                          setNotifSettings((prev) => ({ ...prev, digestMode: e.target.value }))
                        }
                      />
                    </div>

                    {notifSettings.digestMode === 'DAILY_DIGEST' && (
                      <Input
                        label="Daily digest delivery hour (0-23, local time)"
                        type="number"
                        min={0}
                        max={23}
                        value={notifSettings.digestHour}
                        onChange={(e) =>
                          setNotifSettings((prev) => ({
                            ...prev,
                            digestHour: Number(e.target.value),
                          }))
                        }
                      />
                    )}

                    <div className={s.stack}>
                      <label className={s.checkRow}>
                        <input
                          type="checkbox"
                          checked={Boolean(notifSettings.quietHoursEnabled)}
                          onChange={(e) =>
                            setNotifSettings((prev) => ({
                              ...prev,
                              quietHoursEnabled: e.target.checked,
                            }))
                          }
                        />
                        Enable quiet hours (defer non-security emails during sleep hours)
                      </label>
                      {notifSettings.quietHoursEnabled && (
                        <div className={s.split}>
                          <Input
                            label="Quiet hours start (HH:mm)"
                            value={notifSettings.quietHoursStart}
                            onChange={(e) =>
                              setNotifSettings((prev) => ({
                                ...prev,
                                quietHoursStart: e.target.value,
                              }))
                            }
                          />
                          <Input
                            label="Quiet hours end (HH:mm)"
                            value={notifSettings.quietHoursEnd}
                            onChange={(e) =>
                              setNotifSettings((prev) => ({
                                ...prev,
                                quietHoursEnd: e.target.value,
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>

                    <h3>Per-Event Delivery Preferences</h3>
                    <div className={s.stack}>
                      {notifEvents.map((ev) => (
                        <div key={ev.eventType} className={s.notification}>
                          <div style={{ flex: 1 }}>
                            <strong>{ev.label}</strong>
                            <p className={s.muted}>{ev.description}</p>
                          </div>
                          <div className={s.flex}>
                            <label className={s.checkRow}>
                              <input
                                type="checkbox"
                                aria-label={`${ev.label} in-app`}
                                checked={Boolean(ev.inAppEnabled)}
                                onChange={(e) =>
                                  setNotifEvents((prev) =>
                                    prev.map((row) =>
                                      row.eventType === ev.eventType
                                        ? { ...row, inAppEnabled: e.target.checked }
                                        : row
                                    )
                                  )
                                }
                              />
                              In-app
                            </label>
                            <label className={s.checkRow}>
                              <input
                                type="checkbox"
                                aria-label={`${ev.label} email`}
                                checked={Boolean(ev.emailEnabled)}
                                disabled={ev.isSecurityCritical}
                                onChange={(e) =>
                                  setNotifEvents((prev) =>
                                    prev.map((row) =>
                                      row.eventType === ev.eventType
                                        ? { ...row, emailEnabled: e.target.checked }
                                        : row
                                    )
                                  )
                                }
                              />
                              Email
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>

                    <Button type="submit" variant="primary" icon={Save} disabled={prefSaving}>
                      {prefSaving ? 'Saving…' : 'Save preferences'}
                    </Button>
                    </fieldset>
                  </form>
                )
              ) : (
                <>
                  {[
                    'Agreement completed',
                    'Signature requested',
                    'Upcoming deadlines',
                    'Team invitations',
                    'Product updates',
                  ].map((item) => (
                    <label key={item} className={s.checkRow}>
                      <input
                        type="checkbox"
                        checked={data.preferences[item] ?? true}
                        onChange={(e) =>
                          update((d) => ({
                            ...d,
                            preferences: { ...d.preferences, [item]: e.target.checked },
                          }))
                        }
                      />
                      {item}
                    </label>
                  ))}
                  <p className={s.muted}>Preferences are saved in this browser. Demo emails are not sent.</p>
                </>
              )}
            </div>
          )}

          {tab === 'Appearance' && (
            <Select
              label="Theme"
              options={[
                { value: 'system', label: 'Follow system' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
            />
          )}

          {tab === 'Organization' && (
            <div className={s.stack}>
              {isRealSession ? (
                <div className="space-y-3 rounded-lg border border-border bg-subtle/40 p-4">
                  <Input
                    label="Organization name"
                    value={organization || data.organization?.[data.org] || 'Current Organization'}
                    readOnly
                  />
                  <Input label="Workspace plan" value="Workspace" readOnly />
                  <p className="text-xs text-muted-foreground">
                    Organization renaming is read-only until a backend update endpoint is added. No local-only changes are saved.
                  </p>
                </div>
              ) : (
                <form
                  className={s.stack}
                  onSubmit={(e) => {
                    e.preventDefault();
                    update((d) => ({
                      ...d,
                      organization: { ...d.organization, [d.org]: organization },
                    }));
                    toast('Organization saved (demo)');
                  }}
                >
                  <Input
                    label="Organization name"
                    required
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                  />
                  <Input label="Workspace plan" value="Pro · Demo" readOnly />
                  <Button type="submit" variant="primary" icon={Save}>
                    Save organization
                  </Button>
                </form>
              )}

              {isRemReal && (
                <section className={s.stack} style={{ marginTop: 16 }}>
                  <div className={s.between}>
                    <h3>
                      <Clock size={16} /> Automated Reminder Defaults
                    </h3>
                    <Badge status={orgDefaults.enabled ? 'Completed' : 'Draft'} />
                  </div>
                  {orgDefLoading ? (
                    <Skeleton />
                  ) : (
                    <form className={s.stack} onSubmit={handleSaveOrgDefaults}>
                      <label className={s.checkRow}>
                        <input
                          type="checkbox"
                          disabled={!isOrgAdmin}
                          checked={orgDefaults.enabled}
                          onChange={(e) =>
                            setOrgDefaults((prev) => ({ ...prev, enabled: e.target.checked }))
                          }
                        />
                        Automatically schedule signing & expiration reminders on send
                      </label>
                      <div className={s.split}>
                        <Input
                          label="Signing nudge days after send (comma-separated)"
                          disabled={!isOrgAdmin}
                          value={orgDefaults.signingDaysText}
                          onChange={(e) =>
                            setOrgDefaults((prev) => ({
                              ...prev,
                              signingDaysText: e.target.value,
                            }))
                          }
                        />
                        <Input
                          label="Expiration notice days before deadline (comma-separated)"
                          disabled={!isOrgAdmin}
                          value={orgDefaults.expirationDaysText}
                          onChange={(e) =>
                            setOrgDefaults((prev) => ({
                              ...prev,
                              expirationDaysText: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className={s.split}>
                        <Input
                          label="Max daily reminders per signer"
                          type="number"
                          min={1}
                          max={10}
                          disabled={!isOrgAdmin}
                          value={orgDefaults.maxDailyPerSigner}
                          onChange={(e) =>
                            setOrgDefaults((prev) => ({
                              ...prev,
                              maxDailyPerSigner: Number(e.target.value),
                            }))
                          }
                        />
                        <Input
                          label="Preferred send hour (0-23, org timezone)"
                          type="number"
                          min={0}
                          max={23}
                          disabled={!isOrgAdmin}
                          value={orgDefaults.defaultSendHour}
                          onChange={(e) =>
                            setOrgDefaults((prev) => ({
                              ...prev,
                              defaultSendHour: Number(e.target.value),
                            }))
                          }
                        />
                      </div>
                      {isOrgAdmin ? (
                        <Button type="submit" variant="primary" icon={Bell} disabled={orgDefSaving} style={{ width: 'fit-content' }}>
                          {orgDefSaving ? 'Saving…' : 'Save reminder defaults'}
                        </Button>
                      ) : (
                        <p className={s.muted}>Only organization owners or admins can modify reminder defaults.</p>
                      )}
                    </form>
                  )}
                </section>
              )}

              {isAiReal && (
                <section className={s.stack} style={{ marginTop: 16 }}>
                  <div className={s.between}>
                    <h3>
                      <Sparkles size={16} /> Agree2Met AI Assistant Settings
                    </h3>
                    <Badge status={orgAiSettings.aiEnabled ? 'Completed' : 'Draft'} />
                  </div>
                  {orgAiLoading ? (
                    <Skeleton />
                  ) : (
                    <form className={s.stack} onSubmit={handleSaveOrgAiSettings}>
                      <div className={s.notice} role="note">
                        <ShieldAlert size={16} />
                        <div>
                          <strong>Data Privacy & Provider Disclosure</strong>
                          <p className={s.muted} style={{ marginTop: 4 }}>
                            {orgAiSettings.privacyNotice}
                          </p>
                          <p className={s.muted} style={{ marginTop: 4 }}>
                            Limits: {orgAiSettings.limits.userPerHour} requests/hour per user ·{' '}
                            {orgAiSettings.limits.orgPerDay} requests/day per organization ·{' '}
                            {orgAiSettings.limits.maxInputChars.toLocaleString()} max characters.
                          </p>
                        </div>
                      </div>
                      <label className={s.checkRow}>
                        <input
                          type="checkbox"
                          disabled={!isOrgAdmin}
                          checked={orgAiSettings.aiEnabled}
                          onChange={(e) =>
                            setOrgAiSettings((prev) => ({ ...prev, aiEnabled: e.target.checked }))
                          }
                        />
                        Enable Agree2Met AI Assistant for this organization
                      </label>
                      {orgAiSettings.aiEnabled && isOrgAdmin && (
                        <label className={s.checkRow}>
                          <input
                            type="checkbox"
                            checked={confirmAiNoticeAck}
                            onChange={(e) => setConfirmAiNoticeAck(e.target.checked)}
                          />
                          I acknowledge that submitted agreement text (with emails, phones, and IDs redacted) will be sent to the configured AI provider and outputs do not constitute legal advice.
                        </label>
                      )}
                      {isOrgAdmin ? (
                        <Button type="submit" variant="primary" icon={Sparkles} disabled={orgAiSaving} style={{ width: 'fit-content' }}>
                          {orgAiSaving ? 'Saving…' : 'Save AI settings'}
                        </Button>
                      ) : (
                        <p className={s.muted}>Only organization owners or admins can modify organization AI settings.</p>
                      )}
                    </form>
                  )}
                </section>
              )}

              {isStorageReal && (
                <section className={s.stack} style={{ marginTop: 16 }}>
                  <div className={s.between}>
                    <h3>
                      <HardDrive size={16} /> Document Storage &amp; Retention
                    </h3>
                    <Badge status="Completed" />
                  </div>
                  {storageLoading ? (
                    <Skeleton />
                  ) : (
                    <form
                      className={s.stack}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!isStorageReal || !isOrgAdmin) return;
                        setStorageSaving(true);
                        try {
                          const updated = await attachmentsService.updateOrgStorageSettings(data.org, {
                            storageQuotaBytes: Number(storageSettings.storageQuotaMb) * 1024 * 1024,
                            maxUploadBytes: Number(storageSettings.maxUploadMb) * 1024 * 1024,
                            purgeRetentionDays: Number(storageSettings.purgeRetentionDays),
                          });
                          setStorageSettings({
                            storageQuotaMb: Math.round(updated.storageQuotaBytes / (1024 * 1024)),
                            maxUploadMb: Math.round(updated.maxUploadBytes / (1024 * 1024)),
                            purgeRetentionDays: updated.purgeRetentionDays,
                          });
                          toast('Storage settings saved');
                        } catch (err) {
                          toast(err?.message || 'Failed to save storage settings');
                        } finally {
                          setStorageSaving(false);
                        }
                      }}
                    >
                      <div className={s.split}>
                        <Input
                          label="Organization storage quota (MB)"
                          type="number"
                          min={10}
                          max={102400}
                          disabled={!isOrgAdmin}
                          value={storageSettings.storageQuotaMb}
                          onChange={(e) =>
                            setStorageSettings((prev) => ({ ...prev, storageQuotaMb: Number(e.target.value) }))
                          }
                        />
                        <Input
                          label="Max single upload (MB)"
                          type="number"
                          min={1}
                          max={50}
                          disabled={!isOrgAdmin}
                          value={storageSettings.maxUploadMb}
                          onChange={(e) =>
                            setStorageSettings((prev) => ({ ...prev, maxUploadMb: Number(e.target.value) }))
                          }
                        />
                      </div>
                      <Input
                        label="Soft-deleted attachment retention (days)"
                        type="number"
                        min={1}
                        max={365}
                        disabled={!isOrgAdmin}
                        value={storageSettings.purgeRetentionDays}
                        onChange={(e) =>
                          setStorageSettings((prev) => ({ ...prev, purgeRetentionDays: Number(e.target.value) }))
                        }
                      />
                      {isOrgAdmin ? (
                        <Button type="submit" variant="primary" icon={Save} disabled={storageSaving} style={{ width: 'fit-content' }}>
                          {storageSaving ? 'Saving…' : 'Save storage settings'}
                        </Button>
                      ) : (
                        <p className={s.muted}>
                          Only organization owners or admins can modify storage and retention settings.
                        </p>
                      )}
                    </form>
                  )}
                </section>
              )}
            </div>
          )}

          {tab === 'Data & account' && (
            <div className={s.stack}>
              {user && isServiceReal('users') ? (
                <>
                  <h3>Account data &amp; privacy</h3>
                  <p className={s.muted}>
                    Download a JSON archive of your Agree2Met profile, organizations, and agreement metadata.
                  </p>
                  <Button
                    icon={Download}
                    onClick={async () => {
                      try {
                        const exported = await userService.exportUserData();
                        download(
                          `agree2met-account-export-${new Date().toISOString().split('T')[0]}.json`,
                          JSON.stringify(exported, null, 2),
                          'application/json'
                        );
                        toast('Account data exported');
                      } catch (err) {
                        toast(err?.message || 'Failed to export account data');
                      }
                    }}
                  >
                    Export account data
                  </Button>
                  <Link to="/account" className={s.textLink}>
                    Manage profile, sessions, or delete your account →
                  </Link>
                </>
              ) : (
                <>
                  <h3>Demo data</h3>
                  <p className={s.muted}>Export or reset the agreements stored in this browser.</p>
                  <Button
                    icon={Download}
                    onClick={() =>
                      download('agree2met-demo-export.json', JSON.stringify(data, null, 2), 'application/json')
                    }
                  >
                    Export all demo data
                  </Button>
                  <Button variant="danger" icon={Trash2} onClick={() => setConfirmDelete(true)}>
                    Reset demo data
                  </Button>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Reset demo data">
        <p>
          Your browser’s demo changes will be removed and the original sample agreements restored. Your real account is
          unaffected.
        </p>
        <Input
          label='Type "RESET" to confirm'
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
        />
        <Button
          variant="danger"
          disabled={confirmation !== 'RESET'}
          onClick={() => {
            reset();
            setConfirmation('');
            setConfirmDelete(false);
          }}
        >
          Reset demo data
        </Button>
      </Modal>
    </main>
  );
}
