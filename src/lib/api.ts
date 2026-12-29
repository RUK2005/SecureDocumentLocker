import type { User } from 'firebase/auth';
import type { DocumentCategory, VaultDocument } from '../types/locker';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const data = (await res.json()) as { error?: string; code?: string };
    return new ApiError(
      data.error || `Request failed (${res.status})`,
      res.status,
      data.code
    );
  } catch {
    return new ApiError(`Request failed (${res.status})`, res.status);
  }
}

async function authHeaders(user: User, vaultSessionToken?: string | null): Promise<HeadersInit> {
  const idToken = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
  };
  if (vaultSessionToken) {
    headers['X-Vault-Session'] = vaultSessionToken;
  }
  return headers;
}

export interface TotpSetupResponse {
  qrCodeDataUrl: string;
  manualKey: string;
  enrollmentToken: string;
}

export interface TotpConfirmResponse {
  vaultSessionToken: string;
  expiresAt: number;
  encryptedSecret: string;
  salt: string;
  backupCodes: string[];
  backupCodeHashes: string[];
}

export interface TotpVerifyResponse {
  vaultSessionToken: string;
  expiresAt: number;
}

export interface BackupVerifyResponse extends TotpVerifyResponse {
  remainingBackupCodeHashes: string[];
}

export interface EncryptedDocumentPayload {
  title: string;
  originalName: string;
  mimeType: string;
  category: DocumentCategory;
  sizeBytes: number;
  encryptedSizeBytes: number;
  blobId: string;
  iv: string;
  authTag: string;
  salt: string;
  sha256: string;
  algorithm: 'AES-256-GCM';
  notes: string;
}

export async function apiTotpSetup(user: User): Promise<TotpSetupResponse> {
  const headers = await authHeaders(user);
  const res = await fetch('/api/totp/setup', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<TotpSetupResponse>;
}

export async function apiTotpConfirm(
  user: User,
  enrollmentToken: string,
  code: string
): Promise<TotpConfirmResponse> {
  const headers = await authHeaders(user);
  const res = await fetch('/api/totp/confirm', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ enrollmentToken, code }),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<TotpConfirmResponse>;
}

export async function apiTotpVerify(
  user: User,
  encryptedSecret: string,
  salt: string,
  code: string
): Promise<TotpVerifyResponse> {
  const headers = await authHeaders(user);
  const res = await fetch('/api/totp/verify', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ encryptedSecret, salt, code }),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<TotpVerifyResponse>;
}

export async function apiVerifyBackupCode(
  user: User,
  backupCodeHashes: string[],
  backupCode: string
): Promise<BackupVerifyResponse> {
  const headers = await authHeaders(user);
  const res = await fetch('/api/totp/verify-backup', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ backupCodeHashes, backupCode }),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<BackupVerifyResponse>;
}

export async function apiRegenerateBackups(
  user: User,
  vaultSessionToken: string,
  encryptedSecret: string,
  salt: string,
  code: string
): Promise<{ backupCodes: string[]; backupCodeHashes: string[] }> {
  const headers = await authHeaders(user, vaultSessionToken);
  const res = await fetch('/api/totp/regenerate-backups', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ encryptedSecret, salt, code }),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<{ backupCodes: string[]; backupCodeHashes: string[] }>;
}

export async function apiEncryptDocument(
  user: User,
  vaultSessionToken: string,
  file: File,
  title: string,
  category: DocumentCategory,
  notes: string
): Promise<EncryptedDocumentPayload> {
  const headers = await authHeaders(user, vaultSessionToken);
  const formData = new FormData();
  formData.append('file', file);
  formData.append('title', title);
  formData.append('category', category);
  formData.append('notes', notes);

  const res = await fetch('/api/documents/encrypt', {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<EncryptedDocumentPayload>;
}

export async function apiDecryptDocument(
  user: User,
  vaultSessionToken: string,
  doc: VaultDocument,
  disposition: 'inline' | 'attachment'
): Promise<Blob> {
  const headers = await authHeaders(user, vaultSessionToken);
  const res = await fetch('/api/documents/decrypt', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      blobId: doc.blobId,
      iv: doc.iv,
      authTag: doc.authTag,
      salt: doc.salt,
      sha256: doc.sha256,
      mimeType: doc.mimeType,
      originalName: doc.originalName,
      disposition,
    }),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.blob();
}

export async function apiDeleteDocumentBlob(
  user: User,
  vaultSessionToken: string,
  blobId: string
): Promise<void> {
  const headers = await authHeaders(user, vaultSessionToken);
  const res = await fetch(`/api/documents/${encodeURIComponent(blobId)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw await parseErrorResponse(res);
}

export async function apiHealthCheck(): Promise<{
  status: string;
  ephemeralKeyNotice?: boolean;
}> {
  const res = await fetch('/api/health');
  if (!res.ok) return { status: 'error' };
  return res.json() as Promise<{ status: string; ephemeralKeyNotice?: boolean }>;
}
