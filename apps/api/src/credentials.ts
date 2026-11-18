function toHex(bytes: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** A new random list credential: 32 bytes as 64 hex characters. */
export function createCredential(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

/** Only this hash is stored, never the credential itself. */
export async function hashCredential(credential: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(credential));
  return toHex(digest);
}

/** Reads the credential from an `Authorization: Bearer <credential>` header. */
export function bearerCredential(header: string | undefined): string | null {
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(header ?? '');
  return match ? match[1] : null;
}
