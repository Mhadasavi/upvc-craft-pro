// AES-256-GCM authenticated encryption for tenant GST/GSP/NIC credentials.
// Encryption keys are read strictly from environment secrets (never committed to source).
// Ciphertext is bound via Additional Authenticated Data (AAD) to `orgId:configId:keyVersion`.

import type { EnvReader } from './security.ts';

export interface StoredCredentialPayload {
  apiKey?: string;
  clientId?: string;
  clientSecret?: string;
  nicUsername?: string;
  nicPassword?: string;
}

export interface EncryptedEnvelope {
  keyVersion: number;
  ivB64: string;
  ciphertextB64: string;
  authTagB64: string;
  aadText: string;
}

function bytesToB64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function decodeKeyMaterial(rawKey: string): Uint8Array {
  const trimmed = rawKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      out[i] = parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }
  const decoded = b64ToBytes(trimmed);
  if (decoded.byteLength !== 32) {
    throw new Error('GST_CREDENTIALS_ENCRYPTION_KEY must decode to exactly 32 bytes (256 bits).');
  }
  return decoded;
}

function getKeyForVersion(env: EnvReader, version?: number): { keyVersion: number; rawBytes: Uint8Array } {
  const activeVersion = Math.max(1, parseInt(env.get('GST_CREDENTIALS_KEY_VERSION') || '1', 10) || 1);
  const targetVersion = version ?? activeVersion;

  if (targetVersion === activeVersion) {
    const primary = env.get('GST_CREDENTIALS_ENCRYPTION_KEY');
    if (!primary || !primary.trim()) {
      throw new Error('Server encryption secret GST_CREDENTIALS_ENCRYPTION_KEY is not configured.');
    }
    return { keyVersion: activeVersion, rawBytes: decodeKeyMaterial(primary) };
  }

  const prevJson = env.get('GST_CREDENTIALS_PREVIOUS_KEYS_JSON') || '';
  if (prevJson.trim()) {
    const parsed = JSON.parse(prevJson) as Record<string, string>;
    const found = parsed[String(targetVersion)];
    if (found && found.trim()) {
      return { keyVersion: targetVersion, rawBytes: decodeKeyMaterial(found) };
    }
  }

  throw new Error(`Encryption key version v${targetVersion} is unavailable for decryption.`);
}

async function importAesGcmKey(rawBytes: Uint8Array, usage: KeyUsage[]): Promise<CryptoKey> {
  const buf = new ArrayBuffer(rawBytes.byteLength);
  new Uint8Array(buf).set(rawBytes);
  return await crypto.subtle.importKey('raw', buf, { name: 'AES-GCM', length: 256 }, false, usage);
}

export function buildCredentialAad(orgId: string, configId: string, keyVersion: number): string {
  return `${orgId}:${configId}:v${keyVersion}`;
}

export async function encryptCredentials(
  payload: StoredCredentialPayload,
  orgId: string,
  configId: string,
  env: EnvReader
): Promise<EncryptedEnvelope> {
  const { keyVersion, rawBytes } = getKeyForVersion(env);
  const key = await importAesGcmKey(rawBytes, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aadText = buildCredentialAad(orgId, configId, keyVersion);
  const aadBytes = new TextEncoder().encode(aadText);
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload));

  const sealedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aadBytes, tagLength: 128 },
    key,
    plaintextBytes
  );
  const sealed = new Uint8Array(sealedBuf);
  const ciphertext = sealed.slice(0, sealed.length - 16);
  const authTag = sealed.slice(sealed.length - 16);

  return {
    keyVersion,
    ivB64: bytesToB64(iv),
    ciphertextB64: bytesToB64(ciphertext),
    authTagB64: bytesToB64(authTag),
    aadText,
  };
}

export async function decryptCredentials(
  envelope: EncryptedEnvelope,
  expectedOrgId: string,
  expectedConfigId: string,
  env: EnvReader
): Promise<StoredCredentialPayload> {
  const expectedAad = buildCredentialAad(expectedOrgId, expectedConfigId, envelope.keyVersion);
  if (envelope.aadText !== expectedAad) {
    throw new Error('Credential tenant binding check failed.');
  }

  const { rawBytes } = getKeyForVersion(env, envelope.keyVersion);
  const key = await importAesGcmKey(rawBytes, ['decrypt']);
  const iv = b64ToBytes(envelope.ivB64);
  const ivBuf = new ArrayBuffer(iv.byteLength);
  new Uint8Array(ivBuf).set(iv);
  const ciphertext = b64ToBytes(envelope.ciphertextB64);
  const authTag = b64ToBytes(envelope.authTagB64);

  const combined = new Uint8Array(ciphertext.length + authTag.length);
  combined.set(ciphertext, 0);
  combined.set(authTag, ciphertext.length);
  const aadBytes = new TextEncoder().encode(expectedAad);

  const decryptedBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBuf, additionalData: aadBytes, tagLength: 128 },
    key,
    combined
  );
  const parsed = JSON.parse(new TextDecoder().decode(decryptedBuf));
  return (parsed && typeof parsed === 'object' ? parsed : {}) as StoredCredentialPayload;
}

export function maskCredentialHint(payload: StoredCredentialPayload): string {
  const sample = (payload.apiKey || payload.clientId || payload.nicUsername || '').trim();
  if (!sample) return '';
  if (sample.length <= 4) return '****';
  return `${sample.slice(0, 2)}****${sample.slice(-4)}`;
}
