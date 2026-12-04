'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Button, Card, CardContent, CardHeader, Input, Select } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface PolicyOption {
  id: string;
  policyNumber: string;
  status: string;
  product: { name: string };
  coverages: Array<{ coverageCode: string }>;
}

function NewClaimInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { notify } = useAuth();

  const { data: policies } = useQuery({
    queryKey: ['policies-for-claim'],
    queryFn: async () => (await apiFetch<PolicyOption[]>('/policies')).data,
  });

  const activePolicies = (policies || []).filter((p) => p.status === 'ACTIVE');
  const [policyId, setPolicyId] = useState(params.get('policyId') || '');
  const [claimType, setClaimType] = useState('AUTO_COLLISION');
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 16));
  const [incidentLocation, setIncidentLocation] = useState('Boston, MA');
  const [claimedAmount, setClaimedAmount] = useState(2500);
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!policyId && activePolicies.length > 0) {
      setPolicyId(activePolicies[0].id);
      if (activePolicies[0].coverages[0]) {
        setClaimType(activePolicies[0].coverages[0].coverageCode);
      }
    }
  }, [activePolicies.length]);

  const submitClaimMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string }>('/claims', {
        method: 'POST',
        idempotencyKey: `ui-claim-${policyId}-${incidentDate}-${claimedAmount}`,
        body: JSON.stringify({
          policyId,
          claimType,
          incidentDate: new Date(incidentDate).toISOString(),
          incidentLocation,
          claimedAmount: Number(claimedAmount),
          description,
          submitImmediately: true,
        }),
      }),
    onSuccess: (res) => {
      notify('Claim submitted! Please upload supporting evidence.', 'success');
      router.push(`/portal/claims/${res.data.id}`);
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <h2 className="font-bold text-slate-900">Submit Insurance Claim</h2>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Active Policy</label>
          <Select value={policyId} onChange={(e) => setPolicyId(e.target.value)}>
            {activePolicies.map((p) => (
              <option key={p.id} value={p.id}>
                {p.policyNumber} — {p.product.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Claim / Coverage Type</label>
            <Input value={claimType} onChange={(e) => setClaimType(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Claimed Amount ($)</label>
            <Input
              type="number"
              min={1}
              value={claimedAmount}
              onChange={(e) => setClaimedAmount(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Incident Date & Time</label>
            <Input type="datetime-local" value={incidentDate} onChange={(e) => setIncidentDate(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Incident Location</label>
            <Input value={incidentLocation} onChange={(e) => setIncidentLocation(e.target.value)} />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Incident Description</label>
          <textarea
            className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            rows={4}
            placeholder="Describe what happened..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <Button
          onClick={() => submitClaimMutation.mutate()}
          disabled={!policyId || description.length < 10 || submitClaimMutation.isPending}
        >
          {submitClaimMutation.isPending ? 'Submitting...' : 'Submit Claim'}
        </Button>
      </CardContent>
    </Card>
  );
}

export default function NewClaimPage() {
  return (
    <AppShell title="Submit a Claim">
      <Suspense fallback={<div className="text-sm text-slate-500">Loading claim form...</div>}>
        <NewClaimInner />
      </Suspense>
    </AppShell>
  );
}
