'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, Input } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function ProfilePage() {
  const { user, refreshUser, notify } = useAuth();
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postalCode, setPostalCode] = useState('');

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!user?.customerId) throw new Error('No customer profile linked');
      return apiFetch(`/customers/${user.customerId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(phone ? { phone } : {}),
          ...(line1 && city && state && postalCode
            ? { address: { line1, city, state, postalCode } }
            : {}),
        }),
      });
    },
    onSuccess: async () => {
      await refreshUser();
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      notify('Profile updated', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  return (
    <AppShell title="My Policyholder Profile">
      <div className="max-w-3xl space-y-6">
        <Card>
          <CardHeader>
            <h2 className="font-bold text-slate-900">Account Identity</h2>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-sm">
            <div>
              <div className="text-slate-500">Full Name</div>
              <div className="font-semibold text-slate-900">
                {user?.firstName} {user?.lastName}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Email</div>
              <div className="font-semibold text-slate-900">{user?.email}</div>
            </div>
            <div>
              <div className="text-slate-500">Roles</div>
              <div className="mt-1 flex gap-1">
                {user?.roles.map((r) => (
                  <Badge key={r} status={r} />
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-bold text-slate-900">Update Contact & Primary Address</h2>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Input placeholder="Address line 1" value={line1} onChange={(e) => setLine1(e.target.value)} />
            <div className="grid grid-cols-3 gap-3">
              <Input placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
              <Input placeholder="State" value={state} onChange={(e) => setState(e.target.value)} />
              <Input placeholder="Postal Code" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} />
            </div>
            <Button onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Saving...' : 'Save Profile Changes'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
