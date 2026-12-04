'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, Input, Select, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface PolicyDetail {
  id: string;
  policyNumber: string;
  status: string;
  effectiveDate: string;
  expirationDate: string;
  deductible: string;
  annualPremium: string;
  ruleVersion: string;
  product: { name: string; exclusions: Array<{ code: string; title: string; description: string }> };
  coverages: Array<{ id: string; coverageCode: string; limitAmount: string; deductible: string; coverage: { name: string } }>;
  documents: Array<{ id: string; title: string; documentType: string; createdAt: string }>;
  endorsements: Array<{ id: string; endorsementNumber: string; endorsementType: string; description: string; status: string }>;
  renewals: Array<{ id: string; renewalNumber: string; newExpiration: string; renewalPremium: string }>;
}

export default function PolicyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { notify } = useAuth();
  const queryClient = useQueryClient();

  const [endorsementType, setEndorsementType] = useState('MODIFY_DEDUCTIBLE');
  const [endorsementDesc, setEndorsementDesc] = useState('');

  const { data: policy, isLoading, error } = useQuery({
    queryKey: ['policy', id],
    queryFn: async () => (await apiFetch<PolicyDetail>(`/policies/${id}`)).data,
  });

  const endorseMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/policies/${id}/endorsements`, {
        method: 'POST',
        body: JSON.stringify({
          endorsementType,
          description: endorsementDesc,
          requestedChanges: { note: endorsementDesc },
        }),
      }),
    onSuccess: () => {
      setEndorsementDesc('');
      queryClient.invalidateQueries({ queryKey: ['policy', id] });
      notify('Endorsement request submitted', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const renewMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/policies/${id}/renewals`, {
        method: 'POST',
        body: JSON.stringify({ termMonths: 12, notes: 'Policyholder renewal request' }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policy', id] });
      notify('Policy renewed for 12 months', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  return (
    <AppShell title="Policy Details & Endorsements">
      <div className="max-w-5xl space-y-6">
        <Link href="/portal/policies" className="text-sm font-medium text-indigo-600 hover:underline">
          ← Back to Policies
        </Link>

        {isLoading ? (
          <SkeletonRows count={4} />
        ) : error || !policy ? (
          <EmptyState title="Policy unavailable" description={(error as Error)?.message || 'Not found'} />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-900">{policy.policyNumber}</h2>
                    <Badge status={policy.status} />
                  </div>
                  <p className="text-sm text-slate-600">
                    {policy.product.name} • Rule {policy.ruleVersion}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Effective {new Date(policy.effectiveDate).toLocaleDateString()} to{' '}
                    {new Date(policy.expirationDate).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => renewMutation.mutate()} disabled={renewMutation.isPending}>
                    <RefreshCw className="h-3.5 w-3.5" /> Renew (+12 mo)
                  </Button>
                  {policy.status === 'ACTIVE' ? (
                    <Link href={`/portal/claims/new?policyId=${policy.id}`}>
                      <Button size="sm">File a Claim</Button>
                    </Link>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <h3 className="font-bold text-slate-900">Active Coverages</h3>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {policy.coverages.map((c) => (
                    <div key={c.id} className="flex justify-between border-b border-slate-100 pb-2">
                      <span className="font-medium text-slate-800">{c.coverage.name}</span>
                      <span className="font-semibold">Limit ${Number(c.limitAmount).toLocaleString()}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h3 className="font-bold text-slate-900">Policy Documents</h3>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {policy.documents.length === 0 ? (
                    <p className="text-slate-500">No documents attached.</p>
                  ) : (
                    policy.documents.map((d) => (
                      <div key={d.id} className="flex items-center justify-between rounded border border-slate-200 p-2.5">
                        <div className="flex items-center gap-2">
                          <FileText className="h-4 w-4 text-indigo-600" />
                          <span>{d.title}</span>
                        </div>
                        <Badge status={d.documentType} />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <h3 className="font-bold text-slate-900">Endorsements & Modifications</h3>
              </CardHeader>
              <CardContent className="space-y-4">
                {policy.status === 'ACTIVE' ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Select value={endorsementType} onChange={(e) => setEndorsementType(e.target.value)}>
                      <option value="MODIFY_DEDUCTIBLE">Modify Deductible</option>
                      <option value="ADD_COVERAGE">Add Coverage</option>
                      <option value="UPDATE_BENEFICIARY">Update Beneficiary</option>
                      <option value="ADDRESS_CHANGE">Address Change</option>
                    </Select>
                    <Input
                      placeholder="Describe requested endorsement..."
                      value={endorsementDesc}
                      onChange={(e) => setEndorsementDesc(e.target.value)}
                    />
                    <Button
                      onClick={() => endorseMutation.mutate()}
                      disabled={endorsementDesc.length < 5 || endorseMutation.isPending}
                    >
                      Request Endorsement
                    </Button>
                  </div>
                ) : null}

                <div className="space-y-2">
                  {policy.endorsements.map((e) => (
                    <div key={e.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm">
                      <div>
                        <span className="font-semibold">{e.endorsementNumber}</span> — {e.description}
                      </div>
                      <Badge status={e.status} />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
