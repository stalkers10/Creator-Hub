import bcrypt from 'bcryptjs';

export const BCRYPT_ROUNDS = 12;

export function passwordByteLength(password: string): number {
  return Buffer.byteLength(password, 'utf8');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}
