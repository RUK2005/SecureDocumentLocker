import React, { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AlertCircle } from 'lucide-react';
import { apiEncryptDocument, ApiError } from '../lib/api';
import { formatBytes } from '../lib/format';
import { createDocumentRecord, logActivity } from '../lib/vaultService';
import { CATEGORY_LABELS, type DocumentCategory, type VaultDocument } from '../types/locker';

interface UploadViewProps {
  user: User;
  vaultSessionToken: string;
  onUploaded: (doc: VaultDocument) => void;
  onSessionExpired: () => void;
}

const ACCEPTED_TYPES =
  '.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.json,.md,.doc,.docx,.xls,.xlsx';
const MAX_BYTES = 10 * 1024 * 1024;
const CATEGORIES: DocumentCategory[] = [
  'identity',
  'financial',
  'legal',
  'medical',
  'education',
  'other',
];

export function UploadView({
  user,
  vaultSessionToken,
  onUploaded,
  onSessionExpired,
}: UploadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('other');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setError('This file appears to be empty.');
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('File exceeds the 10 MB maximum upload limit.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    setTitle(cleanTitle.slice(0, 120) || file.name.slice(0, 120));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a file first.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const finalTitle = title.trim() || selectedFile.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Document';
      const envelope = await apiEncryptDocument(
        user,
        vaultSessionToken,
        selectedFile,
        finalTitle,
        category,
        ''
      );
      const created = await createDocumentRecord(user.uid, envelope);
      await logActivity(user.uid, {
        action: 'doc_uploaded',
        targetName: created.title,
        targetId: created.id,
        detail: `Encrypted (${CATEGORY_LABELS[created.category]} · ${formatBytes(created.sizeBytes)}) with AES-256-GCM.`,
        severity: 'success',
      });
      setSelectedFile(null);
      setTitle('');
      setCategory('other');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onUploaded(created);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'TOTP_EXPIRED' || err.code === 'TOTP_REQUIRED')) {
        onSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to upload and encrypt this file.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-[540px] mx-auto space-y-5">
      <h1 className="font-display text-2xl font-bold tracking-tight text-white">
        Upload a Document
      </h1>

      <form
        onSubmit={handleSubmit}
        className="bg-[#111C30] border border-[#22314A] rounded-xl p-6 sm:p-7 space-y-5"
      >
        <div>
          <label
            htmlFor="vault-file-input"
            className="block text-xs text-slate-300 mb-2.5"
          >
            Choose a file (PDF, JPG, PNG, DOC, DOCX — max 10MB)
          </label>
          <div className="flex items-center gap-3 rounded-lg border border-[#2B3D5A] bg-[#0B1526] px-3 py-2.5">
            <input
              ref={fileInputRef}
              id="vault-file-input"
              type="file"
              accept={ACCEPTED_TYPES}
              onChange={handleFileChange}
              disabled={uploading}
              className="block w-full text-sm text-slate-300 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:font-medium file:bg-white file:text-slate-900 hover:file:bg-slate-200 file:cursor-pointer cursor-pointer"
            />
          </div>
          {selectedFile && (
            <p className="mt-2 font-mono text-xs text-slate-400 tabular-nums">
              {selectedFile.name} · {formatBytes(selectedFile.size)}
            </p>
          )}
        </div>

        {selectedFile && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            <div>
              <label htmlFor="upload-title" className="block text-xs text-slate-400 mb-1.5">
                Title
              </label>
              <input
                id="upload-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={uploading}
                className="w-full rounded-lg border border-[#2B3D5A] bg-[#18253C] px-3 py-2 text-sm text-slate-100 focus:border-[#22D3EE] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="upload-category" className="block text-xs text-slate-400 mb-1.5">
                Category
              </label>
              <select
                id="upload-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                disabled={uploading}
                className="w-full rounded-lg border border-[#2B3D5A] bg-[#18253C] px-3 py-2 text-sm text-slate-100 focus:border-[#22D3EE] focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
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
          disabled={uploading}
          className="w-full py-3 px-4 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors disabled:opacity-55"
        >
          {uploading ? 'Encrypting & Uploading...' : 'Encrypt & Upload'}
        </button>
      </form>

      <p className="text-xs text-slate-400 leading-relaxed">
        Your file is validated and encrypted with AES-256-GCM on the server. The original
        unencrypted copy is not permanently stored.
      </p>
    </div>
  );
}
