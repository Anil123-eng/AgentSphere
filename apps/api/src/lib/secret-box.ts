import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';
import { config } from '../config.js';
import { AppError } from './errors.js';

// AES-256-GCM envelope: base64(iv[12] || authTag[16] || ciphertext).
// The key is provided as base64 (32 raw bytes) via SECRET_ENCRYPTION_KEY and is
// never logged or returned to clients. Ciphertext is what we persist; plaintext
// secrets only ever exist transiently in memory.
const IV_BYTES = 12;
const TAG_BYTES = 16;

function loadKey(): Buffer {
  const key = Buffer.from(config.secretEncryptionKey, 'base64');
  if (key.length !== 32) {
    throw new Error(
      'SECRET_ENCRYPTION_KEY must decode to exactly 32 bytes for AES-256-GCM.',
    );
  }
  return key;
}

export function encryptSecret(plaintext: string): string {
  if (plaintext.length === 0) {
    throw new AppError(400, 'INVALID_SECRET', 'Secret value must not be empty.');
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', loadKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString('base64');
}

export function decryptSecret(envelope: string): string {
  const raw = Buffer.from(envelope, 'base64');
  if (raw.length <= IV_BYTES + TAG_BYTES) {
    throw new AppError(500, 'SECRET_INVALID', 'Stored secret could not be read.');
  }
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = raw.subarray(IV_BYTES + TAG_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', loadKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    // Do not surface the failure detail; treat as an unreadable secret.
    throw new AppError(500, 'SECRET_INVALID', 'Stored secret could not be read.');
  }
}