import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  FileText,
  ShieldCheck,
  Sparkles,
  Users,
  ArrowRight,
  PenLine,
  Bell,
  BarChart3,
  FolderLock,
  Lock,
  Link2,
  KeyRound,
  Sun,
  Moon,
} from 'lucide-react';
import { Badge, IconButton, uiStyles } from '../components/demo/ui';
import { Logo } from '../components/demo/Logo';
import { ActivityChart, StatusDonut } from '../components/demo/Charts';
import { useWorkspace } from '../context/Workspace';
import { authService } from '../services/authService';
import { aiDisclaimer } from '../domain/lifecycle';
import s from './pages.module.css';

// Static showcase rows for the public product preview so landing renders cleanly with zero localStorage reads
const SHOWCASE_PREVIEW_ROWS = [
  { id: 'prev-1', status: 'Completed', created: '2026-11-03' },
  { id: 'prev-2', status: 'Completed', created: '2026-11-08' },
  { id: 'prev-3', status: 'Awaiting Signatures', created: '2026-11-12' },
  { id: 'prev-4', status: 'Partially Signed', created: '2026-11-16' },
  { id: 'prev-5', status: 'Completed', created: '2026-11-20' },
  { id: 'prev-6', status: 'Draft', created: '2026-11-24' },
];

const FEATURE_MODULES = [
  {
    icon: FileText,
    title: 'Agreements',
    text: 'Draft contracts step by step with structured clauses, payment milestones, live document preview, and full lifecycle states.',
  },
  {
    icon: Users,
    title: 'Parties & collaboration',
    text: 'Assign signers and reviewers across parallel or sequential tiers, manage invitations, and track organization roles.',
  },
  {
    icon: PenLine,
    title: 'Signing',
    text: 'Collect typed or drawn signatures through a consent-first signing portal with optional access codes, resend, decline, and expiry controls.',
  },
  {
    icon: Bell,
    title: 'Reminders & notifications',
    text: 'Automate scheduled cadence reminders, configure quiet hours and custom deadlines, and stay updated via the notification bell and email.',
  },
  {
    icon: BarChart3,
    title: 'Analytics',
    text: 'Monitor completion rates, turnaround trends, category distributions, and status breakdowns with clean CSV exports.',
  },
  {
    icon: FolderLock,
    title: 'Document management',
    text: 'Generate agreement and executed PDFs, store private attachments cleanly, inspect version diffs, and verify SHA-256 audit chains.',
  },
  {
    icon: Sparkles,
    title: 'AI assistant (Optional)',
    text: 'Optional assistant for clause drafting, explanation, summarization, and risk checks. Disabled unless configured and explicitly enabled by an organization admin.',
  },
];

const SECURITY_CONTROLS = [
  {
    icon: Lock,
    title: 'Encryption in transit',
    text: 'Traffic travels over HTTPS/TLS with Strict-Transport-Security headers and origin-restricted CORS.',
  },
  {
    icon: FolderLock,
    title: 'Private storage',
    text: 'Agreement PDFs and uploaded files reside in private object storage buckets, accessed through short-lived signed URLs.',
  },
  {
    icon: Link2,
    title: 'Tamper-evident audit trail',
    text: 'Every agreement lifecycle, consent, and signing action is chained with SHA-256 hashes for verifiable integrity.',
  },
  {
    icon: KeyRound,
    title: 'Role-based access',
    text: 'Organization-scoped Owner, Admin, Member, and Viewer permissions backed by HttpOnly session cookies and CSRF checks.',
  },
];

export function Landing() {
  const { user, theme, setTheme } = useWorkspace();
  const [registrationMode, setRegistrationMode] = useState('open');

  useEffect(() => {
    let active = true;
    authService
      .getRegistrationMode()
      .then((mode) => {
        if (active) setRegistrationMode(mode);
      })
      .catch(() => {
        if (active) setRegistrationMode('open');
      });
    return () => {
      active = false;
    };
  }, []);

  const resolvedDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme:dark)').matches);

  const toggleTheme = () => {
    setTheme(resolvedDark ? 'light' : 'dark');
  };

  const signupLabel =
    registrationMode === 'invite-only' ? 'Have an invitation? Sign up' : 'Create account';

  return (
    <div className={s.landing}>
      <header className={s.landingHeader}>
        <nav className={s.landingNav} aria-label="Primary navigation">
          <Link to="/" className={s.authLogo} style={{ margin: 0 }}>
            <Logo />
            Agree2Met
          </Link>

          <div className={s.landingNavLinks}>
            <a href="#features" className={s.textLink}>
              Features
            </a>
            <a href="#how-it-works" className={s.textLink}>
              How it works
            </a>
            <a href="#security" className={s.textLink}>
              Security
            </a>
            <a href="#faq" className={s.textLink}>
              FAQ
            </a>
          </div>

          <div className={s.flex} style={{ flexWrap: 'wrap' }}>
            <IconButton
              icon={resolvedDark ? Sun : Moon}
              label={resolvedDark ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={toggleTheme}
            />
            {user ? (
              <Link to="/app" className={`${uiStyles.button} ${uiStyles.primary}`}>
                Go to dashboard
                <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <Link to="/login" className={uiStyles.button}>
                  Log in
                </Link>
                {registrationMode !== 'closed' && (
                  <Link to="/register" className={`${uiStyles.button} ${uiStyles.primary}`}>
                    {registrationMode === 'invite-only' ? 'Have an invitation? Sign up' : 'Get started'}
                    <ArrowRight size={16} />
                  </Link>
                )}
              </>
            )}
          </div>
        </nav>
      </header>

      <main>
        <section className={s.landingHero} aria-labelledby="landing-hero-title">
          <div className={s.eyebrow}>Agree2Met · Beta · Digital agreement workflows</div>
          <h1 id="landing-hero-title">Clear agreements, from first draft to signature.</h1>
          <p>
            Draft structured agreements, coordinate multi-party review and consent-first signing,
            and preserve verifiable SHA-256 records in one workspace.
          </p>
          <div className={s.flex} style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            {user ? (
              <Link to="/app" className={`${uiStyles.button} ${uiStyles.primary}`}>
                Go to dashboard
                <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                {registrationMode !== 'closed' && (
                  <Link to="/register" className={`${uiStyles.button} ${uiStyles.primary}`}>
                    {signupLabel}
                    <ArrowRight size={16} />
                  </Link>
                )}
                <Link to="/login" className={registrationMode === 'closed' ? `${uiStyles.button} ${uiStyles.primary}` : uiStyles.button}>
                  Log in
                </Link>
              </>
            )}
          </div>
          {!user && registrationMode === 'invite-only' && (
            <p className={s.muted} style={{ fontSize: 13, marginTop: 12 }} data-testid="landing-invite-only-note">
              Registration is by invitation during the beta.
            </p>
          )}
        </section>

        <section className={s.landingPreviewSection} aria-label="Workspace product preview">
          <div className={s.landingPreviewBar}>
            <strong>Workspace overview preview</strong>
            <div className={s.flex} style={{ flexWrap: 'wrap' }}>
              <Badge tone="success">Completed</Badge>
              <Badge tone="primary">Awaiting Signatures</Badge>
              <Badge tone="neutral">SHA-256 Verified</Badge>
            </div>
          </div>
          <div className={s.chartGrid} style={{ marginBottom: 0 }}>
            <div className={s.panel}>
              <div className={s.panelHead}>
                <h2>Agreement activity trend</h2>
              </div>
              <div className={s.panelBody}>
                <ActivityChart rows={SHOWCASE_PREVIEW_ROWS} />
              </div>
            </div>
            <div className={s.panel}>
              <div className={s.panelHead}>
                <h2>Lifecycle distribution</h2>
              </div>
              <StatusDonut rows={SHOWCASE_PREVIEW_ROWS} />
            </div>
          </div>
        </section>

        <section id="features" className={s.landingSection} aria-labelledby="features-heading">
          <h2 id="features-heading">Everything required to manage agreements end to end.</h2>
          <div className={s.landingFeatures}>
            {FEATURE_MODULES.map(({ icon: Icon, title, text }) => (
              <article key={title} className={s.landingCard}>
                <Icon size={24} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how-it-works" className={s.landingSection} aria-labelledby="how-heading">
          <h2 id="how-heading">How it works</h2>
          <div className={s.landingGrid4}>
            {[
              ['Create', 'Assemble parties, clauses, categories, and payment milestones in a guided builder.'],
              ['Invite', 'Send sequential or parallel signing and review links with optional access codes.'],
              ['Sign', 'Signers acknowledge electronic consent before submitting a typed or drawn signature.'],
              ['Track', 'Monitor deadlines, reminders, executed PDFs, and cryptographic audit verification.'],
            ].map(([step, text], i) => (
              <article key={step} className={s.landingCard}>
                <div className={s.eyebrow}>0{i + 1}</div>
                <h3>{step}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="security" className={s.landingSection} aria-labelledby="security-heading">
          <h2 id="security-heading">Practical safeguards built into the workflow.</h2>
          <div className={s.landingGrid4}>
            {SECURITY_CONTROLS.map(({ icon: Icon, title, text }) => (
              <article key={title} className={s.landingCard}>
                <Icon size={24} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
          <div className={s.notice} style={{ marginTop: 28 }}>
            <ShieldCheck size={16} aria-hidden="true" style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: 8 }} />
            Agree2Met provides basic electronic signature workflows and a beta workspace. Legal validity
            depends on jurisdiction and document type, and users should consult qualified counsel before
            relying on electronic signatures for binding agreements.
          </div>
          <p className={s.muted} style={{ marginTop: 14, fontSize: 12 }}>
            {aiDisclaimer}
          </p>
        </section>

        <section id="faq" className={s.landingSection} aria-labelledby="faq-heading">
          <h2 id="faq-heading">Frequently asked questions</h2>
          {[
            [
              'How does the signing workflow verify what was agreed?',
              'Every agreement version hashes its canonical snapshot and chains lifecycle, consent, and signature records using sequential SHA-256 hashes.',
            ],
            [
              'Can we export agreements and audit trails?',
              'Yes. Workspaces support generated draft PDFs, executed PDFs with signing evidence, CSV analytics exports, and private document attachments.',
            ],
            [
              'Is the AI assistant enabled by default?',
              'No. The AI assistant is optional and only active when configured by the server operator and explicitly enabled by an organization owner or administrator.',
            ],
            [
              'Does Agree2Met guarantee legal validity in every jurisdiction?',
              'No. Agree2Met provides basic electronic signature workflows. Legal validity depends on jurisdiction and document type; consult qualified counsel for formal legal advice.',
            ],
          ].map(([question, answer]) => (
            <details className={s.faq} key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
      </main>

      <footer className={s.landingFooter}>
        <div className={s.between} style={{ flexWrap: 'wrap', gap: 16 }}>
          <div>
            <strong>Agree2Met · Beta</strong>
            <p className={s.muted} style={{ fontSize: 12, marginTop: 4 }}>
              Basic electronic signature workflows. Legal validity depends on jurisdiction and document type; consult qualified counsel.
            </p>
          </div>
          <div className={s.flex} style={{ flexWrap: 'wrap' }}>
            <Link to="/terms" className={s.textLink}>
              Terms (Placeholder)
            </Link>
            <Link to="/privacy" className={s.textLink}>
              Privacy (Placeholder)
            </Link>
            <Link to="/status" className={s.textLink}>
              System Status
            </Link>
            {user ? (
              <Link to="/app" className={s.textLink}>
                Go to dashboard
              </Link>
            ) : (
              <Link to="/login" className={s.textLink}>
                Log in
              </Link>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}

export function Legal({ kind }) {
  return (
    <main className={s.landing}>
      <Link to="/" className={s.textLink}>
        ← Agree2Met
      </Link>
      <section className={s.landingSection}>
        <h1>{kind === 'terms' ? 'Terms of use' : 'Privacy policy'}</h1>
        <p className={s.notice} style={{ margin: '24px 0' }}>
          Draft placeholder — not a final legal policy. Review with qualified counsel before public release.
        </p>
        <p>
          {kind === 'terms'
            ? 'Agree2Met is currently in beta and provides basic electronic signature workflows. Legal validity depends on jurisdiction and document type; consult qualified counsel before relying on any agreement.'
            : 'In real API mode, account sessions use HttpOnly cookies and documents are stored in private buckets. In standalone demo mode, sample data is stored locally in your browser. A complete privacy policy reviewed by qualified counsel should replace this placeholder before public launch.'}
        </p>
      </section>
    </main>
  );
}
