'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Bot, Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { label: 'Home', href: '/', icon: null as React.ComponentType | null },
  { label: 'Agents', href: '/agents', icon: null as React.ComponentType | null },
  { label: 'Knowledge', href: '/knowledge', icon: null as React.ComponentType | null },
  { label: 'Analytics', href: '/analytics', icon: null as React.ComponentType | null },
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/60">
      <div className="mx-auto max-w-7xl flex h-16 items-center justify-between px-6 sm:px-8 lg:px-12">
        {/* Logo on the left */}
        <Link href="/" className="flex items-center gap-2">
          <span className="flex shrink-0 items-center justify-center rounded-lg bg-blue-50 p-1.5 text-blue-600 shadow-[0_0_40px_-12px_rgba(37,99,235,0.35)]">
            <Bot className="h-5 w-5" />
          </span>
          <span className="text-xl font-bold tracking-tight">AgentSphere</span>
        </Link>

        {/* Nav links on the right */}
        <div className="flex items-center gap-4 md:gap-6">
          <nav className="hidden md:flex items-center gap-6">
            {NAV_LINKS.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.label}
                  href={link.href}
                  className={cn(
                    'px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                    active
                      ? 'bg-blue-50 text-blue-600 shadow-sm'
                      : 'text-slate-600 hover:bg-blue-50 hover:text-blue-600',
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
            <Link
              href="/login"
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 shadow-sm"
            >
              Login
            </Link>
          </nav>

          {/* Mobile menu button */}
          <button
            className="md:hidden p-2 text-slate-600 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Mobile menu overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
      )}
      {mobileOpen && (
        <aside className="fixed inset-y-0 right-0 z-50 w-full max-w-xs bg-white border-l border-slate-200 shadow-2xl transform transition-transform duration-300 translate-x-full sm:translate-x-0" aria-label="Mobile navigation">
          <div className="flex h-16 items-center justify-between px-6 border-b border-slate-200">
            <button
              className="p-2 text-slate-600 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav className="px-6 py-6 space-y-4">
            {NAV_LINKS.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'block px-4 py-3 rounded-lg text-base font-medium transition-colors',
                    active
                      ? 'bg-blue-50 text-blue-600'
                      : 'text-slate-600 hover:bg-blue-50 hover:text-blue-600',
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="block px-4 py-3 rounded-lg bg-blue-600 text-white text-base font-medium transition-colors hover:bg-blue-700 text-center"
            >
              Login
            </Link>
          </nav>
        </aside>
      )}
    </header>
  );
}
