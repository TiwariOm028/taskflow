import { Router } from 'express';
import multer from 'multer';
import { route } from '../../lib/route.js';
import { desc, eq } from 'drizzle-orm';
import { db, userSummaryColumns } from '../../db/client.js';
import { attachments } from '../../db/schema.js';
import { storage } from '../../lib/storage.js';
import { env } from '../../config/env.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { requireTaskAccess } from '../access/access.service.js';
import { logActivity } from '../activity/activity.service.js';
import { uploadLimiter } from '../../middleware/rate-limit.js';

export const attachmentsRouter = Router();
const tag = 'Attachments';

const ALLOWED: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/zip': 'zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED[file.mimetype]) return cb(badRequest(`File type ${file.mimetype} is not allowed`));
    cb(null, true);
  },
});

/** Light magic-byte check so a renamed executable can't pose as an image/pdf. */
function looksLike(mime: string, buf: Buffer) {
  const hex = buf.subarray(0, 8).toString('hex');
  if (mime === 'image/png') return hex.startsWith('89504e47');
  if (mime === 'image/jpeg') return hex.startsWith('ffd8ff');
  if (mime === 'image/gif') return hex.startsWith('47494638');
  if (mime === 'image/webp')
    return buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  if (mime === 'application/pdf') return buf.subarray(0, 5).toString() === '%PDF-';
  if (mime.includes('openxmlformats') || mime === 'application/zip')
    return hex.startsWith('504b0304');
  return !buf.subarray(0, 1024).includes(0); // text: no NUL bytes
}

route(attachmentsRouter, 'get', '/tasks/:taskId/attachments', {
  summary: 'List attachments',
  tag,
  handler: async ({ userId, params }) => {
    await requireTaskAccess(userId, params.taskId!);
    return db.query.attachments.findMany({
      where: eq(attachments.taskId, params.taskId!),
      orderBy: desc(attachments.createdAt),
      columns: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true },
      with: { uploadedBy: { columns: userSummaryColumns } },
    });
  },
});

route(attachmentsRouter, 'post', '/tasks/:taskId/attachments', {
  summary: `Upload a file (multipart field "file", max ${env.MAX_UPLOAD_MB} MB, allowlisted types)`,
  tag,
  multipart: true,
  middleware: [uploadLimiter, upload.single('file')],
  handler: async ({ req, userId, params }) => {
    const { project } = await requireTaskAccess(userId, params.taskId!);
    const file = req.file;
    if (!file) throw badRequest('Attach a file in the "file" field');
    if (!looksLike(file.mimetype, file.buffer))
      throw badRequest('File contents do not match its type');
    const key = await storage.put(file.buffer, ALLOWED[file.mimetype]!);
    const [att] = await db
      .insert(attachments)
      .values({
        taskId: params.taskId!,
        uploadedById: userId,
        storageKey: key,
        originalName: file.originalname.replace(/[^\w.\- ()]/g, '_').slice(0, 255),
        mimeType: file.mimetype,
        sizeBytes: file.size,
      })
      .returning({
        id: attachments.id,
        originalName: attachments.originalName,
        mimeType: attachments.mimeType,
        sizeBytes: attachments.sizeBytes,
        createdAt: attachments.createdAt,
      });
    await logActivity(db, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: params.taskId!,
      actorId: userId,
      entityType: 'attachment',
      entityId: att!.id,
      action: 'attached',
      metadata: { name: att!.originalName },
    });
    return att;
  },
});

async function attachmentContext(userId: string, id: string) {
  const att = await db.query.attachments.findFirst({ where: eq(attachments.id, id) });
  if (!att) throw notFound('Attachment');
  const access = await requireTaskAccess(userId, att.taskId).catch(() => {
    throw notFound('Attachment');
  });
  return { att, ...access };
}

route(attachmentsRouter, 'get', '/attachments/:attachmentId/download', {
  summary: 'Download an attachment (authorized)',
  tag,
  handler: async ({ res, userId, params }) => {
    const { att } = await attachmentContext(userId, params.attachmentId!);
    const buf = await storage.get(att.storageKey);
    res.setHeader('Content-Type', att.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(att.originalName)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buf);
  },
});

route(attachmentsRouter, 'delete', '/attachments/:attachmentId', {
  summary: 'Delete an attachment (uploader or project manager)',
  tag,
  status: 204,
  handler: async ({ userId, params }) => {
    const { att, canManage } = await attachmentContext(userId, params.attachmentId!);
    if (att.uploadedById !== userId && !canManage) throw forbidden();
    await db.delete(attachments).where(eq(attachments.id, att.id));
    await storage.remove(att.storageKey);
  },
});
