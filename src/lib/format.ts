import type { Timestamp } from 'firebase/firestore';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatDateTime(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  try {
    const date = ts.toDate();
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '—';
  }
}

export function formatShortDate(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Today';
  try {
    const date = ts.toDate();
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return '—';
  }
}

export function formatRelativeTime(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  try {
    const seconds = Math.floor((Date.now() - ts.toDate().getTime()) / 1000);
    if (seconds < 45) return 'Just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
    return formatShortDate(ts);
  } catch {
    return '—';
  }
}

export function getFileTypeLabel(mimeType: string, originalName: string): string {
  const ext = originalName.includes('.') ? originalName.split('.').pop()?.toUpperCase() : '';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return ext || 'IMAGE';
  if (mimeType === 'text/csv') return 'CSV';
  if (mimeType === 'application/json') return 'JSON';
  if (mimeType === 'text/markdown') return 'MD';
  if (mimeType === 'text/plain') return 'TXT';
  if (ext) return ext.slice(0, 5);
  return 'FILE';
}

export function isPreviewableMime(mimeType: string): 'image' | 'pdf' | 'text' | 'none' {
  if (['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mimeType)) {
    return 'image';
  }
  if (mimeType === 'application/pdf') return 'pdf';
  if (
    mimeType === 'text/plain' ||
    mimeType === 'text/csv' ||
    mimeType === 'application/json' ||
    mimeType === 'text/markdown'
  ) {
    return 'text';
  }
  return 'none';
}

export function exportActivitiesCsv(
  rows: Array<{
    action: string;
    targetName: string;
    detail: string;
    severity: string;
    createdAt: Timestamp | null;
  }>
): void {
  const escape = (val: string) => {
    const safe = val.replace(/"/g, '""');
    // Prevent CSV formula injection
    const prefixed = /^[=+\-@\t\r]/.test(safe) ? `'${safe}` : safe;
    return `"${prefixed}"`;
  };
  const header = ['Timestamp', 'Event', 'Target', 'Severity', 'Details'].join(',');
  const lines = rows.map((r) =>
    [
      escape(formatDateTime(r.createdAt)),
      escape(r.action),
      escape(r.targetName),
      escape(r.severity),
      escape(r.detail),
    ].join(',')
  );
  const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `vault-activity-log-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
