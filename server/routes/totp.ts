import { Router, Response } from 'express';
import { z } from 'zod';
import {
  AuthedRequest,
  requireFirebaseAuth,
  requireVaultSession,
} from '../middleware/auth.ts';
import { totpLimiter } from '../middleware/rateLimit.ts';
import {
  generateBackupCodes,
  hashBackupCode,
  sealSecret,
  signEnrollmentToken,
  signVaultSession,
  unsealSecret,
  verifyBackupCode,
  verifyEnrollmentToken,
} from '../utils/crypto.ts';
import {
  buildOtpAuthUri,
  generateQrCodeDataUrl,
  generateTotpSecret,
  verifyTotpToken,
} from '../utils/totp.ts';

const router = Router();

const confirmSchema = z.object({
  enrollmentToken: z.string().min(20).max(2048),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code.'),
});

const verifySchema = z.object({
  encryptedSecret: z.string().min(16).max(1024),
  salt: z.string().min(16).max(128),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code.'),
});

const verifyBackupSchema = z.object({
  backupCodeHashes: z.array(z.string().min(10).max(256)).min(1).max(8),
  backupCode: z.string().trim().min(6).max(24),
});

const regenerateSchema = z.object({
  encryptedSecret: z.string().min(16).max(1024),
  salt: z.string().min(16).max(128),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code.'),
});

// Generate a new Google Authenticator TOTP secret and scannable QR code
router.post(
  '/setup',
  requireFirebaseAuth,
  totpLimiter,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    try {
      const user = req.user!;
      const secret = generateTotpSecret(20);
      const otpAuthUri = buildOtpAuthUri({
        secret,
        accountName: user.email,
        issuer: 'Personal Document Locker',
      });
      const qrCodeDataUrl = await generateQrCodeDataUrl(otpAuthUri);
      const { encryptedSecret, salt } = sealSecret(secret, user.uid);
      const enrollmentToken = signEnrollmentToken(user.uid, encryptedSecret, salt);

      res.json({
        qrCodeDataUrl,
        manualKey: secret.match(/.{1,4}/g)?.join(' ') ?? secret,
        enrollmentToken,
      });
    } catch {
      res.status(500).json({ error: 'Unable to initialize authenticator setup right now.' });
    }
  }
);

// Confirm TOTP enrollment with the first 6-digit code and mint backup codes
router.post(
  '/confirm',
  requireFirebaseAuth,
  totpLimiter,
  (req: AuthedRequest, res: Response): void => {
    const parsed = confirmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification input.' });
      return;
    }

    const user = req.user!;
    const enrollment = verifyEnrollmentToken(parsed.data.enrollmentToken);
    if (!enrollment || enrollment.uid !== user.uid) {
      res.status(400).json({
        error: 'This authenticator setup session expired. Please generate a new QR code.',
      });
      return;
    }

    try {
      const secret = unsealSecret(enrollment.encryptedSecret, enrollment.salt, user.uid);
      const valid = verifyTotpToken(secret, parsed.data.code, 1);
      if (!valid) {
        res.status(401).json({
          error: 'The 6-digit code did not match. Check your device clock and try again.',
        });
        return;
      }

      const backupCodes = generateBackupCodes(8);
      const backupCodeHashes = backupCodes.map((code) => hashBackupCode(code));
      const session = signVaultSession(user.uid, user.email);

      res.json({
        vaultSessionToken: session.token,
        expiresAt: session.expiresAt,
        encryptedSecret: enrollment.encryptedSecret,
        salt: enrollment.salt,
        backupCodes,
        backupCodeHashes,
      });
    } catch {
      res.status(400).json({ error: 'Could not verify setup token. Please restart setup.' });
    }
  }
);

// Verify a 6-digit Google Authenticator code for an existing enrolled user
router.post(
  '/verify',
  requireFirebaseAuth,
  totpLimiter,
  (req: AuthedRequest, res: Response): void => {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification input.' });
      return;
    }

    const user = req.user!;
    try {
      const secret = unsealSecret(parsed.data.encryptedSecret, parsed.data.salt, user.uid);
      const valid = verifyTotpToken(secret, parsed.data.code, 1);
      if (!valid) {
        res.status(401).json({
          error: 'Invalid 6-digit authenticator code. Please try again.',
        });
        return;
      }

      const session = signVaultSession(user.uid, user.email);
      res.json({
        vaultSessionToken: session.token,
        expiresAt: session.expiresAt,
      });
    } catch {
      res.status(400).json({
        error: 'Stored authenticator secret could not be unlocked. Reset 2FA or use a recovery code.',
        code: 'SECRET_UNREADABLE',
      });
    }
  }
);

// Verify a single-use recovery backup code
router.post(
  '/verify-backup',
  requireFirebaseAuth,
  totpLimiter,
  (req: AuthedRequest, res: Response): void => {
    const parsed = verifyBackupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid recovery code.' });
      return;
    }

    const user = req.user!;
    const matchIndex = parsed.data.backupCodeHashes.findIndex((storedHash) =>
      verifyBackupCode(parsed.data.backupCode, storedHash)
    );

    if (matchIndex === -1) {
      res.status(401).json({ error: 'Invalid or already-used recovery code.' });
      return;
    }

    const remainingBackupCodeHashes = parsed.data.backupCodeHashes.filter(
      (_, idx) => idx !== matchIndex
    );
    const session = signVaultSession(user.uid, user.email);

    res.json({
      vaultSessionToken: session.token,
      expiresAt: session.expiresAt,
      remainingBackupCodeHashes,
    });
  }
);

// Regenerate backup codes (requires active 2FA session + current TOTP code)
router.post(
  '/regenerate-backups',
  requireFirebaseAuth,
  requireVaultSession,
  totpLimiter,
  (req: AuthedRequest, res: Response): void => {
    const parsed = regenerateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification input.' });
      return;
    }

    const user = req.user!;
    try {
      const secret = unsealSecret(parsed.data.encryptedSecret, parsed.data.salt, user.uid);
      const valid = verifyTotpToken(secret, parsed.data.code, 1);
      if (!valid) {
        res.status(401).json({ error: 'Invalid 6-digit authenticator code.' });
        return;
      }

      const backupCodes = generateBackupCodes(8);
      const backupCodeHashes = backupCodes.map((code) => hashBackupCode(code));

      res.json({ backupCodes, backupCodeHashes });
    } catch {
      res.status(400).json({ error: 'Unable to regenerate recovery codes right now.' });
    }
  }
);

// Check whether the current in-memory vault session is still valid
router.post(
  '/session-check',
  requireFirebaseAuth,
  requireVaultSession,
  (req: AuthedRequest, res: Response): void => {
    res.json({ valid: true, expiresAt: req.vaultSessionExp });
  }
);

export default router;
