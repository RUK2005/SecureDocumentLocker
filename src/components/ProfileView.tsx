import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ShieldCheck,
  Lock,
  LogOut,
  Copy,
  Check,
  Download,
  AlertCircle,
  KeyRound,
} from 'lucide-react';
import { apiRegenerateBackups } from '../lib/api';
import { exportActivitiesCsv, formatDateTime } from '../lib/format';
import { logActivity, markTotpVerified } from '../lib/vaultService';
import {
  ACTION_LABELS,
  type ActivityLog,
  type TotpSecurityRecord,
  type UserProfile,
} from '../types/locker';
import { OtpInput } from './OtpInput';

interface ProfileViewProps {
  user: User;
  profile: UserProfile;
  totpRecord: TotpSecurityRecord | null;
  activities: ActivityLog[];
  activitiesLoading: boolean;
  vaultSessionToken: string;
  sessionExpiresAt: number | null;
  ephemeralKeyNotice: boolean;
  onUpdatedRecord: (record: TotpSecurityRecord) => void;
  onLockVault: () => void;
  onSignOut: () => Promise<void>;
}

export function ProfileView({
  user,
  profile,
  totpRecord,
  activities,
  activitiesLoading,
  vaultSessionToken,
  sessionExpiresAt,
  ephemeralKeyNotice,
  onUpdatedRecord,
  onLockVault,
  onSignOut,
}: ProfileViewProps) {
  const [showRegenForm, setShowRegenForm] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  const initials = profile.displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const handleRegenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpRecord || otpCode.length !== 6) return;

    setLoading(true);
    setError(null);
    try {
      const res = await apiRegenerateBackups(
        user,
        vaultSessionToken,
        totpRecord.encryptedSecret,
        totpRecord.salt,
        otpCode
      );
      await markTotpVerified(user.uid, res.backupCodeHashes);
      await logActivity(user.uid, {
        action: 'totp_verified',
        targetName: 'Recovery codes',
        detail: 'Generated 8 fresh single-use recovery codes.',
        severity: 'warning',
      });
      onUpdatedRecord({
        ...totpRecord,
        backupCodeHashes: res.backupCodeHashes,
      });
      setNewCodes(res.backupCodes);
      setOtpCode('');
      setShowRegenForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to regenerate recovery codes.');
      setOtpCode('');
    } finally {
      setLoading(false);
    }
  };

  const copyCodes = async () => {
    if (!newCodes) return;
    try {
      await navigator.clipboard.writeText(newCodes.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const downloadCodes = () => {
    if (!newCodes) return;
    const text = [
      'Secure Personal Document Locker — Replacement Recovery Codes',
      `Account: ${user.email || ''}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...newCodes,
      '',
      'Previous recovery codes are now invalid.',
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'document-locker-recovery-codes.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const sessionExpiryText = sessionExpiresAt
    ? new Intl.DateTimeFormat('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        month: 'short',
        day: 'numeric',
      }).format(new Date(sessionExpiresAt))
    : 'Active';

  return (
    <div className="space-y-8">
      <h1 className="font-display text-2xl font-bold tracking-tight text-white">Profile</h1>

      {ephemeralKeyNotice && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-sm text-amber-200 leading-relaxed">
            <p className="font-medium">Encryption key configuration recommended</p>
            <p className="text-xs text-amber-200/80 mt-1">
              Set a persistent 64-character hex <code className="font-mono">VAULT_ENCRYPTION_KEY</code> in
              server environment secrets so encrypted files and authenticator records stay
              decryptable across restarts.
            </p>
          </div>
        </div>
      )}

      {/* Account Card */}
      <section className="bg-[#111C30] border border-[#22314A] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          {profile.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-[#2B3D5A] shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-[#22D3EE] text-[#06131F] text-base font-bold flex items-center justify-center shrink-0">
              {initials || 'VL'}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold text-white truncate">
              {profile.displayName}
            </p>
            <p className="text-sm text-slate-400 truncate">{profile.email}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onLockVault}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-100 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors whitespace-nowrap"
          >
            <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
            Lock Vault
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#EF4444] rounded-lg hover:bg-[#DC2626] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            Logout
          </button>
        </div>
      </section>

      {/* Two-Factor Authentication Card */}
      <section className="bg-[#111C30] border border-[#22314A] rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#22314A]">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 mb-1">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span className="text-xs font-medium">
                {totpRecord?.enabled ? 'Protected' : 'Not configured'}
              </span>
            </div>
            <h2 className="font-display text-base font-semibold text-[#22D3EE]">
              Google Authenticator (2FA)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              One-time QR setup paired to your account — reuse the same authenticator entry on every login.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-sm">
          <div>
            <dt className="text-xs text-slate-400">Session valid until</dt>
            <dd className="font-mono text-xs text-slate-100 tabular-nums mt-1">
              {sessionExpiryText}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Last verified</dt>
            <dd className="font-mono text-xs text-slate-100 tabular-nums mt-1">
              {formatDateTime(totpRecord?.lastVerifiedAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Recovery codes left</dt>
            <dd className="font-mono text-xs text-slate-100 tabular-nums mt-1">
              {totpRecord?.backupCodeHashes.length ?? 0} of 8
            </dd>
          </div>
        </dl>

        <div className="pt-3 border-t border-[#22314A]">
          {!showRegenForm && !newCodes && (
            <button
              type="button"
              onClick={() => {
                setShowRegenForm(true);
                setError(null);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-100 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              Regenerate Recovery Codes
            </button>
          )}

          {showRegenForm && (
            <form onSubmit={handleRegenerate} className="max-w-sm space-y-4">
              <p className="text-xs text-slate-400">
                Enter your current 6-digit code to create 8 new recovery codes.
              </p>
              <OtpInput
                idPrefix="profile-regen-otp"
                value={otpCode}
                onChange={setOtpCode}
                disabled={loading}
                autoFocus
              />
              {error && (
                <p role="alert" className="text-xs text-red-400">
                  {error}
                </p>
              )}
              <div className="flex gap-2.5">
                <button
                  type="submit"
                  disabled={loading || otpCode.length !== 6}
                  className="px-4 py-2 text-xs font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] disabled:opacity-50"
                >
                  {loading ? 'Generating...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRegenForm(false);
                    setOtpCode('');
                    setError(null);
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {newCodes && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-lg">
                {newCodes.map((code) => (
                  <div
                    key={code}
                    className="font-mono text-xs text-slate-100 tabular-nums text-center py-2 bg-[#18253C] border border-[#2B3D5A] rounded-md"
                  >
                    {code}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void copyCodes()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A]"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {copied ? 'Copied' : 'Copy all'}
                </button>
                <button
                  type="button"
                  onClick={downloadCodes}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download .txt
                </button>
                <button
                  type="button"
                  onClick={() => setNewCodes(null)}
                  className="px-3 py-1.5 text-xs font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8]"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Activity Log Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-white">Activity Log</h2>
          <button
            type="button"
            onClick={() => exportActivitiesCsv(activities)}
            disabled={activities.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-100 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>

        <div className="bg-[#111C30] border border-[#22314A] rounded-xl overflow-hidden">
          {activitiesLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-9 rounded bg-[#18253C] animate-pulse" />
              ))}
            </div>
          ) : activities.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No activity recorded yet.
            </div>
          ) : (
            <>
              <ul className="sm:hidden divide-y divide-[#1D2B42]">
                {activities.slice(0, 20).map((entry) => (
                  <li key={entry.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-100">
                        {ACTION_LABELS[entry.action]}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                        {formatDateTime(entry.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {entry.targetName || entry.detail || '—'}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#1A263C] border-b border-[#22314A] text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      <th className="py-3 px-5">Event</th>
                      <th className="py-3 px-5">Target</th>
                      <th className="py-3 px-5 whitespace-nowrap">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1D2B42] text-sm">
                    {activities.slice(0, 20).map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#16233A] transition-colors">
                        <td className="py-3.5 px-5 font-medium text-slate-100 whitespace-nowrap">
                          {ACTION_LABELS[entry.action]}
                        </td>
                        <td className="py-3.5 px-5 text-slate-300 truncate max-w-[260px]">
                          {entry.targetName || entry.detail || '—'}
                        </td>
                        <td className="py-3.5 px-5 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDateTime(entry.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
