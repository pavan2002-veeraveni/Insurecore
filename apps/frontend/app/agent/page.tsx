'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, Input, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface AssignmentItem {
  id: string;
  customer: {
    id: string;
    customerNumber: string;
    identityStatus: string;
    user: { firstName: string; lastName: string; email: string };
    policies: Array<{ id: string; policyNumber: string; status: string; expirationDate: string }>;
  };
}

export default function AgentPortalPage() {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');

  const { data: assignments, isLoading } = useQuery({
    queryKey: ['agent-assignments'],
    queryFn: async () => (await apiFetch<AssignmentItem[]>('/agents/assignments')).data,
  });

  const createCustomerMutation = useMutation({
    mutationFn: () =>
      apiFetch('/customers', {
        method: 'POST',
        body: JSON.stringify({ email, firstName, lastName, riskSegment: 'STANDARD' }),
      }),
    onSuccess: () => {
      setEmail('');
      setFirstName('');
      setLastName('');
      queryClient.invalidateQueries({ queryKey: ['agent-assignments'] });
      notify('Customer registered and assigned to your book', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const verifyIdentityMutation = useMutation({
    mutationFn: (customerId: string) => apiFetch(`/customers/${customerId}/verify-identity`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agent-assignments'] });
      notify('Mock KYC identity check completed', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  return (
    <AppShell title="Agent Workspace">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <h2 className="font-bold text-slate-900">Register & Assign New Customer</h2>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-4">
            <Input placeholder="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            <Input placeholder="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
            <Input placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button
              onClick={() => createCustomerMutation.mutate()}
              disabled={!email || !firstName || !lastName || createCustomerMutation.isPending}
            >
              Register Customer
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-bold text-slate-900">Assigned Customers & Renewals</h2>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <SkeletonRows count={3} />
            ) : (
              <div className="space-y-3">
                {(assignments || []).map((a) => (
                  <div key={a.id} className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {a.customer.user.firstName} {a.customer.user.lastName}
                        </span>
                        <span className="text-xs font-mono text-slate-500">{a.customer.customerNumber}</span>
                        <Badge status={a.customer.identityStatus} />
                      </div>
                      <div className="text-xs text-slate-500">{a.customer.user.email}</div>
                      <div className="mt-1 flex flex-wrap gap-2">
                        {a.customer.policies.map((pol) => (
                          <span key={pol.id} className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                            {pol.policyNumber} ({pol.status}) • Exp {new Date(pol.expirationDate).toLocaleDateString()}
                          </span>
                        ))}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => verifyIdentityMutation.mutate(a.customer.id)}>
                      Run Mock KYC
                    </Button>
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
