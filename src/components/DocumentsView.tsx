import React, { useState } from 'react';
import { Download, Trash2, FileText } from 'lucide-react';
import {
  formatBytes,
  formatDateTime,
  formatShortDate,
  getFileTypeLabel,
} from '../lib/format';
import type { VaultDocument } from '../types/locker';

interface DocumentsViewProps {
  documents: VaultDocument[];
  loading: boolean;
  onGoUpload: () => void;
  onPreview: (doc: VaultDocument) => void;
  onDownload: (doc: VaultDocument) => Promise<void>;
  onDelete: (doc: VaultDocument) => Promise<void>;
}

export function DocumentsView({
  documents,
  loading,
  onGoUpload,
  onPreview,
  onDownload,
  onDelete,
}: DocumentsViewProps) {
  const [deletingDoc, setDeletingDoc] = useState<VaultDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!deletingDoc) return;
    setDeleting(true);
    try {
      await onDelete(deletingDoc);
      setDeletingDoc(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-white">
          My Documents
        </h1>
        {documents.length > 0 && (
          <button
            type="button"
            onClick={onGoUpload}
            className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
          >
            + Upload
          </button>
        )}
      </div>

      <section className="bg-[#111C30] border border-[#22314A] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 rounded bg-[#18253C] animate-pulse" />
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div className="p-10 text-center space-y-4">
            <p className="text-sm text-slate-400">
              You haven&apos;t uploaded any documents yet.
            </p>
            <button
              type="button"
              onClick={onGoUpload}
              className="px-4 py-2.5 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors"
            >
              + Upload Document
            </button>
          </div>
        ) : (
          <>
            {/* Mobile compact card list */}
            <ul className="md:hidden divide-y divide-[#1D2B42]">
              {documents.map((doc) => (
                <li key={doc.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onPreview(doc)}
                      className="flex items-start gap-2.5 text-left min-w-0 flex-1 group"
                    >
                      <FileText
                        className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span className="font-medium text-sm text-slate-100 group-hover:text-[#22D3EE] transition-colors break-words leading-snug">
                        {doc.originalName}
                      </span>
                    </button>
                    <span
                      title={doc.mimeType}
                      className="shrink-0 font-mono text-[11px] font-medium text-[#22D3EE] bg-[#18253C] border border-[#2B3D5A] rounded px-2 py-0.5"
                    >
                      {getFileTypeLabel(doc.mimeType, doc.originalName)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums pl-6.5">
                    <span className="font-mono">{formatBytes(doc.sizeBytes)}</span>
                    <span aria-hidden="true">•</span>
                    <span>{formatShortDate(doc.createdAt)}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void onDownload(doc)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-100 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingDoc(doc)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#EF4444] rounded-lg hover:bg-[#DC2626] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#1A263C] border-b border-[#22314A] text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    <th className="py-3 px-5">Name</th>
                    <th className="py-3 px-5 whitespace-nowrap">Type</th>
                    <th className="py-3 px-5 whitespace-nowrap">Size</th>
                    <th className="py-3 px-5 whitespace-nowrap">Uploaded</th>
                    <th className="py-3 px-5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2B42] text-sm">
                  {documents.map((doc) => (
                    <tr key={doc.id} className="hover:bg-[#16233A] transition-colors">
                      <td className="py-4 px-5 max-w-[280px]">
                        <button
                          type="button"
                          onClick={() => onPreview(doc)}
                          className="text-left font-medium text-slate-100 hover:text-[#22D3EE] transition-colors truncate block max-w-full"
                          title={`Preview ${doc.originalName}`}
                        >
                          {doc.originalName}
                        </button>
                      </td>
                      <td className="py-4 px-5 whitespace-nowrap">
                        <span
                          title={doc.mimeType}
                          className="inline-block font-mono text-[11px] font-medium text-[#22D3EE] bg-[#18253C] border border-[#2B3D5A] rounded px-2 py-0.5"
                        >
                          {getFileTypeLabel(doc.mimeType, doc.originalName)}
                        </span>
                      </td>
                      <td className="py-4 px-5 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        {formatBytes(doc.sizeBytes)}
                      </td>
                      <td className="py-4 px-5 text-slate-300 text-xs tabular-nums whitespace-nowrap">
                        {formatDateTime(doc.createdAt)}
                      </td>
                      <td className="py-4 px-5 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void onDownload(doc)}
                            className="px-3.5 py-1.5 text-xs font-medium text-slate-100 bg-[#18253C] border border-[#2B3D5A] rounded-md hover:bg-[#1E2E4A] transition-colors whitespace-nowrap"
                          >
                            Download
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingDoc(doc)}
                            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#EF4444] rounded-md hover:bg-[#DC2626] transition-colors whitespace-nowrap"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {deletingDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-doc-title"
        >
          <div className="w-full max-w-md bg-[#111C30] border border-[#22314A] rounded-xl shadow-2xl p-6">
            <h3 id="delete-doc-title" className="font-display text-lg font-semibold text-slate-100 mb-2">
              Delete encrypted document?
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed mb-6">
              This permanently removes <span className="font-medium text-slate-100">{deletingDoc.originalName}</span>{' '}
              and its encrypted file from your vault. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingDoc(null)}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-slate-200 bg-[#18253C] border border-[#2B3D5A] rounded-lg hover:bg-[#1E2E4A]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#EF4444] rounded-lg hover:bg-[#DC2626] disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
