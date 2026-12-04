'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, EmptyState, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

interface PolicyItem {
  id: string;
  policyNumber: string;
  status: string;
  effectiveDate: string;
  expirationDate: string;
  deductible: string;
  annualPremium: string;
  product: { name: string; category: string };
}

export default function PoliciesPage() {
  const { data: policies, isLoading, error } = useQuery({
    queryKey: ['policies'],
    queryFn: async () => (await apiFetch<PolicyItem[]>('/policies')).data,
  });

  return (
    <AppShell title="Insurance Policies">
      <div className="space-y-4">
        {isLoading ? (
          <SkeletonRows count={4} />
        ) : error ? (
          <EmptyState title="Unable to load policies" description={(error as Error).message} />
        ) : !policies || policies.length === 0 ? (
          <EmptyState
            title="No policies found"
            description="Generate and submit a quote for underwriting to issue your first policy."
            action={
              <Link href="/portal/quotes/new">
                <Button>Request Quote</Button>
              </Link>
            }
          />
        ) : (
          policies.map((p) => (
            <Card key={p.id}>
              <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{p.policyNumber}</span>
                    <Badge status={p.status} />
                  </div>
                  <div className="text-sm font-medium text-slate-700">{p.product.name}</div>
                  <div className="text-xs text-slate-500">
                    Term: {new Date(p.effectiveDate).toLocaleDateString()} –{' '}
                    {new Date(p.expirationDate).toLocaleDateString()} • Deductible: ${Number(p.deductible).toFixed(2)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Annual Premium</div>
                    <div className="text-base font-bold text-indigo-700">${Number(p.annualPremium).toFixed(2)}</div>
                  </div>
                  <Link href={`/portal/policies/${p.id}`}>
                    <Button size="sm" variant="outline">
                      Manage Policy
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </AppShell>
  );
}
