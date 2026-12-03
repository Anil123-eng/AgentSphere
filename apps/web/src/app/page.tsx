import Link from 'next/link';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Database,
  Home,
  Layout,
  LogIn,
} from 'lucide-react';

const NAV_LINKS = [
  { label: 'Home', href: '/', icon: Home },
  { label: 'Agents', href: '/agents', icon: Layout },
  { label: 'Knowledge', href: '/knowledge', icon: Database },
  { label: 'Analytics', href: '/analytics', icon: BarChart3 },
];

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2">
      <span className="flex shrink-0 items-center justify-center rounded-lg bg-blue-50 p-1.5 text-blue-600">
        <Bot className="h-5 w-5" />
      </span>
      <span className="text-xl font-bold tracking-tight">AgentSphere</span>
    </Link>
  );
}

function NavItem({
  active,
  children,
  href,
}: {
  active?: boolean;
  children: React.ReactNode;
  href: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'px-3 py-2 rounded-lg text-sm font-medium transition-colors',
        active
          ? 'bg-blue-50 text-blue-600'
          : 'text-slate-600 hover:bg-blue-50 hover:text-blue-600',
      )}
    >
      {children}
    </Link>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/60">
      <div className="mx-auto max-w-7xl flex h-16 items-center justify-between px-6 sm:px-8 lg:px-12">
        <div className="flex items-center gap-4">
          <Logo />
          <nav className="hidden items-center gap-8 md:flex">
            {NAV_LINKS.map((link) => {
              const Icon = link.icon;
              const active = link.href === '/';
              return (
                <NavItem key={link.label} active={active} href={link.href}>
                  <div className="flex items-center gap-1.5">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        active ? 'text-blue-600' : 'text-slate-400',
                      )}
                    />
                    {link.label}
                  </div>
                </NavItem>
              );
            })}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/login" className="hidden sm:inline-flex">
            <button
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              aria-label="Login"
            >
              Login
              <LogIn className="ml-1 h-3.5 w-3.5" />
            </button>
          </Link>
          <button
            className="md:hidden p-2 text-slate-600 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label="Open menu"
          >
            <LogIn className="h-5 w-5" />
          </button>
        </div>
      </div>
    </header>
  );
}

function HeroIcon() {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-blue-50 p-4 text-blue-600 shadow-[0_0_40px_-12px_rgba(37,99,235,0.35)]"
    >
      <Bot className="h-12 w-12" />
    </span>
  );
}

function PrimaryButton() {
  return (
    <Link
      href="#"
      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-blue-600 text-white text-sm font-medium transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
    >
      Get Started
      <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function SecondaryButton() {
  return (
    <Link
      href="#"
      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg border border-slate-200 bg-white text-slate-900 text-sm font-medium transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
    >
      Learn More
    </Link>
  );
}

function Actions({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col sm:flex-row items-center justify-center gap-4', className)}>
      <PrimaryButton />
      <SecondaryButton />
    </div>
  );
}

function Wave() {
  return (
    <svg
      className="w-full h-24 -mb-[-1px] text-blue-50/60"
      viewBox="0 0 1440 140"
      preserveAspectRatio="none"
      fill="currentColor"
    >
      <path d="M0,70 C288,105 576,35 864,70 C1152,105 1440,70 1440,70 L1440,140 L0,140 Z" />
    </svg>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <Header />
      <main className="flex-1 flex flex-col items-center justify-center px-6">
        <HeroIcon />
        <h1 className="mt-8 text-4xl font-bold tracking-tight">AgentSphere</h1>
        <p className="mt-6 max-w-2xl text-lg text-slate-600 text-center leading-relaxed">
          Build, manage and run AI agents with ease
        </p>
        <Actions className="mt-12" />
      </main>
      <Wave />
    </div>
  );
}
