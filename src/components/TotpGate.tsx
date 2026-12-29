import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  Download,
  AlertCircle,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import {
  apiTotpConfirm,
  apiTotpSetup,
  apiTotpVerify,
  apiVerifyBackupCode,
  ApiError,
} from '../lib/api';
import {
  clearTotpRecord,
  logActivity,
  markTotpVerified,
  saveTotpEnrollment,
} from '../lib/vaultService';
import type { TotpSecurityRecord } from '../types/locker';
import { OtpInput } from './OtpInput';

interface TotpGateProps {
  user: User;
  totpRecord: TotpSecurityRecord | null;
  ephemeralKeyNotice?: boolean;
  onUnlocked: (params: {
    vaultSessionToken: string;
    expiresAt: number;
    updatedRecord?: TotpSecurityRecord;
  }) => void;
  onRecordCleared: () => void;
  onSignOut: () => Promise<void>;
}

export function TotpGate({
  user,
  totpRecord,
  ephemeralKeyNotice = false,
  onUnlocked,
  onRecordCleared,
  onSignOut,
}: TotpGateProps) {
  const isEnrolled = Boolean(
    totpRecord?.enabled && totpRecord?.encryptedSecret && totpRecord?.salt
  );
  const setupRequestedForUidRef = useRef<string | null>(null);

  // Setup state
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [manualKey, setManualKey] = useState<string>('');
  const [enrollmentToken, setEnrollmentToken] = useState<string>('');
  const [setupLoading, setSetupLoading] = useState<boolean>(false);
  const [setupFailed, setSetupFailed] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);

  // Verification state
  const [otpCode, setOtpCode] = useState<string>('');
  const [backupCode, setBackupCode] = useState<string>('');
  const [useBackupMode, setUseBackupMode] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [secretUnreadable, setSecretUnreadable] = useState<boolean>(false);

  // Post-enrollment backup codes view
  const [pendingUnlock, setPendingUnlock] = useState<{
    vaultSessionToken: string;
    expiresAt: number;
    backupCodes: string[];
    updatedRecord: TotpSecurityRecord;
  } | null>(null);
  const [copiedBackups, setCopiedBackups] = useState<boolean>(false);
  const [ackBackups, setAckBackups] = useState<boolean>(false);

  const loadSetup = async () => {
    setSetupLoading(true);
    setSetupFailed(false);
    setError(null);
    try {
      const res = await apiTotpSetup(user);
      setQrCodeDataUrl(res.qrCodeDataUrl);
      setManualKey(res.manualKey);
      setEnrollmentToken(res.enrollmentToken);
    } catch (err) {
      setSetupFailed(true);
      setError(err instanceof Error ? err.message : 'Unable to start authenticator setup.');
    } finally {
      setSetupLoading(false);
    }
  };

  useEffect(() => {
    if (isEnrolled || pendingUnlock) return;
    if (setupRequestedForUidRef.current === user.uid) return;
    setupRequestedForUidRef.current = user.uid;
    void loadSetup();
  }, [isEnrolled, pendingUnlock, user.uid]);

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.length !== 6) {
      setError('Enter the 6-digit code shown in Google Authenticator.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiTotpConfirm(user, enrollmentToken, otpCode);
      await saveTotpEnrollment(
        user.uid,
        {
          encryptedSecret: res.encryptedSecret,
          salt: res.salt,
          backupCodeHashes: res.backupCodeHashes,
        },
        false
      );
      await logActivity(user.uid, {
        action: 'totp_enabled',
        targetName: 'Google Authenticator',
        detail: 'Two-factor authentication configured with recovery codes.',
        severity: 'success',
      });

      setPendingUnlock({
        vaultSessionToken: res.vaultSessionToken,
        expiresAt: res.expiresAt,
        backupCodes: res.backupCodes,
        updatedRecord: {
          ownerId: user.uid,
          encryptedSecret: res.encryptedSecret,
          salt: res.salt,
          enabled: true,
          backupCodeHashes: res.backupCodeHashes,
          lastVerifiedAt: null,
          createdAt: null,
          updatedAt: null,
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify the 6-digit code.');
      setOtpCode('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpRecord) return;

    setSubmitting(true);
    setError(null);
    setSecretUnreadable(false);

    try {
      if (useBackupMode) {
        if (!backupCode.trim()) {
          setError('Enter one of your unused recovery codes.');
          setSubmitting(false);
          return;
        }
        const res = await apiVerifyBackupCode(
          user,
          totpRecord.backupCodeHashes,
          backupCode.trim()
        );
        await markTotpVerified(user.uid, res.remainingBackupCodeHashes);
        await logActivity(user.uid, {
          action: 'backup_code_used',
          targetName: 'Recovery code',
          detail: `Vault unlocked using a single-use recovery code (${res.remainingBackupCodeHashes.length} remaining).`,
          severity: 'warning',
        });
        onUnlocked({
          vaultSessionToken: res.vaultSessionToken,
          expiresAt: res.expiresAt,
          updatedRecord: {
            ...totpRecord,
            backupCodeHashes: res.remainingBackupCodeHashes,
          },
        });
      } else {
        if (otpCode.length !== 6) {
          setError('Enter the 6-digit code shown in Google Authenticator.');
          setSubmitting(false);
          return;
        }
        const res = await apiTotpVerify(
          user,
          totpRecord.encryptedSecret,
          totpRecord.salt,
          otpCode
        );
        await markTotpVerified(user.uid);
        await logActivity(user.uid, {
          action: 'totp_verified',
          targetName: 'Google Authenticator',
          detail: 'Two-factor verification succeeded and unlocked the vault session.',
          severity: 'success',
        });
        onUnlocked({
          vaultSessionToken: res.vaultSessionToken,
          expiresAt: res.expiresAt,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SECRET_UNREADABLE') {
        setSecretUnreadable(true);
        setError(
          ephemeralKeyNotice
            ? 'Your saved authenticator key could not be decrypted because the server encryption key changed on restart. Set a permanent VAULT_ENCRYPTION_KEY in Settings → Secrets before re-enrolling so your QR code works permanently.'
            : err.message
        );
      } else {
        setError(err instanceof Error ? err.message : 'Verification failed.');
      }
      await logActivity(user.uid, {
        action: 'totp_failed',
        targetName: useBackupMode ? 'Recovery code' : 'Google Authenticator',
        detail: 'Failed two-factor verification attempt.',
        severity: 'danger',
      }).catch(() => {});
      setOtpCode('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetUnreadable = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await clearTotpRecord(user.uid);
      await logActivity(user.uid, {
        action: 'totp_reset',
        targetName: 'Google Authenticator',
        detail: 'Authenticator record cleared to re-enroll after encryption key change.',
        severity: 'warning',
      });
      setSecretUnreadable(false);
      setOtpCode('');
      setupRequestedForUidRef.current = null;
      onRecordCleared();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset authenticator.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = async (text: string, setFlag: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      setTimeout(() => setFlag(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const downloadBackups = (codes: string[]) => {
    const body = [
      'Secure Personal Document Locker — One-Time Recovery Codes',
      `Account: ${user.email || ''}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      'Each code can be used once if you lose access to Google Authenticator:',
      ...codes,
      '',
      'Store this file somewhere offline and secure.',
    ].join('\n');
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'document-locker-recovery-codes.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (pendingUnlock) {
    const codesText = pendingUnlock.backupCodes.join('\n');
    return (
      <div className="min-h-screen bg-[#081121] flex flex-col justify-center items-center px-4 py-12">
        <div className="w-full max-w-md bg-[#111C30] border border-[#22314A] rounded-xl p-8">
          <div className="flex items-center gap-2 text-emerald-400 mb-3">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            <span className="text-xs font-medium">Authenticator Active</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#22D3EE] mb-2">
            Save recovery codes
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed mb-6">
            Each code unlocks your vault once if you lose access to Google Authenticator. These
            codes will not be shown again.
          </p>

          <div className="grid grid-cols-2 gap-2.5 p-4 bg-[#0B1526] border border-[#22314A] rounded-lg mb-5">
            {pendingUnlock.backupCodes.map((code) => (
              <div
                key={code}
                className="font-mono text-sm font-medium text-slate-100 tabular-nums text-center py-1.5 bg-[#18253C] border border-[#2B3D5A] rounded"
              >
                {code}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 mb-6">
            <button
              type="button"
              onClick={() => void copyText(codesText, setCopiedBackups)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors whitespace-nowrap"
            >
              {copiedBackups ? (
                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4" aria-hidden="true" />
              )}
              {copiedBackups ? 'Copied' : 'Copy codes'}
            </button>
            <button
              type="button"
              onClick={() => downloadBackups(pendingUnlock.backupCodes)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Download .txt
            </button>
          </div>

          <label className="flex items-start gap-2.5 text-sm text-slate-300 mb-6 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ackBackups}
              onChange={(e) => setAckBackups(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#2B3D5A] bg-[#18253C] text-[#22D3EE] focus:ring-[#22D3EE]"
            />
            <span>I have saved these recovery codes in a safe place.</span>
          </label>

          <button
            type="button"
            disabled={!ackBackups}
            onClick={() =>
              onUnlocked({
                vaultSessionToken: pendingUnlock.vaultSessionToken,
                expiresAt: pendingUnlock.expiresAt,
                updatedRecord: pendingUnlock.updatedRecord,
              })
            }
            className="w-full py-2.5 px-4 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors disabled:opacity-45"
          >
            Enter Document Locker
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#081121] flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-[430px] bg-[#111C30] border border-[#22314A] rounded-xl p-8">
        <div className="flex items-center justify-between gap-4 mb-6 pb-4 border-b border-[#22314A]">
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Signed in as</p>
            <p className="text-sm font-medium text-slate-100 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-[#22D3EE] transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>

        {!isEnrolled ? (
          <>
            <div className="mb-6">
              <div className="flex items-center gap-2 text-emerald-400 mb-2">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span className="text-xs font-medium">One-Time Setup</span>
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#22D3EE] mb-1.5">
                Setup Authenticator
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                Scan this QR code once in Google Authenticator. On every future login, you will
                only enter the 6-digit code from this same entry.
              </p>
            </div>

            {ephemeralKeyNotice && (
              <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
                <span>
                  Set a permanent 64-character hex{' '}
                  <code className="font-mono text-amber-100">VAULT_ENCRYPTION_KEY</code> in
                  Settings → Secrets before pairing so this QR code continues working across server
                  restarts.
                </span>
              </div>
            )}

            {setupLoading ? (
              <div className="py-12 flex flex-col items-center gap-3 text-sm text-slate-400">
                <RefreshCw className="w-5 h-5 animate-spin text-[#22D3EE]" aria-hidden="true" />
                <span>Generating authenticator key...</span>
              </div>
            ) : (
              <form onSubmit={handleConfirmSetup} className="space-y-5">
                {qrCodeDataUrl && (
                  <div className="flex flex-col items-center py-4 bg-[#0B1526] border border-[#22314A] rounded-lg">
                    <img
                      src={qrCodeDataUrl}
                      alt="Google Authenticator setup QR code"
                      className="w-44 h-44 rounded bg-white p-1.5"
                    />
                    <div className="mt-3 px-4 w-full flex flex-col items-center">
                      <span className="text-xs text-slate-400 mb-1.5">Or enter key manually</span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(manualKey.replace(/\s+/g, ''), setCopiedKey)
                        }
                        className="inline-flex items-center gap-2 font-mono text-xs font-medium text-slate-100 bg-[#18253C] border border-[#2B3D5A] rounded px-2.5 py-1.5 hover:border-[#22D3EE] transition-colors"
                      >
                        <span className="tracking-wider">{manualKey}</span>
                        {copiedKey ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="setup-otp-0"
                    className="block text-sm font-medium text-slate-200 mb-2"
                  >
                    Enter 6-digit code
                  </label>
                  <OtpInput
                    idPrefix="setup-otp"
                    value={otpCode}
                    onChange={setOtpCode}
                    disabled={submitting}
                    autoFocus
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-sm text-red-300"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || otpCode.length !== 6 || !enrollmentToken}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Verifying...' : 'Activate Two-Factor'}
                </button>

                {(setupFailed || (error && error.toLowerCase().includes('expired'))) && (
                  <button
                    type="button"
                    onClick={() => void loadSetup()}
                    disabled={setupLoading || submitting}
                    className="w-full py-2 px-4 text-xs font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors"
                  >
                    Generate new QR code
                  </button>
                )}
              </form>
            )}
          </>
        ) : (
          <>
            <div className="mb-6">
              <div className="flex items-center gap-2 text-[#22D3EE] mb-2">
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span className="text-xs font-medium">Two-Factor Verification</span>
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#22D3EE] mb-1.5">
                {useBackupMode ? 'Recovery Code' : 'Verify OTP'}
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                {useBackupMode
                  ? 'Enter one of the 8-character recovery codes saved during setup.'
                  : 'Enter the 6-digit code from Google Authenticator to unlock your locker.'}
              </p>
            </div>

            <form onSubmit={handleVerifyExisting} className="space-y-5">
              {useBackupMode ? (
                <div>
                  <label
                    htmlFor="backup-code-input"
                    className="block text-sm font-medium text-slate-200 mb-2"
                  >
                    Recovery code
                  </label>
                  <input
                    id="backup-code-input"
                    type="text"
                    value={backupCode}
                    onChange={(e) => setBackupCode(e.target.value.toUpperCase())}
                    placeholder="XXXX-XXXX"
                    autoFocus
                    disabled={submitting}
                    className="w-full rounded-lg border border-[#2B3D5A] bg-[#18253C] px-3.5 py-2.5 font-mono text-sm tracking-wider text-slate-100 placeholder:text-slate-500 focus:border-[#22D3EE] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]/25"
                  />
                  <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
                    {totpRecord?.backupCodeHashes.length ?? 0} unused recovery codes remaining
                  </p>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="verify-otp-0"
                    className="block text-sm font-medium text-slate-200 mb-2"
                  >
                    6-digit verification code
                  </label>
                  <OtpInput
                    idPrefix="verify-otp"
                    value={otpCode}
                    onChange={setOtpCode}
                    disabled={submitting}
                    autoFocus
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-sm text-red-300"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  submitting || (useBackupMode ? backupCode.trim().length < 6 : otpCode.length !== 6)
                }
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors disabled:opacity-50"
              >
                {submitting ? 'Verifying...' : 'Unlock Vault'}
              </button>

              {secretUnreadable && (
                <button
                  type="button"
                  onClick={() => void handleResetUnreadable()}
                  disabled={submitting}
                  className="w-full py-2 px-4 text-xs font-medium text-red-300 bg-red-500/10 border border-red-500/35 rounded-lg hover:bg-red-500/20 transition-colors"
                >
                  Reset Authenticator & Re-enroll
                </button>
              )}

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setUseBackupMode((prev) => !prev);
                    setError(null);
                  }}
                  className="text-xs font-medium text-[#22D3EE] hover:text-[#67E8F9] transition-colors"
                >
                  {useBackupMode
                    ? 'Use Google Authenticator code instead'
                    : 'Use a recovery code instead'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
