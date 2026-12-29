import React from 'react';
import { FileText, Plus } from 'lucide-react';
import {
  formatDateTime,
  formatShortDate,
  getFileTypeLabel,
} from '../lib/format';
import type {
  AppView,
  TotpSecurityRecord,
  UserProfile,
  VaultDocument,
} from '../types/locker';

interface OverviewViewProps {
  profile: UserProfile;
  documents: VaultDocument[];
  totpRecord: TotpSecurityRecord | null;
  loading: boolean;
  onNavigate: (view: AppView) => void;
  onPreview: (doc: VaultDocument) => void;
}

export function OverviewView({
  profile,
  documents,
  totpRecord,
  loading,
  onNavigate,
  onPreview,
}: OverviewViewProps) {
  const recentDocs = documents.slice(0, 5);
  const greetingName = profile.displayName?.trim() || profile.email.split('@')[0] || 'User';

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* Greeting Header */}
      <div>
        <h1 className="font-display text-2xl sm:text-[1.75rem] font-bold tracking-tight text-white">
          Welcome, {greetingName}!
        </h1>
        <p className="text-sm text-slate-400 mt-1.5">
          Here&apos;s an overview of your secure vault.
        </p>
      </div>

      {/* 3-Card Summary Row */}
      <section aria-label="Vault summary" className="grid grid-cols-2 md:grid-cols-3 gap-4 sm:gap-5">
        <div className="bg-[#111C30] border border-[#22314A] rounded-xl p-5 sm:p-6 flex flex-col justify-center min-w-0">
          <p className="font-display text-2xl sm:text-3xl font-bold text-[#22D3EE] tabular-nums leading-tight">
            {loading ? '—' : documents.length}
          </p>
          <p className="text-xs text-slate-400 mt-1.5">Total Documents</p>
        </div>

        <div className="bg-[#111C30] border border-[#22314A] rounded-xl p-5 sm:p-6 flex flex-col justify-center min-w-0">
          <p className="font-display text-2xl sm:text-3xl font-bold text-[#22D3EE] leading-tight">
            {totpRecord?.enabled ? 'Good' : 'Setup'}
          </p>
          <p className="text-xs text-slate-400 mt-1.5">Security Status</p>
        </div>

        <div className="col-span-2 md:col-span-1 bg-[#111C30] border border-[#22314A] rounded-xl p-4 sm:p-6 flex items-center justify-center min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="w-full min-w-0 py-3 px-4 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors inline-flex items-center justify-center gap-1.5 text-center leading-snug"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Upload Document</span>
          </button>
        </div>
      </section>

      {/* Recent Documents */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-white">Recent Documents</h2>
          {documents.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="text-xs font-medium text-[#22D3EE] hover:text-[#67E8F9] transition-colors whitespace-nowrap"
            >
              View all
            </button>
          )}
        </div>

        <div className="bg-[#111C30] border border-[#22314A] rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2].map((n) => (
                <div key={n} className="h-10 rounded bg-[#18253C] animate-pulse" />
              ))}
            </div>
          ) : recentDocs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No documents uploaded yet. Click{' '}
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="text-[#22D3EE] hover:text-[#67E8F9] font-medium"
              >
                + Upload Document
              </button>{' '}
              to store your first encrypted file.
            </div>
          ) : (
            <>
              {/* Mobile compact list */}
              <ul className="sm:hidden divide-y divide-[#1D2B42]">
                {recentDocs.map((doc) => (
                  <li key={doc.id}>
                    <button
                      type="button"
                      onClick={() => onPreview(doc)}
                      className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[#16233A] transition-colors"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <FileText
                          className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-100 truncate">
                            {doc.originalName}
                          </p>
                          <p className="text-xs text-slate-400 tabular-nums mt-0.5">
                            {formatShortDate(doc.createdAt)}
                          </p>
                        </div>
                      </div>
                      <span
                        title={doc.mimeType}
                        className="shrink-0 font-mono text-[11px] font-medium text-[#22D3EE] bg-[#18253C] border border-[#2B3D5A] rounded px-2 py-0.5"
                      >
                        {getFileTypeLabel(doc.mimeType, doc.originalName)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              {/* Desktop table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#1A263C] border-b border-[#22314A] text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      <th className="py-3 px-5">Name</th>
                      <th className="py-3 px-5 whitespace-nowrap">Type</th>
                      <th className="py-3 px-5 whitespace-nowrap">Uploaded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1D2B42] text-sm">
                    {recentDocs.map((doc) => (
                      <tr
                        key={doc.id}
                        onClick={() => onPreview(doc)}
                        className="hover:bg-[#16233A] transition-colors cursor-pointer"
                      >
                        <td className="py-4 px-5 text-slate-100 font-medium max-w-[320px] truncate">
                          {doc.originalName}
                        </td>
                        <td className="py-4 px-5 whitespace-nowrap">
                          <span
                            title={doc.mimeType}
                            className="inline-block font-mono text-[11px] font-medium text-[#22D3EE] bg-[#18253C] border border-[#2B3D5A] rounded px-2 py-0.5"
                          >
                            {getFileTypeLabel(doc.mimeType, doc.originalName)}
                          </span>
                        </td>
                        <td className="py-4 px-5 text-slate-300 text-xs tabular-nums whitespace-nowrap">
                          {formatDateTime(doc.createdAt)}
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
