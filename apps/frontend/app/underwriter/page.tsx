'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, Input, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface UnderwritingApp {
  id: string;
  applicationNumber: string;
  status: string;
  riskScore: number;
  submittedAt: string;
  quote: {
    quoteNumber: string;
    totalPremium: string;
    deductible: string;
    ruleVersion: string;
    product: { name: string };
    customer: { user: { firstName: string; lastName: string; email: string } };
  };
}

interface PendingEndorsement {
  id: string;
  endorsementNumber: string;
  endorsementType: string;
  description: string;
  premiumDelta: string;
  status: string;
  policy: {
    id: string;
    policyNumber: string;
    product: { name: string };
    customer: { user: { firstName: string; lastName: string; email: string } };
  };
}

export default function UnderwriterPortalPage() {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [endReasons, setEndReasons] = useState<Record<string, string>>({});

  const { data: apps, isLoading } = useQuery({
    queryKey: ['underwriting-apps'],
    queryFn: async () => (await apiFetch<UnderwritingApp[]>('/underwriting/applications')).data,
  });

  const { data: pendingEndorsements } = useQuery({
    queryKey: ['pending-endorsements'],
    queryFn: async () => (await apiFetch<PendingEndorsement[]>('/policies/endorsements/pending')).data,
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision, reason }: { id: string; decision: 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED'; reason: string }) =>
      apiFetch(`/underwriting/applications/${id}/decisions`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['underwriting-apps'] });
      notify('Underwriting decision recorded', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const decideEndorsementMutation = useMutation({
    mutationFn: ({
      policyId,
      endorsementId,
      decision,
      reason,
    }: {
      policyId: string;
      endorsementId: string;
      decision: 'APPROVED' | 'REJECTED';
      reason: string;
    }) =>
      apiFetch(`/policies/${policyId}/endorsements/${endorsementId}`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pending-endorsements'] });
      notify('Policy endorsement decision recorded', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  return (
    <AppShell title="Underwriting Review Queue">
      <div className="space-y-6">
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900">Underwriting Applications</h2>
          {isLoading ? (
            <SkeletonRows count={4} />
          ) : !apps || apps.length === 0 ? (
            <EmptyState title="Queue empty" description="No underwriting applications pending review." />
          ) : (
            apps.map((app) => {
              const reason = reasons[app.id] || '';
              const finalized = ['APPROVED', 'REJECTED'].includes(app.status);
              return (
                <Card key={app.id}>
                  <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{app.applicationNumber}</span>
                      <Badge status={app.status} />
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        Risk Score: {app.riskScore}/100
                      </span>
                    </div>
                    <div className="text-sm font-bold text-indigo-700">
                      Quoted: ${Number(app.quote.totalPremium).toFixed(2)} (Rule {app.quote.ruleVersion})
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="text-sm text-slate-700">
                      <strong>Applicant:</strong> {app.quote.customer.user.firstName} {app.quote.customer.user.lastName} (
                      {app.quote.customer.user.email}) • <strong>Product:</strong> {app.quote.product.name} •{' '}
                      <strong>Deductible:</strong> ${Number(app.quote.deductible).toFixed(2)}
                    </div>

                    {!finalized ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Input
                          placeholder="Decision reason (min 5 chars)..."
                          value={reason}
                          onChange={(e) => setReasons((prev) => ({ ...prev, [app.id]: e.target.value }))}
                        />
                        <div className="flex gap-2 shrink-0">
                          <Button
                            size="sm"
                            disabled={reason.length < 5 || decideMutation.isPending}
                            onClick={() => decideMutation.mutate({ id: app.id, decision: 'APPROVED', reason })}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={reason.length < 5 || decideMutation.isPending}
                            onClick={() => decideMutation.mutate({ id: app.id, decision: 'INFO_REQUESTED', reason })}
                          >
                            Request Info
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={reason.length < 5 || decideMutation.isPending}
                            onClick={() => decideMutation.mutate({ id: app.id, decision: 'REJECTED', reason })}
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        <Card>
          <CardHeader>
            <h2 className="font-bold text-slate-900">Pending Policy Endorsements</h2>
          </CardHeader>
          <CardContent className="space-y-3">
            {!pendingEndorsements || pendingEndorsements.length === 0 ? (
              <p className="text-sm text-slate-500">No pending endorsements requiring underwriting review.</p>
            ) : (
              pendingEndorsements.map((end) => {
                const reason = endReasons[end.id] || '';
                return (
                  <div key={end.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{end.endorsementNumber}</span>
                        <Badge status={end.status} />
                        <span className="text-xs text-slate-500">{end.endorsementType}</span>
                      </div>
                      <span className="text-xs font-medium text-slate-600">
                        Policy {end.policy.policyNumber} ({end.policy.product.name})
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">{end.description}</p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        placeholder="Endorsement decision reason (min 5 chars)..."
                        value={reason}
                        onChange={(e) => setEndReasons((prev) => ({ ...prev, [end.id]: e.target.value }))}
                      />
                      <div className="flex gap-2 shrink-0">
                        <Button
                          size="sm"
                          disabled={reason.length < 5 || decideEndorsementMutation.isPending}
                          onClick={() =>
                            decideEndorsementMutation.mutate({
                              policyId: end.policy.id,
                              endorsementId: end.id,
                              decision: 'APPROVED',
                              reason,
                            })
                          }
                        >
                          Approve Endorsement
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={reason.length < 5 || decideEndorsementMutation.isPending}
                          onClick={() =>
                            decideEndorsementMutation.mutate({
                              policyId: end.policy.id,
                              endorsementId: end.id,
                              decision: 'REJECTED',
                              reason,
                            })
                          }
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
