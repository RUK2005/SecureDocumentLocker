import crypto from 'crypto';
import { Router, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  AuthedRequest,
  requireFirebaseAuth,
  requireVaultSession,
} from '../middleware/auth.ts';
import { uploadLimiter } from '../middleware/rateLimit.ts';
import { decryptBuffer, encryptBuffer } from '../utils/crypto.ts';
import {
  MAX_UPLOAD_BYTES,
  sanitizeFilename,
  validateUploadedFile,
} from '../utils/fileValidation.ts';
import {
  deleteEncryptedBlob,
  readEncryptedBlob,
  saveEncryptedBlob,
} from '../utils/storage.ts';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 10,
  },
});

const uploadMetaSchema = z.object({
  title: z.string().trim().min(1, 'Document title is required.').max(120),
  category: z.enum(['identity', 'financial', 'legal', 'medical', 'education', 'other']),
  notes: z.string().trim().max(500).optional().default(''),
});

const decryptSchema = z.object({
  blobId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
  iv: z.string().min(16).max(64).regex(/^[A-Za-z0-9+/=_\-]+$/),
  authTag: z.string().min(16).max(64).regex(/^[A-Za-z0-9+/=_\-]+$/),
  salt: z.string().min(16).max(128).regex(/^[A-Za-z0-9+/=_\-]+$/),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  mimeType: z.string().min(3).max(120),
  originalName: z.string().min(1).max(180),
  disposition: z.enum(['inline', 'attachment']).default('attachment'),
});

const uuidParamSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

// Upload and encrypt a personal document using AES-256-GCM
router.post(
  '/encrypt',
  requireFirebaseAuth,
  requireVaultSession,
  uploadLimiter,
  upload.single('file'),
  async (req: AuthedRequest, res: Response): Promise<void> => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a file to upload.' });
        return;
      }

      const validation = validateUploadedFile({
        originalname: file.originalname,
        mimetype: file.mimetype,
        buffer: file.buffer,
      });

      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const fallbackTitle = validation.sanitizedName.replace(/\.[^.]+$/, '').slice(0, 120) || 'Document';
      const metaParsed = uploadMetaSchema.safeParse({
        title: typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title : fallbackTitle,
        category: req.body?.category,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : '',
      });

      if (!metaParsed.success) {
        res.status(400).json({
          error: metaParsed.error.issues[0]?.message || 'Invalid document metadata.',
        });
        return;
      }

      const user = req.user!;
      const blobId = crypto.randomUUID();
      const envelope = encryptBuffer(file.buffer, user.uid, blobId);

      await saveEncryptedBlob(user.uid, blobId, envelope.ciphertext);

      res.status(201).json({
        title: metaParsed.data.title,
        originalName: validation.sanitizedName,
        mimeType: validation.resolvedMimeType,
        category: metaParsed.data.category,
        sizeBytes: file.buffer.length,
        encryptedSizeBytes: envelope.encryptedSizeBytes,
        blobId,
        iv: envelope.iv,
        authTag: envelope.authTag,
        salt: envelope.salt,
        sha256: envelope.sha256,
        algorithm: 'AES-256-GCM',
        notes: metaParsed.data.notes,
      });
    } catch {
      res.status(500).json({ error: 'Failed to encrypt and store the document.' });
    }
  }
);

// Decrypt and stream an authorized user's document in memory
router.post(
  '/decrypt',
  requireFirebaseAuth,
  requireVaultSession,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const parsed = decryptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document encryption parameters.' });
      return;
    }

    const user = req.user!;
    const { blobId, iv, authTag, salt, sha256, mimeType, originalName, disposition } = parsed.data;

    try {
      const ciphertext = await readEncryptedBlob(user.uid, blobId);
      const plaintext = decryptBuffer(ciphertext, iv, authTag, salt, user.uid, blobId);

      const computedHash = crypto.createHash('sha256').update(plaintext).digest('hex');
      const a = Buffer.from(computedHash, 'hex');
      const b = Buffer.from(sha256, 'hex');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(409).json({
          error: 'Document integrity check failed. The encrypted file may have been altered.',
        });
        return;
      }

      const safeName = sanitizeFilename(originalName).replace(/["\r\n]/g, '_');
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Length', String(plaintext.length));
      res.setHeader(
        'Content-Disposition',
        `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.status(200).send(plaintext);
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
        res.status(404).json({
          error: 'Encrypted file blob was not found on the storage volume. It may have been removed or encrypted before a server reset.',
        });
        return;
      }
      res.status(409).json({
        error: 'Unable to decrypt document. Verify your encryption key configuration or vault integrity.',
      });
    }
  }
);

// Remove an encrypted document blob from the user's confined vault directory
router.delete(
  '/:blobId',
  requireFirebaseAuth,
  requireVaultSession,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const parsed = uuidParamSchema.safeParse(req.params.blobId);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }

    const user = req.user!;
    try {
      const removed = await deleteEncryptedBlob(user.uid, parsed.data);
      res.json({ deleted: true, blobRemoved: removed });
    } catch {
      res.status(500).json({ error: 'Unable to delete encrypted document file.' });
    }
  }
);

export default router;
