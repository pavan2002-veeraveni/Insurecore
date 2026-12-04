'use client';

import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Card, CardContent, EmptyState, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

interface SettlementItem {
  id: string;
  settlementNumber: string;
  settlementAmount: string;
  payeeName: string;
  status: string;
  settledAt: string | null;
  claim: { claimNumber: string; status: string };
}

export default function SettlementsHistoryPage() {
  const { data: items, isLoading } = useQuery({
    queryKey: ['settlements'],
    queryFn: async () => (await apiFetch<SettlementItem[]>('/settlements')).data,
  });

  return (
    <AppShell title="Settlement History">
      <div className="space-y-4">
        {isLoading ? (
          <SkeletonRows count={4} />
        ) : !items || items.length === 0 ? (
          <EmptyState title="No settlements yet" description="Approved claims move here once settlement is initiated." />
        ) : (
          items.map((s) => (
            <Card key={s.id}>
              <CardContent className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{s.settlementNumber}</span>
                    <Badge status={s.status} />
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Claim {s.claim.claimNumber} • Payee: {s.payeeName}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-emerald-700">${Number(s.settlementAmount).toFixed(2)}</div>
                  {s.settledAt ? (
                    <div className="text-xs text-slate-400">Settled {new Date(s.settledAt).toLocaleDateString()}</div>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </AppShell>
  );
}
