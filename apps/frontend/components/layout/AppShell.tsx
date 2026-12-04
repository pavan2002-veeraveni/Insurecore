'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Bell,
  Briefcase,
  Calculator,
  FileCheck2,
  FileText,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Shield,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { RoleName } from '@insurecore/shared-types';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Badge, Button } from '../ui/primitives';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: RoleName[];
}

const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/portal/quotes', label: 'Quotes & Compare', icon: Calculator, roles: ['POLICYHOLDER', 'AGENT', 'ADMIN'] },
  { href: '/portal/policies', label: 'Policies', icon: FileCheck2, roles: ['POLICYHOLDER', 'AGENT', 'ADMIN'] },
  { href: '/portal/claims', label: 'Claims & Appeals', icon: ShieldAlert, roles: ['POLICYHOLDER', 'CLAIMS_OFFICER', 'ADMIN'] },
  { href: '/portal/settlements', label: 'Settlements', icon: Landmark, roles: ['POLICYHOLDER', 'FINANCE_OFFICER', 'CLAIMS_OFFICER', 'ADMIN'] },
  { href: '/portal/profile', label: 'My Profile', icon: UserCheck, roles: ['POLICYHOLDER'] },
  { href: '/agent', label: 'Agent Workspace', icon: Briefcase, roles: ['AGENT', 'ADMIN'] },
  { href: '/underwriter', label: 'Underwriting Queue', icon: Scale, roles: ['UNDERWRITER', 'ADMIN'] },
  { href: '/claims-officer', label: 'Claims Workbench', icon: FileText, roles: ['CLAIMS_OFFICER', 'ADMIN'] },
  { href: '/finance', label: 'Finance & Payouts', icon: Landmark, roles: ['FINANCE_OFFICER', 'ADMIN'] },
  { href: '/admin', label: 'Admin & Audit', icon: Activity, roles: ['ADMIN'] },
];

export function AppShell({ children, title }: { children: React.ReactNode; title: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { data: notifications } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await apiFetch<Array<{ id: string; readAt: string | null }>>('/notifications')).data,
    enabled: Boolean(user),
  });

  const unreadCount = (notifications || []).filter((n) => !n.readAt).length;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-sm font-medium text-slate-600">Loading InsureCore workspace...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <Shield className="h-12 w-12 text-indigo-600" />
        <h2 className="mt-4 text-xl font-bold text-slate-900">Authentication Required</h2>
        <p className="mt-1 text-sm text-slate-600">Please sign in to access the InsureCore portal.</p>
        <Link href="/login" className="mt-4">
          <Button>Go to Sign In</Button>
        </Link>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.roles || item.roles.some((r) => user.roles.includes(r))
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-slate-900 text-slate-100 transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-white">
            <Shield className="h-6 w-6 text-indigo-400" />
            <span>InsureCore</span>
          </Link>
          <button
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 p-3" aria-label="Portal Navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 border-t border-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Users className="h-4 w-4" />
            <span className="truncate">{user.email}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {user.roles.map((role) => (
              <span key={role} className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                {role}
              </span>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg font-semibold text-slate-900 truncate">{title}</h1>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/portal/notifications"
              className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 ? (
                <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              ) : null}
            </Link>

            <div className="hidden sm:flex items-center gap-2 border-l border-slate-200 pl-3">
              <div className="text-right">
                <div className="text-xs font-semibold text-slate-900">
                  {user.firstName} {user.lastName}
                </div>
                <Badge status={user.roles[0]} />
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
