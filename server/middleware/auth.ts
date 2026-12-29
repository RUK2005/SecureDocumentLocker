import { Request, Response, NextFunction } from 'express';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { verifyVaultSession } from '../utils/crypto.ts';

const firebaseApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

const adminAuth = getAuth(firebaseApp);

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name: string;
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
  vaultSessionExp?: number;
}

export async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email || decoded.email_verified !== true) {
      res.status(403).json({ error: 'A verified email account is required to access the locker.' });
      return;
    }

    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      name: typeof decoded.name === 'string' && decoded.name ? decoded.name : decoded.email.split('@')[0],
    };
    next();
  } catch {
    res.status(401).json({ error: 'Your sign-in session is invalid or expired. Please sign in again.' });
  }
}

export function requireVaultSession(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const sessionToken = req.header('X-Vault-Session');
  if (!sessionToken) {
    res.status(403).json({
      error: 'Two-factor verification required to unlock your document vault.',
      code: 'TOTP_REQUIRED',
    });
    return;
  }

  const payload = verifyVaultSession(sessionToken);
  if (!payload || payload.uid !== req.user.uid) {
    res.status(403).json({
      error: 'Your two-factor vault session has expired. Please verify with Google Authenticator.',
      code: 'TOTP_EXPIRED',
    });
    return;
  }

  req.vaultSessionExp = payload.exp;
  next();
}
