'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, Input, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface OfficerClaimRow {
  id: string;
  claimNumber: string;
  claimType: string;
  status: string;
  claimedAmount: string;
  approvedAmount: string | null;
  customer: { user: { firstName: string; lastName: string } };
  policy: { policyNumber: string };
  evidence: Array<{ id: string }>;
  settlement: { id: string; settlementNumber: string } | null;
}

export default function ClaimsOfficerPortalPage() {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  const { data: claims, isLoading } = useQuery({
    queryKey: ['officer-claims'],
    queryFn: async () => (await apiFetch<OfficerClaimRow[]>('/claims?limit=50')).data,
  });

  const decideMutation = useMutation({
    mutationFn: ({
      id,
      targetStatus,
      reason,
      approvedAmount,
    }: {
      id: string;
      targetStatus: string;
      reason: string;
      approvedAmount?: number;
    }) =>
      apiFetch(`/claims/${id}/decisions`, {
        method: 'POST',
        idempotencyKey: `officer-decide-${id}-${targetStatus}`,
        body: JSON.stringify({ targetStatus, reason, ...(approvedAmount ? { approvedAmount } : {}) }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['officer-claims'] });
      notify('Claim workflow transitioned', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const initiateSettlementMutation = useMutation({
    mutationFn: (c: OfficerClaimRow) =>
      apiFetch('/settlements', {
        method: 'POST',
        body: JSON.stringify({
          claimId: c.id,
          settlementAmount: Number(c.approvedAmount || c.claimedAmount),
          payeeName: `${c.customer.user.firstName} ${c.customer.user.lastName}`,
          payeeAccountRef: `SANDBOX-ACCT-${c.policy.policyNumber}`,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['officer-claims'] });
      queryClient.invalidateQueries({ queryKey: ['settlements'] });
      notify('Settlement initiated for Finance disbursement', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  return (
    <AppShell title="Claims Officer Workbench">
      <div className="space-y-4">
        {isLoading ? (
          <SkeletonRows count={5} />
        ) : (
          (claims || []).map((c) => {
            const reason = reasons[c.id] || '';
            const amt = amounts[c.id] || c.claimedAmount;
            return (
              <Card key={c.id}>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link href={`/portal/claims/${c.id}`} className="font-bold text-indigo-700 hover:underline">
                      {c.claimNumber}
                    </Link>
                    <Badge status={c.status} />
                    <span className="text-xs text-slate-500">Evidence: {c.evidence.length} files</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    Claimed: ${Number(c.claimedAmount).toFixed(2)} • Policy {c.policy.policyNumber}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="text-xs text-slate-600">
                    Policyholder: {c.customer.user.firstName} {c.customer.user.lastName}
                  </div>

                  {['SUBMITTED', 'VALIDATING', 'UNDER_REVIEW', 'AWAITING_EVIDENCE'].includes(c.status) ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        placeholder="Decision reason..."
                        value={reason}
                        onChange={(e) => setReasons((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <Input
                        className="sm:w-32"
                        type="number"
                        value={amt}
                        onChange={(e) => setAmounts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {c.status === 'SUBMITTED' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              decideMutation.mutate({
                                id: c.id,
                                targetStatus: 'VALIDATING',
                                reason: reason || 'Validating policy coverage',
                              })
                            }
                          >
                            Validate
                          </Button>
                        ) : null}
                        {c.status === 'VALIDATING' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              decideMutation.mutate({
                                id: c.id,
                                targetStatus: 'UNDER_REVIEW',
                                reason: reason || 'Assigned to officer review',
                              })
                            }
                          >
                            Start Review
                          </Button>
                        ) : null}
                        {c.status === 'UNDER_REVIEW' ? (
                          <>
                            <Button
                              size="sm"
                              disabled={reason.length < 5}
                              onClick={() =>
                                decideMutation.mutate({
                                  id: c.id,
                                  targetStatus: 'APPROVED',
                                  reason,
                                  approvedAmount: Number(amt),
                                })
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={reason.length < 5}
                              onClick={() =>
                                decideMutation.mutate({
                                  id: c.id,
                                  targetStatus: 'AWAITING_EVIDENCE',
                                  reason,
                                })
                              }
                            >
                              Request Evidence
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={reason.length < 5}
                              onClick={() =>
                                decideMutation.mutate({
                                  id: c.id,
                                  targetStatus: 'REJECTED',
                                  reason,
                                })
                              }
                            >
                              Reject
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {(c.status === 'APPROVED' || c.status === 'APPEAL_APPROVED') && !c.settlement ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => initiateSettlementMutation.mutate(c)}
                      disabled={initiateSettlementMutation.isPending}
                    >
                      Initiate Settlement (${Number(c.approvedAmount || c.claimedAmount).toFixed(2)})
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </AppShell>
  );
}
