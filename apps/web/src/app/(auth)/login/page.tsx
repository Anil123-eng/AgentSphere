'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { z } from 'zod';
import { login, isApiError } from '@/lib/api';
import { sessionKey } from '@/hooks/use-session';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';
import { ErrorAlert } from '@/components/ui/feedback';

const formSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
  organizationSlug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]*(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens')
    .optional(),
});

type FormValues = z.infer<typeof formSchema>;

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '', password: '', organizationSlug: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      login({
        email: values.email,
        password: values.password,
        ...(values.organizationSlug ? { organizationSlug: values.organizationSlug } : {}),
      }),
    onSuccess: (session) => {
      queryClient.setQueryData(sessionKey, session);
      router.replace('/app');
      router.refresh();
    },
  });

  return (
    <div className="animate-fade-up">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-mint">Welcome back</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">
        Sign in to your workspace
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Continue configuring agents, knowledge and approvals.
      </p>

      <form
        className="mt-8 space-y-5"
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

        <div>
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <span className="text-[11px] text-[#667b9c]">Minimum 12 characters</span>
          </div>
          <div className="relative mt-2">
            <Input
              autoComplete="current-password"
              className="pr-11"
              id="password"
              placeholder="Enter your password"
              type={showPassword ? 'text' : 'password'}
              {...register('password')}
            />
            <button
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="focus-ring absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-[#6f83a4] hover:text-ink"
              onClick={() => setShowPassword((value) => !value)}
              type="button"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <FieldError message={errors.password?.message} />
        </div>

        <div>
          <Label htmlFor="organizationSlug">
            Organization slug <span className="text-[#5a6d8c]">(optional)</span>
          </Label>
          <Input
            autoComplete="off"
            className="mt-2"
            id="organizationSlug"
            placeholder="demo"
            {...register('organizationSlug')}
          />
          <p className="mt-1.5 text-xs text-[#667b9c]">
            Leave blank when your account belongs to one organization.
          </p>
          <FieldError message={errors.organizationSlug?.message} />
        </div>

        <Button className="w-full" loading={mutation.isPending} size="lg" type="submit">
          <LogIn className="h-4 w-4" />
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Forgot your password?{' '}
        <Link className="font-medium text-mint hover:text-[#8ff5e6]" href="/forgot-password">
          Reset it
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-muted">
        New to AgentSphere?{' '}
        <Link className="font-medium text-mint hover:text-[#8ff5e6]" href="/register">
          Create a workspace
        </Link>
      </p>
    </div>
  );
}
