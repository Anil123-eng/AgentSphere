import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = 'text', ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(
      'focus-ring h-10 w-full rounded-lg border border-line bg-[#080e18] px-3 text-sm text-ink placeholder:text-[#5f7190] transition-colors hover:border-[#2b3d5a] focus:border-mint/50 disabled:cursor-not-allowed disabled:opacity-60',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'focus-ring min-h-28 w-full resize-y rounded-lg border border-line bg-[#080e18] px-3 py-2.5 font-mono text-sm leading-6 text-ink placeholder:text-[#5f7190] transition-colors hover:border-[#2b3d5a] focus:border-mint/50 disabled:cursor-not-allowed disabled:opacity-60',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function Label({
  className,
  children,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('block text-xs font-medium tracking-wide text-[#b6c4da]', className)}
      {...props}
    >
      {children}
    </label>
  );
}

export function FieldError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 text-xs text-red-300" role="alert">
      {message}
    </p>
  );
}

export function FieldHint({ children }: { children: React.ReactNode }) {
  return <p className="mt-1.5 text-xs leading-5 text-[#7185a5]">{children}</p>;
}
