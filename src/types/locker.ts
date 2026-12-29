import type { Timestamp } from 'firebase/firestore';

export type DocumentCategory =
  | 'identity'
  | 'financial'
  | 'legal'
  | 'medical'
  | 'education'
  | 'other';

export type ActivityAction =
  | 'login'
  | 'logout'
  | 'totp_enabled'
  | 'totp_verified'
  | 'totp_failed'
  | 'totp_reset'
  | 'doc_uploaded'
  | 'doc_viewed'
  | 'doc_downloaded'
  | 'doc_deleted'
  | 'doc_updated'
  | 'backup_code_used';

export type ActivitySeverity = 'info' | 'success' | 'warning' | 'danger';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  totpEnabled: boolean;
  documentCount: number;
  totalStorageBytes: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TotpSecurityRecord {
  ownerId: string;
  encryptedSecret: string;
  salt: string;
  enabled: boolean;
  backupCodeHashes: string[];
  lastVerifiedAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface VaultDocument {
  id: string;
  ownerId: string;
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
  downloadCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ActivityLog {
  id: string;
  ownerId: string;
  action: ActivityAction;
  targetName: string;
  targetId: string;
  detail: string;
  severity: ActivitySeverity;
  createdAt: Timestamp | null;
}

export type AppView = 'dashboard' | 'upload' | 'documents' | 'profile';

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  identity: 'Identity',
  financial: 'Financial',
  legal: 'Legal',
  medical: 'Medical',
  education: 'Education',
  other: 'Other',
};

export const ACTION_LABELS: Record<ActivityAction, string> = {
  login: 'Signed in',
  logout: 'Signed out',
  totp_enabled: 'Authenticator enabled',
  totp_verified: '2FA verified',
  totp_failed: '2FA check failed',
  totp_reset: 'Authenticator reset',
  doc_uploaded: 'Document uploaded',
  doc_viewed: 'Document previewed',
  doc_downloaded: 'Document downloaded',
  doc_deleted: 'Document deleted',
  doc_updated: 'Details updated',
  backup_code_used: 'Recovery code used',
};
