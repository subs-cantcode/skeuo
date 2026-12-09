import { createHash, randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto';

const settings = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const runScrypt = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => {
    derive(password, salt, 64, settings, (error, key) => error ? reject(error) : resolve(key));
  });
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return 'scrypt-v1:' + salt.toString('hex') + ':' + (await runScrypt(password, salt)).toString('hex');
}
export async function checkPassword(password: string, hash?: string) {
  const parsed = hash?.match(/^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/);
  // Same expensive operation for an account that doesn't exist.
  const output = await runScrypt(password, parsed ? Buffer.from(parsed[1], 'hex') : Buffer.alloc(16));
  return parsed !== undefined && parsed !== null &&
    timingSafeEqual(output, Buffer.from(parsed[2], 'hex'));
}
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const makeToken = () => randomBytes(32).toString('base64url');
export const validToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
