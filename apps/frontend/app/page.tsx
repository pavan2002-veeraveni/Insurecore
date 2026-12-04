'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Lock, Scale, ShieldCheck } from 'lucide-react';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { Badge, Button, Card, CardContent } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

interface ProductSummary {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  basePremium: string;
}

export default function LandingPage() {
  const { data: products } = useQuery({
    queryKey: ['public-products'],
    queryFn: async () => (await apiFetch<ProductSummary[]>('/products', { skipAuth: true })).data,
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <PublicHeader />

      <section className="bg-slate-900 text-white">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:py-24">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-300">
              Enterprise Digital Insurance Platform (Synthetic Sandbox)
            </span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl">
              Policy Issuance, Underwriting & Claims Orchestration Built for Accuracy.
            </h1>
            <p className="mt-5 text-lg text-slate-300">
              InsureCore unifies Decimal-precision FastAPI rating, ACID PostgreSQL transactions, controlled claims
              state transitions, role-based access control, and immutable audit trails.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link href="/products">
                <Button size="lg">
                  Explore Products <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/login">
                <Button size="lg" variant="outline" className="border-slate-600 bg-slate-800 text-white hover:bg-slate-700">
                  Access Role Portals
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <CardContent className="space-y-2">
              <Scale className="h-7 w-7 text-indigo-600" />
              <h3 className="text-base font-bold text-slate-900">Decimal Rating & Eligibility</h3>
              <p className="text-sm text-slate-600">
                Python FastAPI calculates versioned premiums, deductibles, and policy eligibility with zero floating-point drift.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2">
              <ShieldCheck className="h-7 w-7 text-indigo-600" />
              <h3 className="text-base font-bold text-slate-900">Idempotent Claims & Settlements</h3>
              <p className="text-sm text-slate-600">
                PostgreSQL row-level locking and idempotency keys prevent duplicate claim approvals and double payouts.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2">
              <Lock className="h-7 w-7 text-indigo-600" />
              <h3 className="text-base font-bold text-slate-900">Record-Level Authorization</h3>
              <p className="text-sm text-slate-600">
                Six enforced RBAC roles with resource ownership checks, signed evidence URLs, and append-only audit logs.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Available Insurance Products</h2>
            <p className="text-sm text-slate-600">Synthetic demonstration coverages and configurable deductibles.</p>
          </div>
          <Link href="/products" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">
            View full catalog →
          </Link>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {(products || []).map((p) => (
            <Card key={p.id} className="flex flex-col justify-between">
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between">
                  <Badge status={p.category} />
                  <span className="text-xs font-mono text-slate-400">{p.code}</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">{p.name}</h3>
                <p className="text-sm text-slate-600 line-clamp-3">{p.description}</p>
                <div className="pt-2 text-sm font-semibold text-indigo-700">
                  Base from ${Number(p.basePremium).toFixed(2)} / yr
                </div>
              </CardContent>
              <div className="border-t border-slate-100 px-5 py-3">
                <Link href={`/products/${p.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:text-indigo-700">
                  Coverage & Exclusions <CheckCircle2 className="h-4 w-4" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
