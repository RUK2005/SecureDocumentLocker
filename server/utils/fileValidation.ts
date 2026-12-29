import path from 'path';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.txt',
  '.csv',
  '.json',
  '.md',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
]);

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/csv',
  'application/json',
  'text/markdown',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream', // Checked against extension + magic bytes below
]);

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.md': 'text/markdown',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName).replace(/[\u0000-\u001F\u007F<>:"/\\|?*]+/g, '_');
  const trimmed = base.replace(/^\.+/, '').trim();
  if (!trimmed) return 'document';
  return trimmed.slice(0, 180);
}

function hasMagicBytes(buffer: Buffer, bytes: number[], offset = 0): boolean {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((b, idx) => buffer[offset + idx] === b);
}

export function validateUploadedFile(file: {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}): { ok: true; sanitizedName: string; resolvedMimeType: string } | { ok: false; error: string } {
  if (!file.buffer || file.buffer.length === 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }
  if (file.buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'File exceeds the 10 MB maximum upload size.' };
  }

  const sanitizedName = sanitizeFilename(file.originalname);
  const ext = path.extname(sanitizedName).toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `File type "${ext || 'unknown'}" is not permitted. Upload PDF, images, text, CSV, JSON, Markdown, or Office documents.`,
    };
  }

  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return { ok: false, error: 'Reported file MIME type is not permitted.' };
  }

  // Magic-byte signature verification for binary formats
  if (ext === '.pdf' && !hasMagicBytes(file.buffer, [0x25, 0x50, 0x44, 0x46])) {
    return { ok: false, error: 'File content does not match a valid PDF document.' };
  }
  if (ext === '.png' && !hasMagicBytes(file.buffer, [0x89, 0x50, 0x4e, 0x47])) {
    return { ok: false, error: 'File content does not match a valid PNG image.' };
  }
  if ((ext === '.jpg' || ext === '.jpeg') && !hasMagicBytes(file.buffer, [0xff, 0xd8, 0xff])) {
    return { ok: false, error: 'File content does not match a valid JPEG image.' };
  }
  if (ext === '.gif' && !hasMagicBytes(file.buffer, [0x47, 0x49, 0x46, 0x38])) {
    return { ok: false, error: 'File content does not match a valid GIF image.' };
  }
  if (
    ext === '.webp' &&
    (!hasMagicBytes(file.buffer, [0x52, 0x49, 0x46, 0x46], 0) ||
      !hasMagicBytes(file.buffer, [0x57, 0x45, 0x42, 0x50], 8))
  ) {
    return { ok: false, error: 'File content does not match a valid WebP image.' };
  }
  if ((ext === '.docx' || ext === '.xlsx') && !hasMagicBytes(file.buffer, [0x50, 0x4b, 0x03, 0x04])) {
    return { ok: false, error: 'File content does not match a valid Office Open XML document.' };
  }
  if (
    (ext === '.doc' || ext === '.xls') &&
    !hasMagicBytes(file.buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
  ) {
    return { ok: false, error: 'File content does not match a valid legacy Office document.' };
  }

  return {
    ok: true,
    sanitizedName,
    resolvedMimeType: MIME_BY_EXT[ext] || file.mimetype,
  };
}
