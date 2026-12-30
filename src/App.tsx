/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { Loader2, AlertCircle, CheckCircle2, Mail, LogOut, X } from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  apiDecryptDocument,
  apiDeleteDocumentBlob,
  apiHealthCheck,
  ApiError,
} from './lib/api';
import {
  deleteDocumentRecord,
  ensureUserProfile,
  fetchActivities,
  fetchDocuments,
  getTotpRecord,
  incrementDocumentDownload,
  logActivity,
} from './lib/vaultService';
import type {
  ActivityLog,
  AppView,
  TotpSecurityRecord,
  UserProfile,
  VaultDocument,
} from './types/locker';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthLanding } from './components/AuthLanding';
import { TotpGate } from './components/TotpGate';
import { AppShell } from './components/AppShell';
import { OverviewView } from './components/OverviewView';
import { UploadView } from './components/UploadView';
import { DocumentsView } from './components/DocumentsView';
import { ProfileView } from './components/ProfileView';
import { DocumentPreviewModal } from './components/DocumentPreviewModal';

interface ToastMessage {
  type: 'success' | 'error';
  text: string;
}

function DocumentLockerApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [totpRecord, setTotpRecord] = useState<TotpSecurityRecord | null>(null);
  const [bootstrappingUser, setBootstrappingUser] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Vault 2FA session held strictly in memory
  const [vaultSessionToken, setVaultSessionToken] = useState<string | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [ephemeralKeyNotice, setEphemeralKeyNotice] = useState(false);

  // Workspace data
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<VaultDocument | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    apiHealthCheck()
      .then((res) => {
        if (res.ephemeralKeyNotice) setEphemeralKeyNotice(true);
      })
      .catch(() => {});
  }, []);

function mapAuthError(err: unknown): string | null {
  const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/unauthorized-domain':
      return 'This website domain is not authorized yet in Firebase Authentication. Add this exact domain under Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/popup-blocked':
      return 'The sign-in popup was blocked by your browser. Please allow pop-ups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication servers. Please check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet in Firebase Authentication. Enable it in Firebase Console → Authentication → Sign-in method, or use Google Sign-In.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Login instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return code
        ? `Sign-in failed (${code}). Please try again.`
        : 'Sign-in could not be completed. Please try again or use Google Sign-In.';
  }
}

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setAuthError(null);
      setUser(nextUser);
      setVaultSessionToken(null);
      setSessionExpiresAt(null);
      setDocuments([]);
      setActivities([]);
      setPreviewDoc(null);

      if (!nextUser) {
        setProfile(null);
        setTotpRecord(null);
        setAuthReady(true);
        return;
      }

      // Hold off loading Firestore until the account has a verified email
      if (!nextUser.email || !nextUser.emailVerified) {
        setProfile(null);
        setTotpRecord(null);
        setBootstrappingUser(false);
        setAuthReady(true);
        return;
      }

      setBootstrappingUser(true);
      try {
        // Create/load profile first so security rules pass parentUserExists()
        const loadedProfile = await ensureUserProfile(nextUser);
        const loadedTotp = await getTotpRecord(nextUser.uid);
        setProfile(loadedProfile);
        setTotpRecord(loadedTotp);
      } catch (err) {
        console.error('Failed to bootstrap user profile:', err);
        const msg = err instanceof Error ? err.message : '';
        setAuthError(
          msg
            ? `Unable to load your locker profile (${msg}).`
            : 'Unable to load your locker profile. Please retry or sign out.'
        );
      } finally {
        setBootstrappingUser(false);
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const refreshVaultData = useCallback(async (uid: string) => {
    setDataLoading(true);
    try {
      const [docs, logs] = await Promise.all([fetchDocuments(uid), fetchActivities(uid)]);
      setDocuments(docs);
      setActivities(logs);
    } catch (err) {
      console.error('Failed to load vault data:', err);
      showToast('error', 'Unable to refresh your encrypted document list.');
    } finally {
      setDataLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!user || !vaultSessionToken) return;
    void refreshVaultData(user.uid);
  }, [user?.uid, vaultSessionToken, refreshVaultData]);

  useEffect(() => {
    if (!sessionExpiresAt || !vaultSessionToken) return;
    const msLeft = sessionExpiresAt - Date.now();
    if (msLeft <= 0) {
      setVaultSessionToken(null);
      setSessionExpiresAt(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setVaultSessionToken(null);
      setSessionExpiresAt(null);
      setPreviewDoc(null);
      showToast('error', 'Your two-factor session expired. Please verify again.');
    }, msLeft);
    return () => window.clearTimeout(timer);
  }, [sessionExpiresAt, vaultSessionToken, showToast]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user && cred.user.email && cred.user.emailVerified) {
        void logActivity(cred.user.uid, {
          action: 'login',
          targetName: cred.user.email || 'Account',
          detail: 'Authenticated with Google account.',
          severity: 'info',
        }).catch(() => {});
      }
    } catch (err: unknown) {
      setAuthError(mapAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignIn = async (params: {
    mode: 'login' | 'register';
    fullName?: string;
    email: string;
    password: string;
  }) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      if (params.mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, params.email, params.password);
        if (params.fullName) {
          await updateProfile(cred.user, { displayName: params.fullName.slice(0, 100) });
        }
        await sendEmailVerification(cred.user);
        showToast('success', 'Verification link sent. Please check your inbox.');
      } else {
        const cred = await signInWithEmailAndPassword(auth, params.email, params.password);
        if (cred.user.email && cred.user.emailVerified) {
          void logActivity(cred.user.uid, {
            action: 'login',
            targetName: cred.user.email,
            detail: 'Authenticated with email and password.',
            severity: 'info',
          }).catch(() => {});
        }
      }
    } catch (err: unknown) {
      setAuthError(mapAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      showToast('success', 'Verification email resent. Check your inbox and spam folder.');
    } catch {
      showToast('error', 'Please wait a moment before requesting another verification email.');
    }
  };

  const handleCheckVerified = async () => {
    if (!user) return;
    setBootstrappingUser(true);
    try {
      await user.reload();
      const refreshed = auth.currentUser;
      if (!refreshed || !refreshed.emailVerified) {
        showToast('error', 'Email not verified yet. Open the link in your inbox and try again.');
        return;
      }
      const [loadedProfile, loadedTotp] = await Promise.all([
        ensureUserProfile(refreshed),
        getTotpRecord(refreshed.uid),
      ]);
      setUser(refreshed);
      setProfile(loadedProfile);
      setTotpRecord(loadedTotp);
      showToast('success', 'Email verified. Complete two-factor verification to unlock your vault.');
    } catch {
      showToast('error', 'Unable to refresh account status. Please try again.');
    } finally {
      setBootstrappingUser(false);
    }
  };

  const handleSignOut = async () => {
    if (user) {
      void logActivity(user.uid, {
        action: 'logout',
        targetName: user.email || 'Account',
        detail: 'Locked vault and signed out.',
        severity: 'info',
      }).catch(() => {});
    }
    setVaultSessionToken(null);
    setSessionExpiresAt(null);
    setPreviewDoc(null);
    await signOut(auth);
  };

  const handleLockVault = () => {
    setVaultSessionToken(null);
    setSessionExpiresAt(null);
    setPreviewDoc(null);
    showToast('success', 'Vault locked. Two-factor code required to unlock.');
  };

  const handleSessionExpired = useCallback(() => {
    setVaultSessionToken(null);
    setSessionExpiresAt(null);
    setPreviewDoc(null);
    showToast('error', 'Your vault session expired. Please enter a fresh 6-digit code.');
  }, [showToast]);

  const handleUploaded = (doc: VaultDocument) => {
    setDocuments((prev) => [doc, ...prev]);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            documentCount: prev.documentCount + 1,
            totalStorageBytes: prev.totalStorageBytes + doc.sizeBytes,
          }
        : prev
    );
    if (user) {
      void fetchActivities(user.uid).then(setActivities).catch(() => {});
    }
    setActiveView('documents');
    showToast('success', `"${doc.originalName}" encrypted and uploaded.`);
  };

  const handleDownload = async (docItem: VaultDocument) => {
    if (!user || !vaultSessionToken) return;
    try {
      const blob = await apiDecryptDocument(user, vaultSessionToken, docItem, 'attachment');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docItem.originalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      await incrementDocumentDownload(user.uid, docItem.id);
      await logActivity(user.uid, {
        action: 'doc_downloaded',
        targetName: docItem.originalName,
        targetId: docItem.id,
        detail: 'Integrity verified and downloaded.',
        severity: 'info',
      });
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === docItem.id ? { ...d, downloadCount: (d.downloadCount || 0) + 1 } : d
        )
      );
      void fetchActivities(user.uid).then(setActivities).catch(() => {});
      showToast('success', `Downloaded "${docItem.originalName}".`);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'TOTP_EXPIRED' || err.code === 'TOTP_REQUIRED')) {
        handleSessionExpired();
        return;
      }
      showToast('error', err instanceof Error ? err.message : 'Unable to download document.');
    }
  };

  const handleDeleteDocument = async (docItem: VaultDocument) => {
    if (!user || !vaultSessionToken || !profile) return;
    try {
      await apiDeleteDocumentBlob(user, vaultSessionToken, docItem.blobId);
      await deleteDocumentRecord(user.uid, docItem.id, docItem.sizeBytes, profile);
      await logActivity(user.uid, {
        action: 'doc_deleted',
        targetName: docItem.originalName,
        targetId: docItem.id,
        detail: 'Permanently removed encrypted file and metadata.',
        severity: 'warning',
      });
      setDocuments((prev) => prev.filter((d) => d.id !== docItem.id));
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              documentCount: Math.max(0, prev.documentCount - 1),
              totalStorageBytes: Math.max(0, prev.totalStorageBytes - docItem.sizeBytes),
            }
          : prev
      );
      if (previewDoc?.id === docItem.id) {
        setPreviewDoc(null);
      }
      void fetchActivities(user.uid).then(setActivities).catch(() => {});
      showToast('success', `"${docItem.originalName}" deleted.`);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'TOTP_EXPIRED' || err.code === 'TOTP_REQUIRED')) {
        handleSessionExpired();
        return;
      }
      showToast('error', err instanceof Error ? err.message : 'Unable to delete document.');
    }
  };

  if (!authReady || bootstrappingUser) {
    return (
      <div className="min-h-screen bg-[#081121] flex items-center justify-center px-6">
        <div className="flex flex-col items-center gap-3 text-sm text-slate-300">
          <Loader2 className="w-6 h-6 animate-spin text-[#22D3EE]" aria-hidden="true" />
          <span>Preparing your secure locker...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthLanding
        onGoogleSignIn={handleGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onPhoneVerified={async () => {
          setAuthError(null);
        }}
        isLoading={signingIn}
        error={authError}
        onClearError={() => setAuthError(null)}
      />
    );
  }

  if (!user.email) {
    return (
      <div className="min-h-screen bg-[#081121] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-[#111C30] border border-[#22314A] rounded-xl p-8 space-y-5 text-center">
          <div className="w-11 h-11 rounded-full bg-[#18253C] border border-[#2B3D5A] flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5 text-amber-400" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-xl font-bold text-white">
              Verified Email Required
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Your phone number ({user.phoneNumber}) was verified, but encrypted document storage
              requires a verified email account. Please sign in with Google or Email.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Return to Sign In
          </button>
        </div>
      </div>
    );
  }

  if (!user.emailVerified) {
    return (
      <div className="min-h-screen bg-[#081121] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-[#111C30] border border-[#22314A] rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-2.5 text-[#22D3EE]">
            <Mail className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="text-xs font-medium">Email Verification</span>
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold text-white">Verify your email</h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              We sent a verification link to{' '}
              <span className="text-slate-200 font-medium">{user.email}</span>. Open it to activate
              your account, then continue below.
            </p>
          </div>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleCheckVerified()}
              className="w-full py-2.5 px-4 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors"
            >
              I&apos;ve Verified — Continue
            </button>
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              className="w-full py-2.5 px-4 text-sm font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors"
            >
              Resend Verification Email
            </button>
          </div>
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-[#22D3EE]"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#081121] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-[#111C30] border border-[#22314A] rounded-xl p-8 space-y-5 text-center">
          <div className="w-11 h-11 rounded-full bg-[#18253C] border border-[#2B3D5A] flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5 text-amber-400" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-xl font-bold text-white">
              Could not load your locker
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed break-words">
              {authError || 'We could not connect to your account database. Please try again.'}
            </p>
          </div>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={async () => {
                setAuthError(null);
                setBootstrappingUser(true);
                try {
                  const loadedProfile = await ensureUserProfile(user);
                  const loadedTotp = await getTotpRecord(user.uid);
                  setProfile(loadedProfile);
                  setTotpRecord(loadedTotp);
                } catch (err) {
                  setAuthError(
                    err instanceof Error
                      ? err.message
                      : 'Still unable to load your locker profile.'
                  );
                } finally {
                  setBootstrappingUser(false);
                }
              }}
              className="w-full py-2.5 px-4 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!vaultSessionToken) {
    return (
      <TotpGate
        user={user}
        totpRecord={totpRecord}
        ephemeralKeyNotice={ephemeralKeyNotice}
        onUnlocked={({ vaultSessionToken: token, expiresAt, updatedRecord }) => {
          if (updatedRecord) setTotpRecord(updatedRecord);
          setVaultSessionToken(token);
          setSessionExpiresAt(expiresAt);
          setProfile((prev) => (prev ? { ...prev, totpEnabled: true } : prev));
        }}
        onRecordCleared={() => {
          setTotpRecord(null);
          setProfile((prev) => (prev ? { ...prev, totpEnabled: false } : prev));
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <>
      <AppShell activeView={activeView} onSelectView={setActiveView}>
        {activeView === 'dashboard' && (
          <OverviewView
            profile={profile}
            documents={documents}
            totpRecord={totpRecord}
            loading={dataLoading}
            onNavigate={setActiveView}
            onPreview={setPreviewDoc}
          />
        )}

        {activeView === 'upload' && (
          <UploadView
            user={user}
            vaultSessionToken={vaultSessionToken}
            onUploaded={handleUploaded}
            onSessionExpired={handleSessionExpired}
          />
        )}

        {activeView === 'documents' && (
          <DocumentsView
            documents={documents}
            loading={dataLoading}
            onGoUpload={() => setActiveView('upload')}
            onPreview={setPreviewDoc}
            onDownload={handleDownload}
            onDelete={handleDeleteDocument}
          />
        )}

        {activeView === 'profile' && (
          <ProfileView
            user={user}
            profile={profile}
            totpRecord={totpRecord}
            activities={activities}
            activitiesLoading={dataLoading}
            vaultSessionToken={vaultSessionToken}
            sessionExpiresAt={sessionExpiresAt}
            ephemeralKeyNotice={ephemeralKeyNotice}
            onUpdatedRecord={setTotpRecord}
            onLockVault={handleLockVault}
            onSignOut={handleSignOut}
          />
        )}
      </AppShell>

      <DocumentPreviewModal
        document={previewDoc}
        onClose={() => setPreviewDoc(null)}
        user={user}
        vaultSessionToken={vaultSessionToken}
        onDownload={handleDownload}
        onSessionExpired={handleSessionExpired}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-sm flex items-start gap-2.5 rounded-lg border px-4 py-3 shadow-2xl text-sm ${
            toast.type === 'success'
              ? 'bg-[#111C30] border-[#22D3EE]/40 text-slate-100'
              : 'bg-[#1E1420] border-red-500/40 text-red-200'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span className="flex-1 leading-snug">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DocumentLockerApp />
    </ErrorBoundary>
  );
}
