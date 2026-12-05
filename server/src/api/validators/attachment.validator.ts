import { z } from 'zod';

export const attachmentIdParamSchema = z.object({
  id: z.string().uuid('Invalid agreement ID'),
  attachmentId: z.string().uuid('Invalid attachment ID'),
});

export const signingAttachmentParamSchema = z.object({
  attachmentId: z.string().uuid('Invalid attachment ID'),
});

export const attachmentDownloadQuerySchema = z.object({
  disposition: z.enum(['inline', 'attachment']).default('attachment'),
});

export const signingAttachmentDownloadBodySchema = z.object({
  token: z.string().trim().min(10).max(256).optional(),
  disposition: z.enum(['inline', 'attachment']).default('attachment'),
});

export const orgStorageSettingsUpdateSchema = z.object({
  storageQuotaBytes: z.coerce
    .number()
    .int()
    .min(10 * 1024 * 1024, 'Minimum storage quota is 10 MiB')
    .max(100 * 1024 * 1024 * 1024, 'Maximum storage quota is 100 GiB'),
  purgeRetentionDays: z.coerce
    .number()
    .int()
    .min(7, 'Purge retention must be between 7 and 365 days')
    .max(365, 'Purge retention must be between 7 and 365 days'),
  maxUploadBytes: z.coerce
    .number()
    .int()
    .min(1024 * 1024, 'Minimum upload limit is 1 MiB')
    .max(50 * 1024 * 1024, 'Maximum upload limit is 50 MiB'),
});

export const listDocumentsLibraryQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  kind: z.enum(['ALL', 'PDF', 'ATTACHMENT']).default('ALL'),
  status: z.string().trim().max(50).optional(),
  mimeType: z.string().trim().max(150).optional(),
  search: z.string().trim().max(200).optional(),
});

export const getVersionParamsSchema = z.object({
  id: z.string().uuid('Invalid agreement ID'),
  versionNumber: z.coerce.number().int().positive('Version number must be positive'),
});

export const versionRestoreBodySchema = z.object({
  titleSuffix: z.string().trim().max(80).optional(),
});

export const versionCompareQuerySchema = z.object({
  from: z.coerce.number().int().positive('from version number must be positive'),
  to: z.coerce.number().int().positive('to version number must be positive'),
});

export const integrityCheckParamSchema = z.object({
  id: z.string().uuid('Invalid agreement ID'),
  checkId: z.string().uuid('Invalid integrity check ID').optional(),
});
