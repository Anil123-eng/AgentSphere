import Link from 'next/link';
import { ArrowRight, Bot } from 'lucide-react';
import { Navbar } from '@/components/navbar';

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
      href="/agents"
      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-blue-600 text-white text-sm font-medium transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 shadow-sm"
    >
      Get Started
      <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function SecondaryButton() {
  return (
    <Link
      href="/login"
      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg border border-slate-200 bg-white text-slate-900 text-sm font-medium transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 shadow-sm"
    >
      Login
    </Link>
  );
}

function Actions() {
  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-12">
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
      <Navbar />
      <main className="flex-1 flex flex-col items-center justify-center px-6">
        <HeroIcon />
        <h1 className="mt-8 text-4xl font-bold tracking-tight">AgentSphere</h1>
        <p className="mt-6 max-w-2xl text-lg text-slate-600 text-center leading-relaxed">
          Build, manage and run AI agents with ease
        </p>
        <Actions />
      </main>
      <Wave />
    </div>
  );
}
