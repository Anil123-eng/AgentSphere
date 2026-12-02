'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/hooks/use-session';
import { LoadingBlock, ErrorAlert } from '@/components/ui/feedback';
import { isApiError } from '@/lib/api';

export function AuthGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const session = useSession();

  useEffect(() => {
    if (session.isError && (!isApiError(session.error) || session.error.status === 401)) {
      router.replace('/login');
    }
  }, [router, session.isError, session.error]);

  if (session.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingBlock label="Verifying your session" />
      </div>
    );
  }

  if (session.isError) {
    if (isApiError(session.error) && session.error.status !== 401) {
      return (
        <div className="mx-auto max-w-lg p-8">
          <ErrorAlert message={session.error.message} />
        </div>
      );
    }
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingBlock label="Redirecting to sign in" />
      </div>
    );
  }

  return children;
}
