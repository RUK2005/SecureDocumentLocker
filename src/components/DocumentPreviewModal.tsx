import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  X,
  Download,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  FileText,
} from 'lucide-react';
import { apiDecryptDocument, ApiError } from '../lib/api';
import { formatBytes, formatDateTime, isPreviewableMime } from '../lib/format';
import { logActivity } from '../lib/vaultService';
import { CATEGORY_LABELS, type VaultDocument } from '../types/locker';

interface DocumentPreviewModalProps {
  document: VaultDocument | null;
  onClose: () => void;
  user: User;
  vaultSessionToken: string;
  onDownload: (doc: VaultDocument) => Promise<void>;
  onSessionExpired: () => void;
}

export function DocumentPreviewModal({
  document: docItem,
  onClose,
  user,
  vaultSessionToken,
  onDownload,
  onSessionExpired,
}: DocumentPreviewModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  const previewMode = docItem ? isPreviewableMime(docItem.mimeType) : 'none';

  useEffect(() => {
    if (!docItem) return;
    let active = true;
    let createdUrl: string | null = null;

    setBlobUrl(null);
    setTextContent(null);
    setError(null);

    if (previewMode === 'none') {
      setLoading(false);
      return;
    }

    const loadPreview = async () => {
      setLoading(true);
      try {
        const blob = await apiDecryptDocument(user, vaultSessionToken, docItem, 'inline');
        if (!active) return;

        if (previewMode === 'text') {
          const text = await blob.text();
          if (!active) return;
          setTextContent(text.slice(0, 120_000));
        } else {
          createdUrl = URL.createObjectURL(blob);
          setBlobUrl(createdUrl);
        }

        void logActivity(user.uid, {
          action: 'doc_viewed',
          targetName: docItem.title,
          targetId: docItem.id,
          detail: 'Decrypted in memory for secure preview.',
          severity: 'info',
        }).catch(() => {});
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && (err.code === 'TOTP_EXPIRED' || err.code === 'TOTP_REQUIRED')) {
          onSessionExpired();
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to decrypt document preview.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadPreview();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [docItem?.id]);

  if (!docItem) return null;

  const copyHash = async () => {
    try {
      await navigator.clipboard.writeText(docItem.sha256);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
    >
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#111C30] border border-[#22314A] rounded-xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#22314A] shrink-0">
          <div className="min-w-0">
            <h2
              id="preview-modal-title"
              className="font-display text-lg font-semibold text-[#22D3EE] truncate"
            >
              {docItem.title}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {CATEGORY_LABELS[docItem.category]}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {docItem.originalName}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatBytes(docItem.sizeBytes)}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onDownload(docItem)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="p-2 text-slate-400 hover:text-white rounded-lg transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-auto">
          <div className="lg:col-span-8 bg-[#081121] min-h-[320px] flex items-center justify-center p-4 lg:p-6 overflow-auto border-b lg:border-b-0 lg:border-r border-[#22314A]">
            {loading ? (
              <div className="flex flex-col items-center gap-2.5 text-sm text-slate-300">
                <Loader2 className="w-6 h-6 animate-spin text-[#22D3EE]" aria-hidden="true" />
                <span>Decrypting document securely...</span>
              </div>
            ) : error ? (
              <div className="max-w-sm bg-[#111C30] border border-red-500/35 rounded-lg p-5 text-center">
                <AlertCircle className="w-6 h-6 text-red-400 mx-auto mb-2" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-100 mb-1">Preview unavailable</p>
                <p className="text-xs text-slate-400 leading-relaxed">{error}</p>
              </div>
            ) : previewMode === 'image' && blobUrl ? (
              <img
                src={blobUrl}
                alt={docItem.title}
                className="max-w-full max-h-[65vh] object-contain rounded-lg border border-[#22314A] bg-[#0D1628]"
              />
            ) : previewMode === 'pdf' && blobUrl ? (
              <iframe
                src={blobUrl}
                title={docItem.title}
                className="w-full h-[65vh] rounded-lg border border-[#22314A] bg-white"
              />
            ) : previewMode === 'text' && textContent !== null ? (
              <pre className="w-full max-h-[65vh] overflow-auto p-4 rounded-lg bg-[#0D1628] border border-[#22314A] font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                {textContent}
              </pre>
            ) : (
              <div className="max-w-sm bg-[#111C30] border border-[#22314A] rounded-lg p-6 text-center">
                <FileText className="w-8 h-8 text-[#22D3EE] mx-auto mb-3" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-100 mb-1">
                  Download to view this file
                </p>
                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                  This document format cannot be previewed directly inside the browser. Use Download
                  to decrypt and open it safely on your device.
                </p>
                <button
                  type="button"
                  onClick={() => void onDownload(docItem)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Decrypt & Download
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 p-6 bg-[#111C30] space-y-5 overflow-y-auto">
            <div>
              <h3 className="text-xs font-semibold text-slate-400 mb-3">Document Details</h3>
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-400">Original filename</dt>
                  <dd className="text-slate-100 font-medium break-all mt-0.5">
                    {docItem.originalName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Category</dt>
                  <dd className="text-slate-200 mt-0.5">{CATEGORY_LABELS[docItem.category]}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Uploaded</dt>
                  <dd className="font-mono text-xs text-slate-200 tabular-nums mt-0.5">
                    {formatDateTime(docItem.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Downloads</dt>
                  <dd className="font-mono text-xs text-slate-200 tabular-nums mt-0.5">
                    {docItem.downloadCount}
                  </dd>
                </div>
                {docItem.notes && (
                  <div>
                    <dt className="text-xs text-slate-400">Notes</dt>
                    <dd className="text-slate-300 leading-relaxed mt-0.5 whitespace-pre-wrap">
                      {docItem.notes}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="pt-5 border-t border-[#22314A]">
              <h3 className="text-xs font-semibold text-slate-400 mb-3">Encryption Envelope</h3>
              <dl className="space-y-3 text-xs">
                <div>
                  <dt className="text-slate-400">Cipher</dt>
                  <dd className="font-mono text-[#22D3EE] mt-0.5">{docItem.algorithm}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Stored ciphertext size</dt>
                  <dd className="font-mono text-slate-200 tabular-nums mt-0.5">
                    {formatBytes(docItem.encryptedSizeBytes)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 mb-1">SHA-256 Integrity Digest</dt>
                  <dd className="flex items-center gap-2 bg-[#18253C] border border-[#2B3D5A] rounded-md px-2.5 py-2">
                    <span className="font-mono text-[11px] text-slate-200 truncate flex-1">
                      {docItem.sha256}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyHash()}
                      aria-label="Copy SHA-256 digest"
                      className="text-slate-400 hover:text-[#22D3EE] shrink-0"
                    >
                      {copiedHash ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
