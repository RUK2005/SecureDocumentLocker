import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreError';
import type { EncryptedDocumentPayload } from './api';
import type {
  ActivityAction,
  ActivityLog,
  ActivitySeverity,
  DocumentCategory,
  TotpSecurityRecord,
  UserProfile,
  VaultDocument,
} from '../types/locker';

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Vault Owner').slice(0, 100);
  const photoURL = user.photoURL && user.photoURL.startsWith('https://') ? user.photoURL.slice(0, 500) : '';

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: user.uid,
        displayName,
        email: user.email || '',
        photoURL,
        totpEnabled: false,
        documentCount: 0,
        totalStorageBytes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      const created = await getDoc(ref);
      return created.data() as UserProfile;
    }

    const existing = snap.data() as UserProfile;
    if (existing.displayName !== displayName || (existing.photoURL || '') !== photoURL) {
      await updateDoc(ref, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
      return { ...existing, displayName, photoURL };
    }
    return existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function getTotpRecord(uid: string): Promise<TotpSecurityRecord | null> {
  const path = `users/${uid}/security/totp`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'security', 'totp'));
    if (!snap.exists()) return null;
    return snap.data() as TotpSecurityRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveTotpEnrollment(
  uid: string,
  params: {
    encryptedSecret: string;
    salt: string;
    backupCodeHashes: string[];
  },
  isReset: boolean
): Promise<void> {
  const securityPath = `users/${uid}/security/totp`;
  try {
    const batch = writeBatch(db);
    const totpRef = doc(db, 'users', uid, 'security', 'totp');
    const userRef = doc(db, 'users', uid);

    if (isReset) {
      batch.update(totpRef, {
        encryptedSecret: params.encryptedSecret,
        salt: params.salt,
        enabled: true,
        backupCodeHashes: params.backupCodeHashes,
        lastVerifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(totpRef, {
        ownerId: uid,
        encryptedSecret: params.encryptedSecret,
        salt: params.salt,
        enabled: true,
        backupCodeHashes: params.backupCodeHashes,
        lastVerifiedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(userRef, {
      totpEnabled: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, securityPath);
  }
}

export async function markTotpVerified(
  uid: string,
  remainingBackupCodeHashes?: string[]
): Promise<void> {
  const securityPath = `users/${uid}/security/totp`;
  try {
    const totpRef = doc(db, 'users', uid, 'security', 'totp');
    if (remainingBackupCodeHashes) {
      await updateDoc(totpRef, {
        backupCodeHashes: remainingBackupCodeHashes,
        lastVerifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(totpRef, {
        lastVerifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, securityPath);
  }
}

export async function clearTotpRecord(uid: string): Promise<void> {
  const securityPath = `users/${uid}/security/totp`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'security', 'totp'));
    batch.update(doc(db, 'users', uid), {
      totpEnabled: false,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, securityPath);
  }
}

export async function fetchDocuments(uid: string): Promise<VaultDocument[]> {
  const colPath = `users/${uid}/documents`;
  try {
    const q = query(
      collection(db, 'users', uid, 'documents'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<VaultDocument, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createDocumentRecord(
  uid: string,
  payload: EncryptedDocumentPayload
): Promise<VaultDocument> {
  const colPath = `users/${uid}/documents`;
  const docRef = doc(collection(db, 'users', uid, 'documents'));
  const userRef = doc(db, 'users', uid);

  try {
    const batch = writeBatch(db);
    batch.set(docRef, {
      ownerId: uid,
      title: payload.title.slice(0, 120),
      originalName: payload.originalName.slice(0, 180),
      mimeType: payload.mimeType.slice(0, 120),
      category: payload.category,
      sizeBytes: payload.sizeBytes,
      encryptedSizeBytes: payload.encryptedSizeBytes,
      blobId: payload.blobId,
      iv: payload.iv,
      authTag: payload.authTag,
      salt: payload.salt,
      sha256: payload.sha256,
      algorithm: 'AES-256-GCM',
      notes: (payload.notes || '').slice(0, 500),
      downloadCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(userRef, {
      documentCount: increment(1),
      totalStorageBytes: increment(payload.sizeBytes),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const snap = await getDoc(docRef);
    return {
      id: snap.id,
      ...(snap.data() as Omit<VaultDocument, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${docRef.id}`);
  }
}

export async function updateDocumentDetails(
  uid: string,
  docId: string,
  updates: { title: string; category: DocumentCategory; notes: string }
): Promise<void> {
  const docPath = `users/${uid}/documents/${docId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', docId), {
      title: updates.title.trim().slice(0, 120),
      category: updates.category,
      notes: updates.notes.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function incrementDocumentDownload(uid: string, docId: string): Promise<void> {
  const docPath = `users/${uid}/documents/${docId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', docId), {
      downloadCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteDocumentRecord(
  uid: string,
  docId: string,
  sizeBytes: number,
  currentProfile: UserProfile
): Promise<void> {
  const docPath = `users/${uid}/documents/${docId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'documents', docId));
    batch.update(doc(db, 'users', uid), {
      documentCount: Math.max(0, (currentProfile.documentCount || 0) - 1),
      totalStorageBytes: Math.max(0, (currentProfile.totalStorageBytes || 0) - sizeBytes),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function fetchActivities(uid: string): Promise<ActivityLog[]> {
  const colPath = `users/${uid}/activities`;
  try {
    const q = query(
      collection(db, 'users', uid, 'activities'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ActivityLog, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function logActivity(
  uid: string,
  entry: {
    action: ActivityAction;
    targetName?: string;
    targetId?: string;
    detail?: string;
    severity?: ActivitySeverity;
  }
): Promise<void> {
  const colPath = `users/${uid}/activities`;
  const ref = doc(collection(db, 'users', uid, 'activities'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      action: entry.action,
      targetName: (entry.targetName || '').slice(0, 180),
      targetId: (entry.targetId || '').slice(0, 128),
      detail: (entry.detail || '').slice(0, 240),
      severity: entry.severity || 'info',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${ref.id}`);
  }
}
