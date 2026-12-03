'use client';

import { CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { passwordRequirements, type PasswordCheck } from '@/lib/password-validation';

interface PasswordRequirementsProps {
  password: string;
  checks: PasswordCheck;
  className?: string;
}

export function PasswordRequirements({
  password,
  checks,
  className,
}: PasswordRequirementsProps) {
  const isFilled = password.length > 0;

  return (
    <div
      className={cn(
        'mt-2 space-y-1.5 text-xs border rounded-lg p-3 bg-slate-900/30 border-slate-700/50',
        className,
      )}
    >
      {passwordRequirements().map((req) => {
        const passed = checks[req.key];
        return (
          <div
            key={req.key}
            className={cn('flex items-center gap-2', {
              'text-green-400': passed,
              'text-slate-500': !passed,
            })}
          >
            {passed ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <XCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className={cn({ 'font-medium': passed })}>{req.label}</span>
          </div>
        );
      })}
      {isFilled && checks.length && checks.uppercase && checks.lowercase && checks.digit && checks.special ? (
        <div className="flex items-center gap-1.5 text-green-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="font-medium">Password meets all requirements</span>
        </div>
      ) : null}
    </div>
  );
}
