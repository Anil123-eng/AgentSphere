'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { LogIn, AlertCircle, Lock } from 'lucide-react';
import { passwordSchema } from '@agentsphere/contracts';
import { isApiError, resetPassword } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';
import { ErrorAlert } from '@/components/ui/feedback';
import { PasswordRequirements } from '@/components/password-requirements';
import { validatePasswordStrength } from '@/lib/password-validation';

const formSchema = z.object({
  password: passwordSchema,
  confirmPassword: z.string(),
}).refine((values) => values.password === values.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

type FormValues = z.infer<typeof formSchema>;

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('token') ?? '';
    setToken(t);
    if (!t) {
      router.replace('/login');
    }
  }, [router]);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
    watch,
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  // eslint-disable-next-line react-hooks/incompatible-library
  const password = watch('password', '');
  const passwordValidation = validatePasswordStrength(password);

  const isPasswordValid =
    passwordValidation.valid && !errors.password;

  const canSubmit =
    isPasswordValid &&
    !errors.confirmPassword &&
    !!token;

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      resetPassword(token, values.password),
    onSuccess: () => {
      router.replace('/login?reset=success');
    },
  });

  if (!token) {
    return null;
  }

  return (
    <div className="animate-fade-up">
      <div className="flex items-center justify-center mb-6">
        <div className="rounded-full bg-blue-50 p-3 text-blue-600">
          <Lock className="h-6 w-6" />
        </div>
      </div>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">Create a new password</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Your new password must meet all security requirements below.
      </p>

      <form
        className="mt-7 space-y-4"
        onSubmit={handleSubmit((values) => mutation.mutate(values))}
        noValidate
      >
        {mutation.isError ? (
          <ErrorAlert
            message={
              isApiError(mutation.error)
                ? mutation.error.message
                : 'Could not reach the API. Check that the service is running.'
            }
          />
        ) : null}

        <div>
          <Label htmlFor="password">New password</Label>
          <div className="relative mt-2">
            <Input
              autoComplete="new-password"
              className="pr-11"
              id="password"
              placeholder="Create a strong password"
              type={showPassword ? 'text' : 'password'}
              {...register('password', {
                onChange: (event) => {
                  setValue('password', event.target.value);
                },
              })}
            />
            <button
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="focus-ring absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-[#6f83a4] hover:text-ink"
              onClick={() => setShowPassword((value) => !value)}
              type="button"
            >
              {showPassword ? <AlertCircle className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </button>
          </div>
          <PasswordRequirements
            password={password}
            checks={passwordValidation.checks}
          />
          <FieldError message={errors.password?.message} />
        </div>

        <div>
          <Label htmlFor="confirmPassword">Confirm new password</Label>
          <div className="relative mt-2">
            <Input
              autoComplete="new-password"
              className="pr-11"
              id="confirmPassword"
              placeholder="Repeat your password"
              type={showConfirmPassword ? 'text' : 'password'}
              {...register('confirmPassword')}
            />
            <button
              aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
              className="focus-ring absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-[#6f83a4] hover:text-ink"
              onClick={() => setShowConfirmPassword((value) => !value)}
              type="button"
            >
              {showConfirmPassword ? <AlertCircle className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </button>
          </div>
          <FieldError message={errors.confirmPassword?.message} />
        </div>

        <Button
          className="w-full"
          disabled={!canSubmit}
          loading={mutation.isPending}
          size="lg"
          type="submit"
        >
          Reset password
        </Button>
        {!canSubmit && !mutation.isPending && !isPasswordValid && (
          <p className="mt-2 text-xs text-slate-400 text-center">
            Fix the password requirements above to continue.
          </p>
        )}
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link className="font-medium text-mint hover:text-[#8ff5e6]" href="/login">
          <LogIn className="mr-1 h-3.5 w-3.5" /> Sign in
        </Link>
      </p>
    </div>
  );
}
