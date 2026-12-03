export interface PasswordCheck {
  length: boolean;
  uppercase: boolean;
  lowercase: boolean;
  digit: boolean;
  special: boolean;
}

export interface PasswordValidationResult {
  valid: boolean;
  checks: PasswordCheck;
  missing: string[];
}

const MIN_PASSWORD_LENGTH = 8;

const SPECIAL_CHAR_REGEX = /[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/;

const checkMessages: Record<keyof PasswordCheck, string> = {
  length: 'At least 8 characters',
  uppercase: 'At least one uppercase letter (A-Z)',
  lowercase: 'At least one lowercase letter (a-z)',
  digit: 'At least one numeric digit (0-9)',
  special: 'At least one special character',
};

export function validatePasswordStrength(password: string): PasswordValidationResult {
  const checks: PasswordCheck = {
    length: password.length >= MIN_PASSWORD_LENGTH,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    digit: /[0-9]/.test(password),
    special: SPECIAL_CHAR_REGEX.test(password),
  };

  const missing: string[] = [];
  for (const [key, passed] of Object.entries(checks)) {
    if (!passed) {
      missing.push(checkMessages[key as keyof PasswordCheck]);
    }
  }

  return {
    valid: missing.length === 0,
    checks,
    missing,
  };
}

export function passwordRequirements(): { label: string; key: keyof PasswordCheck }[] {
  return [
    { label: 'At least 8 characters', key: 'length' },
    { label: 'At least one uppercase letter (A-Z)', key: 'uppercase' },
    { label: 'At least one lowercase letter (a-z)', key: 'lowercase' },
    { label: 'At least one numeric digit (0-9)', key: 'digit' },
    { label: 'At least one special character', key: 'special' },
  ];
}
