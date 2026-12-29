import crypto from 'crypto';

const MASTER_KEY_HEX = process.env.VAULT_ENCRYPTION_KEY?.trim();
let masterKey: Buffer;
export let isUsingEphemeralKey = false;

if (MASTER_KEY_HEX && /^[0-9a-fA-F]{64}$/.test(MASTER_KEY_HEX)) {
  masterKey = Buffer.from(MASTER_KEY_HEX, 'hex');
} else {
  masterKey = crypto.randomBytes(32);
  isUsingEphemeralKey = true;
  console.warn(
    '[Security Notice] VAULT_ENCRYPTION_KEY is not configured as a 64-char hex key. ' +
      'Using an in-memory key for this process. Set VAULT_ENCRYPTION_KEY in environment secrets so encrypted records persist across restarts.'
  );
}

const SESSION_SECRET_ENV = process.env.SESSION_SECRET?.trim();
const sessionSigningKey: Buffer =
  SESSION_SECRET_ENV && SESSION_SECRET_ENV.length >= 32
    ? crypto.createHash('sha256').update(SESSION_SECRET_ENV).digest()
    : crypto.randomBytes(32);

function deriveKey(salt: Buffer, info: string): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', masterKey, salt, Buffer.from(info, 'utf8'), 32));
}

export interface EncryptedEnvelope {
  ciphertext: Buffer;
  iv: string;
  authTag: string;
  salt: string;
  sha256: string;
  encryptedSizeBytes: number;
}

export function encryptBuffer(plaintext: Buffer, uid: string, context: string): EncryptedEnvelope {
  const salt = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(salt, `vault-doc:${uid}:${context}`);
  const aad = Buffer.from(`${uid}:${context}`, 'utf8');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);

  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const sha256 = crypto.createHash('sha256').update(plaintext).digest('hex');

  return {
    ciphertext: encrypted,
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    salt: salt.toString('base64'),
    sha256,
    encryptedSizeBytes: encrypted.length,
  };
}

export function decryptBuffer(
  ciphertext: Buffer,
  ivB64: string,
  authTagB64: string,
  saltB64: string,
  uid: string,
  context: string
): Buffer {
  const salt = Buffer.from(saltB64, 'base64');
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(authTagB64, 'base64');
  const key = deriveKey(salt, `vault-doc:${uid}:${context}`);
  const aad = Buffer.from(`${uid}:${context}`, 'utf8');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function sealSecret(secret: string, uid: string): { encryptedSecret: string; salt: string } {
  const salt = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(salt, `vault-totp:${uid}`);
  const aad = Buffer.from(`totp:${uid}`, 'utf8');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);

  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedSecret: `${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`,
    salt: salt.toString('base64'),
  };
}

export function unsealSecret(encryptedSecret: string, saltB64: string, uid: string): string {
  const parts = encryptedSecret.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid sealed secret format.');
  }
  const [ivB64, authTagB64, cipherB64] = parts;
  const salt = Buffer.from(saltB64, 'base64');
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(authTagB64, 'base64');
  const ciphertext = Buffer.from(cipherB64, 'base64');

  const key = deriveKey(salt, `vault-totp:${uid}`);
  const aad = Buffer.from(`totp:${uid}`, 'utf8');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function signPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSigningKey).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedPayload<T>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', sessionSigningKey)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export interface VaultSessionPayload {
  type: 'vault_session';
  uid: string;
  email: string;
  iat: number;
  exp: number;
}

const VAULT_SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

export function signVaultSession(uid: string, email: string): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + VAULT_SESSION_TTL_MS;
  const payload: VaultSessionPayload = {
    type: 'vault_session',
    uid,
    email,
    iat: now,
    exp: expiresAt,
  };
  return { token: signPayload(payload), expiresAt };
}

export function verifyVaultSession(token: string): VaultSessionPayload | null {
  const payload = verifySignedPayload<VaultSessionPayload>(token);
  if (!payload || payload.type !== 'vault_session') return null;
  if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
  if (typeof payload.uid !== 'string' || !payload.uid) return null;
  return payload;
}

export interface EnrollmentTokenPayload {
  type: 'totp_enroll';
  uid: string;
  encryptedSecret: string;
  salt: string;
  exp: number;
}

const ENROLLMENT_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function signEnrollmentToken(
  uid: string,
  encryptedSecret: string,
  salt: string
): string {
  const payload: EnrollmentTokenPayload = {
    type: 'totp_enroll',
    uid,
    encryptedSecret,
    salt,
    exp: Date.now() + ENROLLMENT_TTL_MS,
  };
  return signPayload(payload);
}

export function verifyEnrollmentToken(token: string): EnrollmentTokenPayload | null {
  const payload = verifySignedPayload<EnrollmentTokenPayload>(token);
  if (!payload || payload.type !== 'totp_enroll') return null;
  if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
  return payload;
}

export function generateBackupCodes(count = 8): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let chars = '';
    for (let j = 0; j < 8; j++) {
      chars += alphabet[bytes[j] % alphabet.length];
    }
    codes.push(`${chars.slice(0, 4)}-${chars.slice(4)}`);
  }
  return codes;
}

export function hashBackupCode(code: string): string {
  const normalized = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(normalized, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyBackupCode(code: string, storedHash: string): boolean {
  const normalized = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(normalized, salt, 32);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
