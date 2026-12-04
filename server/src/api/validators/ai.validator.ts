import { z } from 'zod';

const draftClauseItemSchema = z.object({
  sectionNumber: z.string().trim().max(20).optional(),
  title: z.string().trim().min(1).max(300),
  content: z.string().max(20000),
});

const draftContextSchema = z.object({
  title: z.string().trim().max(300).optional(),
  categorySlug: z.string().trim().max(100).optional(),
  clauses: z.array(draftClauseItemSchema).max(200).optional(),
});

export const aiUuidParamSchema = z.object({
  id: z.string().uuid('Invalid identifier format'),
});

export const draftClauseRequestSchema = z.object({
  prompt: z.string().trim().min(3, 'Prompt must be at least 3 characters').max(65000),
  agreementId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  conversationId: z.string().uuid().optional(),
  draftContext: draftContextSchema.optional(),
});

export const explainClauseRequestSchema = z
  .object({
    clauseTitle: z.string().trim().max(300).optional(),
    clauseText: z.string().trim().max(65000).optional(),
    prompt: z.string().trim().max(10000).optional(),
    agreementId: z.string().uuid().optional(),
    conversationId: z.string().uuid().optional(),
  })
  .refine((d) => Boolean(d.clauseText?.trim() || d.prompt?.trim()), {
    message: 'Clause text or prompt is required to explain a clause.',
    path: ['clauseText'],
  });

export const summarizeRequestSchema = z
  .object({
    agreementId: z.string().uuid().optional(),
    prompt: z.string().trim().max(10000).optional(),
    conversationId: z.string().uuid().optional(),
    draftContext: draftContextSchema.optional(),
  })
  .refine((d) => Boolean(d.agreementId || d.draftContext?.clauses?.length || d.prompt?.trim()), {
    message: 'Agreement ID, draft context, or prompt is required to summarize.',
    path: ['agreementId'],
  });

export const reviewRisksRequestSchema = z
  .object({
    agreementId: z.string().uuid().optional(),
    categoryId: z.string().uuid().optional(),
    prompt: z.string().trim().max(10000).optional(),
    conversationId: z.string().uuid().optional(),
    draftContext: draftContextSchema.optional(),
  })
  .refine((d) => Boolean(d.agreementId || d.draftContext?.clauses?.length || d.prompt?.trim()), {
    message: 'Agreement ID, draft clauses, or prompt is required for risk review.',
    path: ['agreementId'],
  });

export const chatRequestSchema = z.object({
  prompt: z.string().trim().min(1, 'Message cannot be empty').max(65000),
  agreementId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  conversationId: z.string().uuid().optional(),
  draftContext: draftContextSchema.optional(),
});

export const listConversationsQuerySchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const renameConversationSchema = z.object({
  title: z.string().trim().min(1, 'Conversation title cannot be empty').max(120),
});

export const messageFeedbackSchema = z.object({
  feedback: z.enum(['UP', 'DOWN']).nullable(),
});

export const updateOrgAiSettingsSchema = z.object({
  aiEnabled: z.boolean(),
  dataNoticeVersion: z.string().trim().min(1).max(20).optional(),
});
