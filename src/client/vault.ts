/** Locks and unlocks things with a passphrase or PIN, using only what the browser (or Node) already has. */
/** The last words of a backup that is all there. */
export const WHOLE = '},"whole":true}';
const text = new TextEncoder(), plain = new TextDecoder();
const ROUNDS = 600_000;
type Bytes = Uint8Array<ArrayBuffer>;
const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export const to64 = (b: ArrayBuffer | Bytes) => { const u = new Uint8Array(b as ArrayBuffer); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
export const from64 = (s: string): Bytes => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

async function keyFrom(secret: string, salt: Bytes, rounds: number) {
  const base = await crypto.subtle.importKey("raw", text.encode(secret.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export type Locked = { v: 1; rounds: number; salt: string; iv: string; data: string };
export async function lock(secret: string, content: Bytes | string): Promise<Locked> {
  const salt = random(16), iv = random(12);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFrom(secret, salt, ROUNDS), typeof content === "string" ? text.encode(content) : content);
  return { v: 1, rounds: ROUNDS, salt: to64(salt), iv: to64(iv), data: to64(data) };
}
/** Throws when the secret is wrong. */
export async function unlock(secret: string, x: Locked): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: from64(x.iv) }, await keyFrom(secret, from64(x.salt), x.rounds), from64(x.data)));
}
export const unlockText = async (secret: string, x: Locked) => plain.decode(await unlock(secret, x));

/* A device can put things in without the PIN, and needs the PIN to take them out. */
const RSA = { name: "RSA-OAEP", hash: "SHA-256" } as const;
export type Pair = { open: JsonWebKey; closed: Locked };
export async function newPair(pin: string): Promise<Pair> {
  const k = await crypto.subtle.generateKey({ ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["encrypt", "decrypt"]);
  return { open: await crypto.subtle.exportKey("jwk", k.publicKey), closed: await lock(pin, new Uint8Array(await crypto.subtle.exportKey("pkcs8", k.privateKey))) };
}
export const openPair = async (pin: string, p: Pair) => crypto.subtle.importKey("pkcs8", await unlock(pin, p.closed), RSA, false, ["decrypt"]);
export type Sealed = { key: string; iv: string; data: string };
export async function seal(p: Pair, value: unknown): Promise<Sealed> {
  const raw = random(32), iv = random(12), aes = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const pub = await crypto.subtle.importKey("jwk", p.open, RSA, false, ["encrypt"]);
  return { key: to64(await crypto.subtle.encrypt(RSA, pub, raw)), iv: to64(iv), data: to64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, text.encode(JSON.stringify(value)))) };
}
export async function unseal<T>(key: CryptoKey, x: Sealed): Promise<T> {
  const aes = await crypto.subtle.importKey("raw", await crypto.subtle.decrypt(RSA, key, from64(x.key)), "AES-GCM", false, ["decrypt"]);
  return JSON.parse(plain.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: from64(x.iv) }, aes, from64(x.data)))) as T;
}
