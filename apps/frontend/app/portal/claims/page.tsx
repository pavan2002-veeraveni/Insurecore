'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, EmptyState, Input, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

interface ClaimRow {
  id: string;
  claimNumber: string;
  claimType: string;
  status: string;
  claimedAmount: string;
  approvedAmount: string | null;
  incidentDate: string;
  policy: { policyNumber: string; product: { name: string } };
  evidence: Array<{ id: string }>;
}

export default function ClaimsPage() {
  const [search, setSearch] = useState('');
  const { data: claims, isLoading, error } = useQuery({
    queryKey: ['claims', search],
    queryFn: async () =>
      (await apiFetch<ClaimRow[]>(`/claims${search ? `?search=${encodeURIComponent(search)}` : ''}`)).data,
  });

  return (
    <AppShell title="Claims & Appeals">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search claim number or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Link href="/portal/claims/new">
            <Button>
              <Plus className="h-4 w-4" /> Submit New Claim
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <SkeletonRows count={4} />
        ) : error ? (
          <EmptyState title="Unable to load claims" description={(error as Error).message} />
        ) : !claims || claims.length === 0 ? (
          <EmptyState
            title="No claims submitted"
            description="Submit a claim against an active policy to begin review."
            action={
              <Link href="/portal/claims/new">
                <Button>Submit a Claim</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {claims.map((c) => (
              <Card key={c.id}>
                <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{c.claimNumber}</span>
                      <Badge status={c.status} />
                    </div>
                    <div className="text-sm text-slate-700">
                      {c.policy.policyNumber} ({c.policy.product.name}) • {c.claimType}
                    </div>
                    <div className="text-xs text-slate-500">
                      Incident: {new Date(c.incidentDate).toLocaleDateString()} • Evidence files: {c.evidence.length}
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-xs text-slate-500">Claimed</div>
                      <div className="font-bold text-slate-900">${Number(c.claimedAmount).toFixed(2)}</div>
                    </div>
                    <Link href={`/portal/claims/${c.id}`}>
                      <Button size="sm" variant="outline">
                        Open Claim
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
