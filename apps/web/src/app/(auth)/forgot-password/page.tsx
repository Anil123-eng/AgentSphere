'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail, ArrowRight, LogIn } from 'lucide-react';
import { z } from 'zod';
import { emailSchema } from '@agentsphere/contracts';
import { isApiError, forgotPassword } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';
import { ErrorAlert } from '@/components/ui/feedback';

const formSchema = z.object({
  email: emailSchema,
});

type FormValues = z.infer<typeof formSchema>;

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [emailSent, setEmailSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) => forgotPassword(values.email),
    onSuccess: () => {
      setEmailSent(true);
    },
  });

  if (emailSent) {
    return (
      <div className="animate-fade-up">
        <div className="flex items-center justify-center mb-6">
          <div className="rounded-full bg-green-50 p-3 text-green-500">
            <Mail className="h-6 w-6" />
          </div>
        </div>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">Check your email</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          If an account exists for this email, you’ll receive a password reset link.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3">
          <Button
            onClick={() => router.replace('/login')}
            className="w-full sm:w-auto"
          >
            <LogIn className="h-4 w-4 mr-2" /> Sign in
          </Button>
          <Link
            href="/"
            className="text-xs text-slate-500 hover:text-slate-700"
          >
            ← Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-up">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-mint">Forgot password</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">Reset your password</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Enter your email and we’ll send you a link to reset your password.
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
          <Label htmlFor="email">Work email</Label>
          <Input
            autoComplete="email"
            className="mt-2"
            id="email"
            placeholder="you@company.com"
            type="email"
            {...register('email')}
          />
          <FieldError message={errors.email?.message} />
        </div>

        <Button
          className="w-full"
          loading={mutation.isPending}
          size="lg"
          type="submit"
        >
          {mutation.isPending ? null : <ArrowRight className="h-4 w-4 ml-2" />}
          Send reset link
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Remember your password?{' '}
        <Link className="font-medium text-mint hover:text-[#8ff5e6]" href="/login">
          Sign in
        </Link>
      </p>
    </div>
  );
}
