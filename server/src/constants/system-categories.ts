/**
 * Canonical system default agreement categories and starter clauses.
 *
 * Single source of truth shared by:
 *   - server/src/services/system-categories.service.ts (idempotent runtime/startup provisioning)
 *   - server/src/ops/seed-system-categories.ts (standalone production-safe ops CLI)
 *   - server/prisma/seed.ts (dev-only full sample data seed)
 *
 * Contains reference metadata ONLY — zero user accounts, organizations,
 * agreements, payments, signatures, or documents.
 */

export interface SystemCategoryDefinition {
  slug: string;
  name: string;
  iconName: string;
  description: string;
}

export interface SystemStarterClauseDefinition {
  sectionNumber: string;
  title: string;
  content: string;
  isMandatory: boolean;
  displayOrder: number;
}

export const SYSTEM_DEFAULT_CATEGORIES: readonly SystemCategoryDefinition[] = [
  {
    slug: 'nda',
    name: 'Non-Disclosure Agreement',
    iconName: 'Shield',
    description: 'Protects proprietary and confidential information between parties.',
  },
  {
    slug: 'msa',
    name: 'Master Services Agreement',
    iconName: 'FileText',
    description: 'Governs recurring service relationships, warranties, and liability.',
  },
  {
    slug: 'sow',
    name: 'Statement of Work',
    iconName: 'FileCode',
    description: 'Defines deliverables, milestones, and project timelines under an MSA.',
  },
  {
    slug: 'freelance-contract',
    name: 'Freelance Contract',
    iconName: 'Briefcase',
    description: 'Independent contractor agreement for defined scope and IP.',
  },
  {
    slug: 'employment-offer',
    name: 'Employment Offer',
    iconName: 'UserCheck',
    description: 'Standard employment offer letter detailing role, compensation, and benefits.',
  },
  {
    slug: 'commercial-lease',
    name: 'Commercial Lease',
    iconName: 'Home',
    description: 'Commercial property tenancy terms, rent schedules, and facility rules.',
  },
  {
    slug: 'partnership-agreement',
    name: 'Partnership Agreement',
    iconName: 'Handshake',
    description: 'Strategic joint venture, revenue share, or distribution terms.',
  },
  {
    slug: 'sales-agreement',
    name: 'Sales Agreement',
    iconName: 'TrendingUp',
    description: 'Product purchase, delivery schedules, payment terms, and inspection.',
  },
  {
    slug: 'consulting-agreement',
    name: 'Consulting Agreement',
    iconName: 'Award',
    description: 'Professional advisory services, intellectual property, and billing rates.',
  },
] as const;

export const SYSTEM_DEFAULT_STARTER_CLAUSES: readonly SystemStarterClauseDefinition[] = [
  {
    sectionNumber: '1.0',
    title: 'Scope of Agreement',
    content:
      'The parties agree to the terms, obligations, and deliverables set forth in this agreement and any attached exhibits.',
    isMandatory: true,
    displayOrder: 1,
  },
  {
    sectionNumber: '2.0',
    title: 'Confidentiality & Non-Disclosure',
    content:
      'Each party agrees to maintain strict confidentiality regarding all proprietary information disclosed during the term of this agreement.',
    isMandatory: true,
    displayOrder: 2,
  },
  {
    sectionNumber: '3.0',
    title: 'Term and Termination',
    content:
      'This agreement shall commence on the effective date and remain in full force until the expiration date or until terminated by mutual written consent.',
    isMandatory: false,
    displayOrder: 3,
  },
  {
    sectionNumber: '4.0',
    title: 'Limitation of Liability',
    content:
      'In no event shall either party be liable for any indirect, incidental, special, or consequential damages arising out of or related to this agreement.',
    isMandatory: true,
    displayOrder: 4,
  },
  {
    sectionNumber: '5.0',
    title: 'Governing Law and Dispute Resolution',
    content:
      'This agreement shall be governed by and construed in accordance with the laws of Delaware. Any disputes shall be submitted to confidential binding arbitration.',
    isMandatory: true,
    displayOrder: 5,
  },
] as const;
