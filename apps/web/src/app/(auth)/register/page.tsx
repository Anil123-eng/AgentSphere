'use client';

import { useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Sparkles } from 'lucide-react';
import { z } from 'zod';
import { organizationSlugSchema, passwordSchema } from '@agentsphere/contracts';
import { isApiError, register as registerAccount } from '@/lib/api';
import { sessionKey } from '@/hooks/use-session';
import { Button } from '@/components/ui/button';
import { FieldError, FieldHint, Input, Label } from '@/components/ui/input';
import { ErrorAlert } from '@/components/ui/feedback';

const formSchema = z
  .object({
    displayName: z.string().trim().min(2, 'Enter your name').max(80),
    email: z.string().email('Enter a valid email address'),
    organizationName: z.string().trim().min(2, 'Enter an organization name').max(120),
    organizationSlug: organizationSlugSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type FormValues = z.infer<typeof formSchema>;

function toSlug(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export default function RegisterPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      displayName: '',
      email: '',
      organizationName: '',
      organizationSlug: '',
      password: '',
      confirmPassword: '',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      registerAccount({
        displayName: values.displayName,
        email: values.email,
        organizationName: values.organizationName,
        organizationSlug: values.organizationSlug,
        password: values.password,
      }),
    onSuccess: (session) => {
      queryClient.setQueryData(sessionKey, session);
      router.replace('/app');
      router.refresh();
    },
  });

  return (
    <div className="animate-fade-up">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-mint">Get started</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">Create your workspace</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Your first organization is created with an owner membership and an isolated data boundary.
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

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="displayName">Your name</Label>
            <Input
              autoComplete="name"
              className="mt-2"
              id="displayName"
              placeholder="Anil Kumar"
              {...register('displayName')}
            />
            <FieldError message={errors.displayName?.message} />
          </div>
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
        </div>

        <div>
          <Label htmlFor="organizationName">Organization name</Label>
          <Input
            autoComplete="organization"
            className="mt-2"
            id="organizationName"
            placeholder="Acme AI"
            {...register('organizationName', {
              onChange: (event: ChangeEvent<HTMLInputElement>) => {
                if (!slugTouched) {
                  setValue('organizationSlug', toSlug(event.target.value), {
                    shouldValidate: false,
                  });
                }
              },
            })}
          />
          <FieldError message={errors.organizationName?.message} />
        </div>

        <div>
          <Label htmlFor="organizationSlug">Workspace slug</Label>
          <div className="mt-2 flex items-center rounded-lg border border-line bg-[#080e18] focus-within:border-mint/50">
            <span className="pl-3 font-mono text-xs text-[#526582]">agentsphere.dev/</span>
            <input
              autoComplete="off"
              className="focus-ring h-10 min-w-0 flex-1 bg-transparent px-1 font-mono text-sm text-ink placeholder:text-[#5f7190]"
              id="organizationSlug"
              placeholder="acme-ai"
              {...register('organizationSlug', {
                onChange: () => setSlugTouched(true),
              })}
            />
          </div>
          <FieldError message={errors.organizationSlug?.message} />
        </div>

        <div>
          <Label htmlFor="password">Password</Label>
          <div className="relative mt-2">
            <Input
              autoComplete="new-password"
              className="pr-11"
              id="password"
              placeholder="At least 12 characters"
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
          <FieldHint>Use 12+ characters with at least one letter and one number.</FieldHint>
          <FieldError message={errors.password?.message} />
        </div>

        <div>
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <Input
            autoComplete="new-password"
            className="mt-2"
            id="confirmPassword"
            placeholder="Repeat your password"
            type={showPassword ? 'text' : 'password'}
            {...register('confirmPassword')}
          />
          <FieldError message={errors.confirmPassword?.message} />
        </div>

        <Button className="w-full" loading={mutation.isPending} size="lg" type="submit">
          <Sparkles className="h-4 w-4" />
          Create workspace
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link className="font-medium text-mint hover:text-[#8ff5e6]" href="/login">
          Sign in
        </Link>
      </p>
    </div>
  );
}
