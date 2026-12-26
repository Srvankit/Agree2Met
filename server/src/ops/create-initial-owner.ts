import crypto from 'node:crypto';
import readline from 'node:readline';
import { Writable } from 'node:stream';

export interface CreateInitialOwnerInput {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  organizationName?: string;
  skipIfExists?: boolean;
}

export interface CreateInitialOwnerResult {
  created: boolean;
  reason?: string;
  userId?: string;
  email: string;
  organizationId?: string;
  organizationSlug?: string;
}

/**
 * Provision the first verified OWNER user and root organization idempotently
 * for fresh invite-only / closed production installs. Never logs passwords.
 */
export async function createInitialOwner(
  input: CreateInitialOwnerInput,
): Promise<CreateInitialOwnerResult> {
  const { prisma } = await import('../config/db.js');
  const { logger } = await import('../utils/logger.js');
  const { hashPassword, validatePassword } = await import('../utils/password.util.js');
  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('A valid owner email address is required.');
  }

  const passwordCheck = validatePassword(input.password);
  if (!passwordCheck.valid) {
    throw new Error(passwordCheck.message || 'Owner password does not meet security policy.');
  }

  const firstName = (input.firstName || 'Platform').trim();
  const lastName = (input.lastName || 'Owner').trim();
  const orgName = (input.organizationName || 'Agree2Met Workspace').trim();

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true },
  });

  if (existingUser) {
    if (input.skipIfExists) {
      return {
        created: false,
        reason: 'USER_ALREADY_EXISTS',
        userId: existingUser.id,
        email: existingUser.email,
      };
    }
    throw new Error(`Owner account for "${email}" already exists.`);
  }

  if (input.skipIfExists) {
    const existingOwnerMembership = await prisma.organizationMember.findFirst({
      where: { role: 'OWNER', isActive: true },
      select: { userId: true, organizationId: true },
    });
    if (existingOwnerMembership) {
      return {
        created: false,
        reason: 'OWNER_ALREADY_PROVISIONED',
        userId: existingOwnerMembership.userId,
        email,
        organizationId: existingOwnerMembership.organizationId,
      };
    }
  }

  const passwordHash = await hashPassword(input.password);
  const baseSlug =
    orgName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'workspace';
  const slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        isEmailVerified: true,
        authProvider: 'LOCAL',
      },
    });

    await tx.userProfile.create({
      data: {
        userId: user.id,
        firstName,
        lastName,
        displayName: `${firstName} ${lastName}`,
      },
    });

    const organization = await tx.organization.create({
      data: {
        name: orgName,
        slug,
        billingEmail: email,
        subscriptionTier: 'FREE',
        defaultCurrency: 'USD',
        defaultTimezone: 'UTC',
      },
    });

    await tx.organizationMember.create({
      data: {
        organizationId: organization.id,
        userId: user.id,
        role: 'OWNER',
        isActive: true,
      },
    });

    return { user, organization };
  });

  logger.info(
    {
      userId: created.user.id,
      email,
      organizationId: created.organization.id,
    },
    'Initial organization OWNER provisioned cleanly',
  );

  return {
    created: true,
    userId: created.user.id,
    email: created.user.email,
    organizationId: created.organization.id,
    organizationSlug: created.organization.slug,
  };
}

async function promptHiddenPassword(promptLabel: string): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error(
      'INITIAL_OWNER_PASSWORD env var is required in non-interactive mode (stdin is not a TTY).',
    );
  }

  let muted = false;
  const mutedOutput = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) {
        process.stdout.write(chunk, encoding);
      }
      callback();
    },
  });

  const rl = readline.createInterface({
    input: process.stdin,
    output: mutedOutput,
    terminal: true,
  });

  return new Promise((resolve) => {
    rl.question(promptLabel, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function promptText(promptLabel: string, fallback = ''): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(promptLabel, (answer) => {
      rl.close();
      resolve(answer.trim() || fallback);
    });
  });
}

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--skip-if-exists' || token === '--if-empty') {
      args.skipIfExists = true;
    } else if (token.startsWith('--') && i + 1 < argv.length) {
      args[token.slice(2)] = argv[++i];
    }
  }
  return args;
}

if (typeof require !== 'undefined' && require.main === module) {
  let db: typeof import('../config/db.js') | undefined;
  (async () => {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      console.log(
        [
          'Usage: node ops/create-initial-owner.mjs [options]',
          '',
          'Options / Env:',
          '  --email <email>         (or INITIAL_OWNER_EMAIL)',
          '  --first-name <name>     (or INITIAL_OWNER_FIRST_NAME)',
          '  --last-name <name>      (or INITIAL_OWNER_LAST_NAME)',
          '  --org <organization>    (or INITIAL_OWNER_ORG_NAME)',
          '  --skip-if-exists        Do not fail if an owner already exists',
          '  INITIAL_OWNER_PASSWORD  Password env var (prompts hidden if unset)',
        ].join('\n'),
      );
      process.exit(0);
    }
    db = await import('../config/db.js');
    const email =
      (typeof args.email === 'string' && args.email) ||
      process.env.INITIAL_OWNER_EMAIL ||
      (process.stdin.isTTY ? await promptText('Initial owner email: ') : '');
    const firstName =
      (typeof args['first-name'] === 'string' && args['first-name']) ||
      process.env.INITIAL_OWNER_FIRST_NAME ||
      'Platform';
    const lastName =
      (typeof args['last-name'] === 'string' && args['last-name']) ||
      process.env.INITIAL_OWNER_LAST_NAME ||
      'Owner';
    const organizationName =
      (typeof args.org === 'string' && args.org) ||
      process.env.INITIAL_OWNER_ORG_NAME ||
      'Agree2Met Workspace';

    let password = process.env.INITIAL_OWNER_PASSWORD || '';
    if (!password) {
      password = await promptHiddenPassword('Initial owner password (hidden): ');
    }

    const res = await createInitialOwner({
      email,
      password,
      firstName,
      lastName,
      organizationName,
      skipIfExists: Boolean(args.skipIfExists),
    });

    if (res.created) {
      console.log(
        `[create-initial-owner] Created verified OWNER userId=${res.userId} orgId=${res.organizationId} slug=${res.organizationSlug}`,
      );
    } else {
      console.log(`[create-initial-owner] Skipped (${res.reason}) userId=${res.userId}`);
    }
    await db.prisma.$disconnect();
    process.exit(0);
  })().catch(async (err) => {
    console.error(
      `[create-initial-owner] Error: ${err instanceof Error ? err.message : String(err)}`,
    );
    await db?.prisma.$disconnect().catch(() => {});
    process.exit(1);
  });
}
