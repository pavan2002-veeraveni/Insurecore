'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface FinanceSettlement {
  id: string;
  settlementNumber: string;
  settlementAmount: string;
  payeeName: string;
  payeeAccountRef: string;
  status: string;
  claim: { claimNumber: string };
}

interface PaymentRecord {
  id: string;
  paymentNumber: string;
  amount: string;
  paymentMethod: string;
  providerRef: string;
  status: string;
  settlement: { settlementNumber: string; claim: { claimNumber: string } };
  reconciliation: Array<{ status: string }>;
}

export default function FinancePortalPage() {
  const { notify } = useAuth();
  const queryClient = useQueryClient();

  const { data: settlements, isLoading: sLoading } = useQuery({
    queryKey: ['finance-settlements'],
    queryFn: async () => (await apiFetch<FinanceSettlement[]>('/settlements?limit=50')).data,
  });

  const { data: payments, isLoading: pLoading } = useQuery({
    queryKey: ['finance-payments'],
    queryFn: async () => (await apiFetch<PaymentRecord[]>('/payments?limit=50')).data,
  });

  const payoutMutation = useMutation({
    mutationFn: ({ id, simulateFailure }: { id: string; simulateFailure: boolean }) =>
      apiFetch(`/settlements/${id}/process`, {
        method: 'POST',
        idempotencyKey: `fin-pay-${id}-${simulateFailure ? 'fail' : 'ok'}`,
        body: JSON.stringify({ paymentMethod: 'ACH_SANDBOX', simulateFailure }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['finance-settlements'] });
      queryClient.invalidateQueries({ queryKey: ['finance-payments'] });
      notify('Sandbox payout processed', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const reconcileMutation = useMutation({
    mutationFn: (p: PaymentRecord) =>
      apiFetch('/payments/reconcile', {
        method: 'POST',
        body: JSON.stringify({ paymentId: p.id, settledAmount: Number(p.amount) }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['finance-payments'] });
      notify('Payment reconciled as MATCHED', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  return (
    <AppShell title="Finance & Sandbox Settlement Payouts">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <h2 className="font-bold text-slate-900">Settlement Queue</h2>
          </CardHeader>
          <CardContent>
            {sLoading ? (
              <SkeletonRows count={3} />
            ) : !settlements || settlements.length === 0 ? (
              <EmptyState title="No settlements" description="Approved claims will appear here once initiated." />
            ) : (
              <div className="space-y-3">
                {settlements.map((s) => (
                  <div key={s.id} className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{s.settlementNumber}</span>
                        <Badge status={s.status} />
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        Claim {s.claim.claimNumber} • Payee: {s.payeeName} ({s.payeeAccountRef})
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-emerald-700 mr-2">
                        ${Number(s.settlementAmount).toFixed(2)}
                      </span>
                      {s.status === 'PENDING' || s.status === 'FAILED' ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() => payoutMutation.mutate({ id: s.id, simulateFailure: false })}
                            disabled={payoutMutation.isPending}
                          >
                            Execute Sandbox Payout
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => payoutMutation.mutate({ id: s.id, simulateFailure: true })}
                            disabled={payoutMutation.isPending}
                          >
                            Simulate Gateway Failure
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-bold text-slate-900">Payment Ledger & Reconciliation</h2>
          </CardHeader>
          <CardContent>
            {pLoading ? (
              <SkeletonRows count={3} />
            ) : (
              <div className="space-y-3">
                {(payments || []).map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{p.paymentNumber}</span>
                        <Badge status={p.status} />
                        {p.reconciliation[0] ? <Badge status={p.reconciliation[0].status} /> : null}
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.settlement.settlementNumber} • Ref: {p.providerRef} • {p.paymentMethod}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold">${Number(p.amount).toFixed(2)}</span>
                      {p.status === 'SUCCEEDED' && p.reconciliation.length === 0 ? (
                        <Button size="sm" variant="outline" onClick={() => reconcileMutation.mutate(p)}>
                          Reconcile
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
