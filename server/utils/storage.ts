import fs from 'fs/promises';
import path from 'path';

const VAULT_ROOT = path.resolve(process.cwd(), 'data', 'vault');
const UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function resolveBlobPath(uid: string, blobId: string): { userDir: string; filePath: string } {
  if (!UID_REGEX.test(uid)) {
    throw new Error('Invalid user identifier.');
  }
  if (!UUID_REGEX.test(blobId)) {
    throw new Error('Invalid document blob identifier.');
  }

  const userDir = path.resolve(VAULT_ROOT, uid);
  if (!userDir.startsWith(VAULT_ROOT + path.sep)) {
    throw new Error('Invalid vault path boundary.');
  }

  const filePath = path.resolve(userDir, `${blobId}.enc`);
  if (!filePath.startsWith(userDir + path.sep)) {
    throw new Error('Invalid file path boundary.');
  }

  return { userDir, filePath };
}

export async function saveEncryptedBlob(
  uid: string,
  blobId: string,
  ciphertext: Buffer
): Promise<void> {
  const { userDir, filePath } = resolveBlobPath(uid, blobId);
  await fs.mkdir(userDir, { recursive: true, mode: 0o700 });
  await fs.writeFile(filePath, ciphertext, { mode: 0o600 });
}

export async function readEncryptedBlob(uid: string, blobId: string): Promise<Buffer> {
  const { filePath } = resolveBlobPath(uid, blobId);
  return fs.readFile(filePath);
}

export async function deleteEncryptedBlob(uid: string, blobId: string): Promise<boolean> {
  const { filePath } = resolveBlobPath(uid, blobId);
  try {
    await fs.unlink(filePath);
    return true;
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return false;
    }
    throw err;
  }
}
