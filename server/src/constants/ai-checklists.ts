export interface ChecklistItemSpec {
  key: string;
  label: string;
  required: boolean;
  keywords: string[];
  description: string;
}

/**
 * Deterministic expected clause types per system agreement category.
 * Used both to seed `category_checklists` and as a fallback reference in checklist evaluation.
 */
export const DEFAULT_CATEGORY_CHECKLISTS: Record<string, ChecklistItemSpec[]> = {
  nda: [
    { key: 'confidential_info_definition', label: 'Definition of Confidential Information', required: true, keywords: ['confidential information', 'proprietary', 'non-public'], description: 'Defines what disclosed information counts as confidential.' },
    { key: 'exclusions', label: 'Exclusions from Confidentiality', required: true, keywords: ['exclusions', 'public domain', 'independently developed', 'prior knowledge'], description: 'Standard exceptions (publicly known, independently developed, lawful compulsion).' },
    { key: 'non_use_non_disclosure', label: 'Non-Use & Non-Disclosure Obligations', required: true, keywords: ['non-disclosure', 'non-use', 'strictly confidential', 'reasonable care'], description: 'Restricts recipient from using or sharing information outside permitted purpose.' },
    { key: 'term_survival', label: 'Term & Survival Period', required: true, keywords: ['term', 'survival', 'years after', 'expiration'], description: 'Specifies duration of confidentiality obligations.' },
    { key: 'return_destruction', label: 'Return or Destruction of Materials', required: true, keywords: ['return', 'destroy', 'destruction'], description: 'Requires return or deletion of confidential files on request or termination.' },
    { key: 'remedies', label: 'Equitable Relief / Remedies', required: false, keywords: ['injunctive', 'remedies', 'irreparable harm'], description: 'Addresses equitable remedies in case of unauthorized disclosure.' },
    { key: 'governing_law', label: 'Governing Law & Jurisdiction', required: true, keywords: ['governing law', 'jurisdiction', 'venue'], description: 'Identifies applicable state or national law.' },
  ],
  msa: [
    { key: 'scope_of_services', label: 'Scope of Services & Statements of Work', required: true, keywords: ['scope', 'services', 'statement of work', 'deliverables'], description: 'Links services ordered via subsequent SOWs.' },
    { key: 'fees_payment', label: 'Fees, Invoicing & Payment Terms', required: true, keywords: ['payment', 'fees', 'invoice', 'net '], description: 'Establishes billing cadence, due dates, and late fees.' },
    { key: 'ip_ownership', label: 'Intellectual Property Ownership', required: true, keywords: ['intellectual property', 'ownership', 'work product', 'license'], description: 'Clarifies foreground and background IP rights.' },
    { key: 'confidentiality', label: 'Confidentiality', required: true, keywords: ['confidential', 'proprietary'], description: 'Mutual confidentiality protections for client and vendor data.' },
    { key: 'indemnification', label: 'Indemnification', required: true, keywords: ['indemnif', 'hold harmless', 'third-party claim'], description: 'Allocates defense and loss responsibility for third-party claims.' },
    { key: 'limitation_of_liability', label: 'Limitation of Liability', required: true, keywords: ['limitation of liability', 'liability cap', 'consequential damages'], description: 'Caps direct liability and excludes indirect/consequential damages.' },
    { key: 'term_termination', label: 'Term & Termination', required: true, keywords: ['term', 'termination', 'cure period', 'notice'], description: 'Defines duration, convenience/cause termination, and wind-down.' },
    { key: 'governing_law', label: 'Governing Law & Dispute Resolution', required: true, keywords: ['governing law', 'arbitration', 'dispute', 'jurisdiction'], description: 'Specifies forum and choice of law.' },
  ],
  sow: [
    { key: 'deliverables', label: 'Project Deliverables & Milestones', required: true, keywords: ['deliverable', 'milestone', 'specification'], description: 'Concrete outputs and dates expected under the SOW.' },
    { key: 'acceptance_criteria', label: 'Acceptance Testing & Sign-Off Criteria', required: true, keywords: ['acceptance', 'testing', 'review period', 'rejection'], description: 'Defines how deliverables are approved or remediated.' },
    { key: 'timeline', label: 'Schedule & Project Timeline', required: true, keywords: ['timeline', 'schedule', 'start date', 'completion date'], description: 'Start, target milestone, and completion dates.' },
    { key: 'fees_payment_schedule', label: 'Fees & Milestone Billing', required: true, keywords: ['fee', 'payment', 'milestone', 'rate'], description: 'Fixed-fee or T&M rates and billing triggers.' },
    { key: 'change_orders', label: 'Change Control / Change Orders', required: true, keywords: ['change order', 'change request', 'scope change'], description: 'Procedure for amending scope, budget, or schedule.' },
    { key: 'client_responsibilities', label: 'Client Dependencies & Responsibilities', required: false, keywords: ['dependencies', 'client responsibilities', 'access'], description: 'Inputs or approvals required from the client.' },
  ],
  'freelance-contract': [
    { key: 'scope_of_work', label: 'Scope of Work & Deliverables', required: true, keywords: ['scope', 'services', 'deliverables'], description: 'Describes independent contractor tasks and deliverables.' },
    { key: 'independent_contractor', label: 'Independent Contractor Relationship', required: true, keywords: ['independent contractor', 'not an employee', 'taxes'], description: 'Confirms non-employee status and tax responsibility.' },
    { key: 'compensation', label: 'Compensation & Payment Terms', required: true, keywords: ['compensation', 'payment', 'invoice', 'rate'], description: 'Fee structure, expenses, and invoicing rules.' },
    { key: 'ip_assignment', label: 'Work Product & IP Assignment', required: true, keywords: ['intellectual property', 'assignment', 'work made for hire'], description: 'Transfers deliverable IP upon full payment.' },
    { key: 'confidentiality', label: 'Confidentiality', required: true, keywords: ['confidential', 'non-disclosure'], description: 'Protects client business and technical information.' },
    { key: 'termination', label: 'Termination & Final Payment', required: true, keywords: ['termination', 'notice', 'pro-rata'], description: 'Handles notice period and compensation for completed work.' },
  ],
  'employment-offer': [
    { key: 'position_duties', label: 'Role, Title & Reporting Structure', required: true, keywords: ['title', 'position', 'role', 'report', 'duties'], description: 'Job title, supervisor, and primary work location.' },
    { key: 'compensation_benefits', label: 'Base Compensation & Benefits', required: true, keywords: ['salary', 'compensation', 'bonus', 'benefits'], description: 'Salary/wage, pay cadence, and benefit eligibility.' },
    { key: 'start_date_at_will', label: 'Start Date & Employment Relationship', required: true, keywords: ['start date', 'at-will', 'employment relationship'], description: 'Commencement date and employment nature.' },
    { key: 'confidentiality_ip', label: 'Confidentiality & Proprietary Inventions', required: true, keywords: ['confidential', 'proprietary', 'inventions', 'ip'], description: 'Protection of company secrets and work-related inventions.' },
    { key: 'conditions_of_offer', label: 'Offer Contingencies / Conditions', required: false, keywords: ['background', 'contingent', 'authorization', 'verification'], description: 'Pre-employment verification conditions and expiration of offer.' },
  ],
  'commercial-lease': [
    { key: 'premises_description', label: 'Premises Description & Permitted Use', required: true, keywords: ['premises', 'square feet', 'permitted use', 'property'], description: 'Identifies leased suite/space and allowed operations.' },
    { key: 'lease_term', label: 'Lease Term & Renewal Options', required: true, keywords: ['term', 'commencement', 'expiration', 'renewal'], description: 'Duration and extension options.' },
    { key: 'rent_deposit', label: 'Base Rent, Operating Expenses & Security Deposit', required: true, keywords: ['rent', 'security deposit', 'cam', 'operating expenses'], description: 'Monthly rent, escalations, NNN/CAM charges, and deposit.' },
    { key: 'maintenance_repairs', label: 'Maintenance, Repairs & Alterations', required: true, keywords: ['maintenance', 'repair', 'alteration'], description: 'Allocates structural vs interior upkeep between landlord and tenant.' },
    { key: 'insurance_indemnity', label: 'Insurance & Indemnification', required: true, keywords: ['insurance', 'indemnif', 'liability'], description: 'Minimum commercial general liability coverage and mutual indemnities.' },
    { key: 'default_remedies', label: 'Default & Termination Remedies', required: true, keywords: ['default', 'cure', 'remedies', 'late'], description: 'Events of default, cure window, and landlord/tenant remedies.' },
  ],
  'partnership-agreement': [
    { key: 'purpose_contributions', label: 'Partnership Purpose & Capital Contributions', required: true, keywords: ['purpose', 'contribution', 'capital', 'resources'], description: 'Defines shared objectives and partner contributions.' },
    { key: 'profit_loss_sharing', label: 'Profit, Revenue & Expense Allocation', required: true, keywords: ['revenue share', 'profit', 'loss', 'allocation', 'split'], description: 'Specifies economic split and accounting cadence.' },
    { key: 'governance_decision_making', label: 'Governance & Decision Making', required: true, keywords: ['governance', 'voting', 'decision', 'authority'], description: 'Outlines approvals and partner responsibilities.' },
    { key: 'ip_branding', label: 'Brand Usage & Joint Intellectual Property', required: true, keywords: ['trademark', 'brand', 'intellectual property'], description: 'Rules for trademarks and co-developed assets.' },
    { key: 'confidentiality', label: 'Confidentiality', required: true, keywords: ['confidential', 'proprietary'], description: 'Non-disclosure of shared business and customer data.' },
    { key: 'exit_dissolution', label: 'Withdrawal, Term & Dissolution', required: true, keywords: ['termination', 'dissolution', 'exit', 'withdrawal'], description: 'Exit rights, notice, and post-termination wind-down.' },
  ],
  'sales-agreement': [
    { key: 'goods_pricing', label: 'Goods/Products, Quantity & Purchase Price', required: true, keywords: ['goods', 'products', 'quantity', 'purchase price', 'sku'], description: 'Itemizes sold goods and unit/total prices.' },
    { key: 'delivery_risk_of_loss', label: 'Delivery Terms, Title & Risk of Loss', required: true, keywords: ['delivery', 'shipping', 'risk of loss', 'title', 'fob', 'incoterms'], description: 'Transfer of title/risk and delivery timelines.' },
    { key: 'inspection_acceptance', label: 'Inspection & Rejection Window', required: true, keywords: ['inspection', 'acceptance', 'defective', 'rejection'], description: 'Timeframe and remedy for non-conforming goods.' },
    { key: 'payment_taxes', label: 'Payment Terms & Taxes', required: true, keywords: ['payment', 'invoice', 'taxes'], description: 'Due dates, currency, and tax responsibility.' },
    { key: 'warranties_disclaimers', label: 'Warranties & Limitation of Liability', required: true, keywords: ['warranty', 'warranties', 'liability', 'disclaim'], description: 'Product warranties and liability caps.' },
  ],
  'consulting-agreement': [
    { key: 'advisory_scope', label: 'Advisory Scope & Deliverables', required: true, keywords: ['consulting', 'advisory', 'scope', 'services', 'deliverables'], description: 'Outlines consulting engagements and reports.' },
    { key: 'fees_retainer', label: 'Consulting Fees, Retainer & Expenses', required: true, keywords: ['fee', 'retainer', 'payment', 'expenses', 'invoice'], description: 'Billing structure, expense pre-approval, and payment terms.' },
    { key: 'ip_ownership', label: 'Deliverable Ownership & Pre-Existing Tools', required: true, keywords: ['intellectual property', 'deliverable', 'background ip', 'license'], description: 'Separates client deliverables from consultant methodologies.' },
    { key: 'confidentiality_non_compete', label: 'Confidentiality & Conflict of Interest', required: true, keywords: ['confidential', 'conflict', 'non-disclosure'], description: 'Protects client sensitive data and clarifies exclusivity if any.' },
    { key: 'liability_indemnity', label: 'Liability Cap & Indemnification', required: true, keywords: ['liability', 'indemnif'], description: 'Caps liability to fees paid and outlines third-party claims.' },
    { key: 'termination', label: 'Term & Termination Notice', required: true, keywords: ['term', 'termination', 'notice'], description: 'Notice requirements and fees due upon termination.' },
  ],
};
