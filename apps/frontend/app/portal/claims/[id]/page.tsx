'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileUp } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, SkeletonRows } from '@/components/ui/primitives';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface ClaimDetail {
  id: string;
  claimNumber: string;
  claimType: string;
  status: string;
  incidentDate: string;
  incidentLocation: string;
  description: string;
  claimedAmount: string;
  eligibleAmount: string | null;
  approvedAmount: string | null;
  deductibleApplied: string | null;
  policy: { policyNumber: string; product: { name: string } };
  evidence: Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: string }>;
  assessments: Array<{ id: string; findings: string; recommendedAmount: string; createdAt: string }>;
  decisions: Array<{ id: string; decision: string; reason: string; approvedAmount: string | null; createdAt: string }>;
  appeals: Array<{ id: string; appealNumber: string; status: string; reason: string; decisionReason: string | null }>;
  statusHistory: Array<{ id: string; previousStatus: string | null; newStatus: string; reason: string; createdAt: string }>;
  settlement: { id: string; settlementNumber: string; status: string; settlementAmount: string } | null;
}

export default function ClaimDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [appealReason, setAppealReason] = useState('');
  const [uploading, setUploading] = useState(false);

  const { data: claim, isLoading, error } = useQuery({
    queryKey: ['claim', id],
    queryFn: async () => (await apiFetch<ClaimDetail>(`/claims/${id}`)).data,
  });

  const appealMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/claims/${id}/appeals`, {
        method: 'POST',
        body: JSON.stringify({ reason: appealReason }),
      }),
    onSuccess: () => {
      setAppealReason('');
      queryClient.invalidateQueries({ queryKey: ['claim', id] });
      notify('Claim appeal submitted', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await apiFetch(`/claims/${id}/evidence`, { method: 'POST', body: formData });
      await queryClient.invalidateQueries({ queryKey: ['claim', id] });
      notify(`Uploaded ${file.name}`, 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(evidenceId: string) {
    try {
      const { data } = await apiFetch<{ downloadUrl: string }>(`/claims/${id}/evidence/${evidenceId}/download-url`);
      const fullUrl = `${API_BASE_URL.replace(/\/api\/v1$/, '')}${data.downloadUrl}`;
      window.open(fullUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }

  return (
    <AppShell title="Claim Details & Evidence">
      <div className="max-w-5xl space-y-6">
        <Link href="/portal/claims" className="text-sm font-medium text-indigo-600 hover:underline">
          ← Back to Claims
        </Link>

        {isLoading ? (
          <SkeletonRows count={4} />
        ) : error || !claim ? (
          <EmptyState title="Claim not accessible" description={(error as Error)?.message || 'Not found'} />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-900">{claim.claimNumber}</h2>
                    <Badge status={claim.status} />
                  </div>
                  <p className="text-sm text-slate-600 mt-1">
                    Policy {claim.policy.policyNumber} ({claim.policy.product.name}) • {claim.incidentLocation}
                  </p>
                  <p className="mt-2 text-sm text-slate-800">{claim.description}</p>
                </div>
                <div className="text-left sm:text-right space-y-1 shrink-0">
                  <div className="text-xs text-slate-500">Claimed: ${Number(claim.claimedAmount).toFixed(2)}</div>
                  {claim.eligibleAmount ? (
                    <div className="text-xs text-slate-500">Eligible Estimate: ${Number(claim.eligibleAmount).toFixed(2)}</div>
                  ) : null}
                  {claim.approvedAmount ? (
                    <div className="text-base font-bold text-emerald-700">
                      Approved: ${Number(claim.approvedAmount).toFixed(2)}
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Supporting Evidence (PDF, PNG, JPEG, WEBP)</h3>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">
                  <FileUp className="h-3.5 w-3.5" />
                  <span>{uploading ? 'Uploading...' : 'Upload Evidence'}</span>
                  <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={handleFileUpload} />
                </label>
              </CardHeader>
              <CardContent className="space-y-2">
                {claim.evidence.length === 0 ? (
                  <p className="text-sm text-slate-500">No evidence uploaded yet. Supporting evidence is required before approval.</p>
                ) : (
                  claim.evidence.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm">
                      <div>
                        <div className="font-medium text-slate-900">{ev.fileName}</div>
                        <div className="text-xs text-slate-500">
                          {ev.mimeType} • {(ev.sizeBytes / 1024).toFixed(1)} KB
                        </div>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => handleDownload(ev.id)}>
                        <Download className="h-3.5 w-3.5" /> Signed Download
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {claim.status === 'REJECTED' ? (
              <Card className="border-amber-300 bg-amber-50/40">
                <CardHeader>
                  <h3 className="font-bold text-amber-950">Appeal Rejected Claim</h3>
                </CardHeader>
                <CardContent className="space-y-3">
                  <textarea
                    className="w-full rounded-lg border border-amber-300 bg-white p-3 text-sm"
                    rows={3}
                    placeholder="Provide justification and reference supplemental evidence for your appeal..."
                    value={appealReason}
                    onChange={(e) => setAppealReason(e.target.value)}
                  />
                  <Button onClick={() => appealMutation.mutate()} disabled={appealReason.length < 10 || appealMutation.isPending}>
                    Submit Claim Appeal
                  </Button>
                </CardContent>
              </Card>
            ) : null}

            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <h3 className="font-bold text-slate-900">Decisions & Appeals</h3>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {claim.decisions.map((d) => (
                    <div key={d.id} className="rounded border border-slate-200 p-3">
                      <Badge status={d.decision} />
                      <p className="mt-1 text-slate-700">{d.reason}</p>
                    </div>
                  ))}
                  {claim.appeals.map((a) => (
                    <div key={a.id} className="rounded border border-indigo-200 bg-indigo-50/40 p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{a.appealNumber}</span>
                        <Badge status={a.status} />
                      </div>
                      <p className="mt-1 text-slate-700">{a.reason}</p>
                      {a.decisionReason ? <p className="mt-1 text-xs text-slate-600">Review: {a.decisionReason}</p> : null}
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h3 className="font-bold text-slate-900">Status Transition History</h3>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {claim.statusHistory.map((h) => (
                    <div key={h.id} className="border-l-2 border-indigo-400 pl-3 py-1">
                      <div className="font-semibold text-slate-900">
                        {h.previousStatus ? `${h.previousStatus} → ` : ''}
                        {h.newStatus}
                      </div>
                      <div className="text-slate-600">{h.reason}</div>
                      <div className="text-slate-400">{new Date(h.createdAt).toLocaleString()}</div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
