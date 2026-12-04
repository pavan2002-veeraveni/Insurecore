'use client';

import Link from 'next/link';
import { Shield } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { Button } from '../ui/primitives';

export function PublicHeader() {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <Shield className="h-6 w-6 text-indigo-600" />
          <span>InsureCore</span>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <Link href="/products" className="hover:text-indigo-600">
            Products & Coverages
          </Link>
          <Link href="/about" className="hover:text-indigo-600">
            Architecture & Governance
          </Link>
        </nav>

        <div className="flex items-center gap-3">
          {user ? (
            <Link href="/dashboard">
              <Button>Open Portal</Button>
            </Link>
          ) : (
            <>
              <Link href="/login">
                <Button variant="outline">Sign In</Button>
              </Link>
              <Link href="/register">
                <Button>Get Started</Button>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
