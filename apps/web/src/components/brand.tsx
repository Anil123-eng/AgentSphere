import Link from 'next/link';
import { Orbit } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Brand({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <Link
      className={cn('focus-ring inline-flex items-center gap-2.5 rounded-md', className)}
      href="/"
    >
      <span className="relative grid h-8 w-8 place-items-center rounded-lg border border-mint/25 bg-mint/10 text-mint shadow-[0_0_24px_-8px_rgba(94,234,212,0.55)]">
        <Orbit className="h-[18px] w-[18px]" />
      </span>
      {compact ? null : (
        <span className="text-[15px] font-semibold tracking-tight text-ink">
          Agent<span className="text-mint">Sphere</span>
        </span>
      )}
    </Link>
  );
}
