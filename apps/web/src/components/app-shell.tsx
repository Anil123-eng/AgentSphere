'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Bot,
  Building2,
  ChevronDown,
  CircleCheck,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Workflow,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { useLogout, useSession, useSwitchOrganization } from '@/hooks/use-session';
import { cn, initials } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  soon?: boolean;
}

const workspaceNavigation: NavItem[] = [
  { label: 'Overview', href: '/app', icon: LayoutDashboard },
  { label: 'Agents', href: '/app/agents', icon: Bot },
  { label: 'Knowledge', href: '/app/knowledge', icon: Network },
  { label: 'Tools', href: '/app/tools', icon: Wrench },
  { label: 'Workflows', href: '/app/workflows', icon: Workflow },
  { label: 'Usage', href: '/app/usage', icon: Gauge },
];

const governanceNavigation: NavItem[] = [
  { label: 'Approvals', href: '/app/approvals', icon: UserCheck, soon: true },
  { label: 'Execution traces', href: '/app/traces', icon: Activity },
];

function NavLink({ item, onNavigate }: { item: NavItem; onNavigate?: (() => void) | undefined }) {
  const pathname = usePathname();
  const active =
    item.href === '/app'
      ? pathname === '/app'
      : pathname === item.href || pathname.startsWith(`${item.href}/`);
  const Icon = item.icon;

  return (
    <Link
      className={cn(
        'focus-ring group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors',
        active ? 'bg-mint/8 text-mint' : 'text-[#8ea0bf] hover:bg-white/[0.035] hover:text-ink',
      )}
      href={item.href}
      {...(onNavigate ? { onClick: onNavigate } : {})}
    >
      <Icon
        className={cn(
          'h-4 w-4',
          active ? 'text-mint' : 'text-[#64789a] group-hover:text-[#9cacc6]',
        )}
      />
      <span className="flex-1">{item.label}</span>
      {item.soon ? (
        <span className="rounded border border-[#263751] px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#5e7292]">
          Soon
        </span>
      ) : null}
      {active ? <span className="h-1 w-1 rounded-full bg-mint" /> : null}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const logout = useLogout();
  const switchOrganization = useSwitchOrganization();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!session.data) return null;
  const { user, organization, memberships } = session.data;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-line px-5">
        <Brand />
        <button
          aria-label="Close navigation"
          className="focus-ring rounded p-1 text-muted hover:text-ink lg:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3 pt-4">
        <div className="relative">
          <Building2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5f7394]" />
          <select
            aria-label="Active organization"
            className="focus-ring h-10 w-full appearance-none rounded-lg border border-line bg-[#0a111d] pl-9 pr-8 text-xs font-medium text-ink"
            disabled={switchOrganization.isPending || memberships.length < 2}
            onChange={(event) => switchOrganization.mutate(event.target.value)}
            value={organization.id}
          >
            {memberships.map((membership) => (
              <option key={membership.id} value={membership.id}>
                {membership.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5f7394]" />
        </div>
        <div className="mt-2 flex items-center justify-between px-1 text-[10px] text-[#5d7192]">
          <span className="capitalize">{organization.role}</span>
          <span className="uppercase tracking-wide">{organization.plan} plan</span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#4f6383]">
          Workspace
        </p>
        <div className="space-y-0.5">
          {workspaceNavigation.map((item) => (
            <NavLink item={item} key={item.href} onNavigate={() => setMobileOpen(false)} />
          ))}
        </div>

        <p className="mb-2 mt-6 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#4f6383]">
          Governance
        </p>
        <div className="space-y-0.5">
          {governanceNavigation.map((item) => (
            <NavLink item={item} key={item.href} onNavigate={() => setMobileOpen(false)} />
          ))}
          {user.platformAdmin ? (
            <NavLink
              item={{ label: 'Platform tenants', href: '/app/platform', icon: ShieldCheck }}
              onNavigate={() => setMobileOpen(false)}
            />
          ) : null}
          <NavLink
            item={{ label: 'Settings', href: '/app/settings', icon: Settings }}
            onNavigate={() => setMobileOpen(false)}
          />
        </div>
      </nav>

      <div className="border-t border-line p-3">
        <div className="mb-2 rounded-lg border border-mint/15 bg-mint/5 p-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-mint" />
            <p className="text-[11px] font-medium text-ink">Builder release</p>
          </div>
          <p className="mt-1 text-[10px] leading-4 text-[#7185a5]">
            Agents, prompts, knowledge, tools, workflows, traces and usage are live. Provider
            execution is simulated.
          </p>
        </div>
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#2a3d5c] bg-[#152238] text-[11px] font-semibold text-mint">
            {initials(user.displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-ink">{user.displayName}</p>
            <p className="truncate text-[10px] text-[#667b9c]">{user.email}</p>
          </div>
          <button
            aria-label="Sign out"
            className="focus-ring rounded-md p-1.5 text-[#667b9c] hover:bg-white/5 hover:text-red-300"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
            type="button"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-[#070c15]/95 backdrop-blur lg:block">
        {sidebar}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            aria-label="Close navigation overlay"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            type="button"
          />
          <aside className="relative h-full w-[min(88vw,20rem)] border-r border-line bg-[#070c15]">
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-[#060910]/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              aria-label="Open navigation"
              className="focus-ring rounded-lg border border-line p-2 text-muted hover:text-ink lg:hidden"
              onClick={() => setMobileOpen(true)}
              type="button"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden items-center gap-2 text-xs text-[#667b9c] sm:flex">
              <CircleCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>API connected</span>
              <span className="text-[#2d3e59]">/</span>
              <span className="font-mono text-[#516583]">{organization.slug}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/app/agents">
              <Button size="sm" variant="secondary">
                <Bot className="h-3.5 w-3.5" /> Agents
              </Button>
            </Link>
            <Link href="/app/settings">
              <Button aria-label="Organization settings" size="icon" variant="ghost">
                <Settings className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">{children}</main>
      </div>
    </div>
  );
}
