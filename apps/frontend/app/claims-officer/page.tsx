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
  assessments?: Array<{ id: string; recommendedAmount: string; fraudRiskFlag: boolean }>;
  appeals?: Array<{ id: string; appealNumber: string; status: string; reason: string }>;
  settlement: { id: string; settlementNumber: string } | null;
}

export default function ClaimsOfficerPortalPage() {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [findingsMap, setFindingsMap] = useState<Record<string, string>>({});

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

  const assessMutation = useMutation({
    mutationFn: ({ id, findings, recommendedAmount }: { id: string; findings: string; recommendedAmount: number }) =>
      apiFetch(`/claims/${id}/assess`, {
        method: 'POST',
        body: JSON.stringify({
          findings,
          recommendedAmount,
          coverageVerified: true,
          fraudRiskFlag: false,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['officer-claims'] });
      notify('Specialist assessment recorded', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const appealDecisionMutation = useMutation({
    mutationFn: ({
      claimId,
      appealId,
      decision,
      reason,
      approvedAmount,
    }: {
      claimId: string;
      appealId: string;
      decision: 'APPEAL_APPROVED' | 'APPEAL_REJECTED';
      reason: string;
      approvedAmount?: number;
    }) =>
      apiFetch(`/claims/${claimId}/appeals/${appealId}/decisions`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason, ...(approvedAmount ? { approvedAmount } : {}) }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['officer-claims'] });
      notify('Appeal decision recorded', 'success');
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

  const rows = claims || [];
  const kpis = {
    total: rows.length,
    underReview: rows.filter((c) => ['SUBMITTED', 'VALIDATING', 'UNDER_REVIEW', 'ASSESSMENT_REQUIRED'].includes(c.status)).length,
    awaitingEvidence: rows.filter((c) => c.status === 'AWAITING_EVIDENCE').length,
    approved: rows.filter((c) => ['APPROVED', 'SETTLEMENT_PENDING', 'SETTLED'].includes(c.status)).length,
    appeals: rows.filter((c) => c.status.startsWith('APPEAL_')).length,
  };

  return (
    <AppShell title="Claims Officer Workbench">
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card><CardContent><div className="text-xs text-slate-500">Total Claims</div><div className="text-xl font-bold">{kpis.total}</div></CardContent></Card>
          <Card><CardContent><div className="text-xs text-slate-500">In Review</div><div className="text-xl font-bold text-amber-700">{kpis.underReview}</div></CardContent></Card>
          <Card><CardContent><div className="text-xs text-slate-500">Awaiting Evidence</div><div className="text-xl font-bold text-rose-700">{kpis.awaitingEvidence}</div></CardContent></Card>
          <Card><CardContent><div className="text-xs text-slate-500">Approved / Settled</div><div className="text-xl font-bold text-emerald-700">{kpis.approved}</div></CardContent></Card>
          <Card><CardContent><div className="text-xs text-slate-500">Active Appeals</div><div className="text-xl font-bold text-indigo-700">{kpis.appeals}</div></CardContent></Card>
        </div>

        {isLoading ? (
          <SkeletonRows count={5} />
        ) : (
          rows.map((c) => {
            const reason = reasons[c.id] || '';
            const amt = amounts[c.id] || c.claimedAmount;
            const findings = findingsMap[c.id] || '';
            const pendingAppeal = (c.appeals || []).find((a) =>
              ['APPEAL_SUBMITTED', 'APPEAL_UNDER_REVIEW'].includes(a.status)
            );
            return (
              <Card key={c.id}>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link href={`/portal/claims/${c.id}`} className="font-bold text-indigo-700 hover:underline">
                      {c.claimNumber}
                    </Link>
                    <Badge status={c.status} />
                    <span className="text-xs text-slate-500">
                      Evidence: {c.evidence.length} • Assessments: {(c.assessments || []).length}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    Claimed: ${Number(c.claimedAmount).toFixed(2)} • Policy {c.policy.policyNumber}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="text-xs text-slate-600">
                    Policyholder: {c.customer.user.firstName} {c.customer.user.lastName}
                  </div>

                  {['SUBMITTED', 'VALIDATING', 'UNDER_REVIEW', 'ASSESSMENT_REQUIRED', 'AWAITING_EVIDENCE'].includes(
                    c.status
                  ) ? (
                    <div className="space-y-2">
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

                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center pt-1">
                        <Input
                          placeholder="Assessment findings (min 10 chars)..."
                          value={findings}
                          onChange={(e) => setFindingsMap((prev) => ({ ...prev, [c.id]: e.target.value }))}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={findings.length < 10 || assessMutation.isPending}
                          onClick={() =>
                            assessMutation.mutate({
                              id: c.id,
                              findings,
                              recommendedAmount: Number(amt),
                            })
                          }
                        >
                          Record Assessment
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {pendingAppeal ? (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
                      <div className="text-xs font-semibold text-indigo-900">
                        Appeal {pendingAppeal.appealNumber}: {pendingAppeal.reason}
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Input
                          placeholder="Appeal review reason (min 5 chars)..."
                          value={reason}
                          onChange={(e) => setReasons((prev) => ({ ...prev, [c.id]: e.target.value }))}
                        />
                        <Button
                          size="sm"
                          disabled={reason.length < 5}
                          onClick={() =>
                            appealDecisionMutation.mutate({
                              claimId: c.id,
                              appealId: pendingAppeal.id,
                              decision: 'APPEAL_APPROVED',
                              reason,
                              approvedAmount: Number(amt),
                            })
                          }
                        >
                          Uphold Appeal
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={reason.length < 5}
                          onClick={() =>
                            appealDecisionMutation.mutate({
                              claimId: c.id,
                              appealId: pendingAppeal.id,
                              decision: 'APPEAL_REJECTED',
                              reason,
                            })
                          }
                        >
                          Deny Appeal
                        </Button>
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
