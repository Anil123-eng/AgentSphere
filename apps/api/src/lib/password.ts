import bcrypt from 'bcryptjs';

const BCRYPT_COST = 12;

const SPECIAL_CHAR_REGEX = /[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/;

export interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
  checks: {
    length: boolean;
    uppercase: boolean;
    lowercase: boolean;
    digit: boolean;
    special: boolean;
  };
}

const MIN_PASSWORD_LENGTH = 8;

export function validatePasswordStrength(password: string): PasswordValidationResult {
  const checks = {
    length: password.length >= MIN_PASSWORD_LENGTH,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    digit: /[0-9]/.test(password),
    special: SPECIAL_CHAR_REGEX.test(password),
  };

  const errors: string[] = [];
  if (!checks.length) {
    errors.push('Password must be at least 8 characters long.');
  }
  if (!checks.uppercase) {
    errors.push('Password must contain at least one uppercase letter (A-Z).');
  }
  if (!checks.lowercase) {
    errors.push('Password must contain at least one lowercase letter (a-z).');
  }
  if (!checks.digit) {
    errors.push('Password must contain at least one numeric digit (0-9).');
  }
  if (!checks.special) {
    errors.push('Password must contain at least one special character.');
  }

  return {
    valid: errors.length === 0,
    errors,
    checks,
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
