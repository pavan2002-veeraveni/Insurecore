'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, Input, Select, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface ReportsResponse {
  analytics: {
    advisory_only?: boolean;
    summary?: {
      total_claims: number;
      total_claimed_amount: string;
      approval_rate_percent: number;
      claims_by_product: Array<{ product_name: string; count: number; total_claimed: string }>;
      claims_by_status: Record<string, number>;
    };
    anomalies?: {
      anomalies: Array<{
        claim_number: string;
        severity: string;
        claimed_amount: string;
        indicator_codes: string[];
      }>;
    };
  };
  platformTotals: {
    usersCount: number;
    customersCount: number;
    policiesByStatus: Array<{ status: string; _count: { _all: number } }>;
  };
}

interface AuditItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorRole: string;
  reason: string | null;
  createdAt: string;
  actor: { email: string } | null;
}

interface AdminUserRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  roles: string[];
}

interface AdminProductRow {
  id: string;
  code: string;
  name: string;
  category: string;
  basePremium: string;
  isActive: boolean;
}

interface AdminCoverageRow {
  id: string;
  code: string;
  name: string;
  defaultLimit: string;
  baseRate: string;
  isOptional: boolean;
}

export default function AdminPortalPage() {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [prodCode, setProdCode] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('AUTO');
  const [prodBase, setProdBase] = useState(500);
  const [covCode, setCovCode] = useState('');
  const [covName, setCovName] = useState('');
  const [covLimit, setCovLimit] = useState(25000);
  const [covRate, setCovRate] = useState(120);

  const { data: report, isLoading: repLoading } = useQuery({
    queryKey: ['admin-reports'],
    queryFn: async () => (await apiFetch<ReportsResponse>('/analytics/reports')).data,
  });

  const { data: auditLogs, isLoading: auditLoading } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: async () => (await apiFetch<AuditItem[]>('/audit-logs?limit=20')).data,
  });

  const { data: users } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await apiFetch<AdminUserRow[]>('/users?limit=50')).data,
  });

  const { data: products } = useQuery({
    queryKey: ['admin-products'],
    queryFn: async () => (await apiFetch<AdminProductRow[]>('/products?includeInactive=true')).data,
  });

  const { data: coverages } = useQuery({
    queryKey: ['admin-coverages'],
    queryFn: async () => (await apiFetch<AdminCoverageRow[]>('/coverages', { skipAuth: true })).data,
  });

  const createProductMutation = useMutation({
    mutationFn: () =>
      apiFetch('/products', {
        method: 'POST',
        body: JSON.stringify({
          code: prodCode,
          name: prodName,
          category: prodCategory,
          description: `${prodName} enterprise coverage plan`,
          basePremium: Number(prodBase),
          minDeductible: 250,
          maxDeductible: 5000,
        }),
      }),
    onSuccess: () => {
      setProdCode('');
      setProdName('');
      queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      notify('Product created and audited', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const createCoverageMutation = useMutation({
    mutationFn: () =>
      apiFetch('/coverages', {
        method: 'POST',
        body: JSON.stringify({
          code: covCode,
          name: covName,
          description: `${covName} coverage benefit`,
          defaultLimit: Number(covLimit),
          baseRate: Number(covRate),
          isOptional: true,
        }),
      }),
    onSuccess: () => {
      setCovCode('');
      setCovName('');
      queryClient.invalidateQueries({ queryKey: ['admin-coverages'] });
      notify('Coverage definition added', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const toggleProductMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/products/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      notify('Product status updated', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const toggleUserMutation = useMutation({
    mutationFn: ({ id, roles, isActive }: { id: string; roles: string[]; isActive: boolean }) =>
      apiFetch(`/users/${id}/roles`, {
        method: 'PATCH',
        body: JSON.stringify({ roles, isActive }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      notify('User access updated and audited', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const chartData = Object.entries(report?.analytics?.summary?.claims_by_status || {}).map(([status, count]) => ({
    status,
    count,
  }));

  return (
    <AppShell title="Administrator & Audit Governance">
      <div className="space-y-6">
        {repLoading ? (
          <SkeletonRows count={3} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent>
                  <div className="text-xs text-slate-500">Registered Users</div>
                  <div className="mt-1 text-2xl font-bold">{report?.platformTotals.usersCount ?? 0}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent>
                  <div className="text-xs text-slate-500">Customers</div>
                  <div className="mt-1 text-2xl font-bold">{report?.platformTotals.customersCount ?? 0}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent>
                  <div className="text-xs text-slate-500">Claims Analyzed (Advisory)</div>
                  <div className="mt-1 text-2xl font-bold">{report?.analytics?.summary?.total_claims ?? 0}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent>
                  <div className="text-xs text-slate-500">Approval Rate</div>
                  <div className="mt-1 text-2xl font-bold">{report?.analytics?.summary?.approval_rate_percent ?? 0}%</div>
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <h2 className="font-bold text-slate-900">Claims Distribution by Status</h2>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h2 className="font-bold text-slate-900">Advisory Anomaly Indicators (No Auto-Decision)</h2>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {(report?.analytics?.anomalies?.anomalies || []).length === 0 ? (
                    <p className="text-slate-500">No anomalies flagged.</p>
                  ) : (
                    (report?.analytics?.anomalies?.anomalies || []).map((a) => (
                      <div key={a.claim_number} className="flex items-center justify-between rounded border border-slate-200 p-3">
                        <div>
                          <div className="font-semibold">{a.claim_number}</div>
                          <div className="text-xs text-slate-500">{a.indicator_codes.join(', ')}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold">${a.claimed_amount}</span>
                          <Badge status={a.severity} />
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <h2 className="font-bold text-slate-900">Insurance Product Management</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-5">
                <Input placeholder="Code (e.g. LIFE_V1)" value={prodCode} onChange={(e) => setProdCode(e.target.value)} />
                <Input placeholder="Product Name" value={prodName} onChange={(e) => setProdName(e.target.value)} />
                <Select value={prodCategory} onChange={(e) => setProdCategory(e.target.value)}>
                  <option value="AUTO">AUTO</option>
                  <option value="PROPERTY">PROPERTY</option>
                  <option value="HEALTH">HEALTH</option>
                  <option value="CYBER">CYBER</option>
                  <option value="LIFE">LIFE</option>
                </Select>
                <Input
                  type="number"
                  min={50}
                  value={prodBase}
                  onChange={(e) => setProdBase(Number(e.target.value))}
                  placeholder="Base ($)"
                />
                <Button
                  size="sm"
                  disabled={prodCode.length < 2 || prodName.length < 2 || createProductMutation.isPending}
                  onClick={() => createProductMutation.mutate()}
                >
                  Add Product
                </Button>
              </div>
              <div className="space-y-2">
                {(products || []).map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded border border-slate-200 p-2.5 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">{p.name}</span>{' '}
                      <span className="font-mono text-slate-500">({p.code})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge status={p.isActive ? 'ACTIVE' : 'INACTIVE'} />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleProductMutation.mutate({ id: p.id, isActive: !p.isActive })}
                      >
                        {p.isActive ? 'Disable' : 'Enable'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="font-bold text-slate-900">Coverage Definitions</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-5">
                <Input placeholder="Code (e.g. GLASS)" value={covCode} onChange={(e) => setCovCode(e.target.value)} />
                <Input placeholder="Coverage Name" value={covName} onChange={(e) => setCovName(e.target.value)} />
                <Input type="number" min={500} value={covLimit} onChange={(e) => setCovLimit(Number(e.target.value))} placeholder="Limit ($)" />
                <Input type="number" min={10} value={covRate} onChange={(e) => setCovRate(Number(e.target.value))} placeholder="Rate ($)" />
                <Button
                  size="sm"
                  disabled={covCode.length < 2 || covName.length < 2 || createCoverageMutation.isPending}
                  onClick={() => createCoverageMutation.mutate()}
                >
                  Add Coverage
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {(coverages || []).map((c) => (
                  <div key={c.id} className="flex items-center justify-between rounded border border-slate-200 p-2.5 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">{c.name}</span>{' '}
                      <span className="font-mono text-slate-500">({c.code})</span>
                    </div>
                    <span className="font-semibold text-indigo-700">
                      ${Number(c.baseRate).toFixed(0)} / Limit ${Number(c.defaultLimit).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="font-bold text-slate-900">User & Role Governance</h2>
            </CardHeader>
            <CardContent className="space-y-2">
              {(users || []).map((u) => (
                <div key={u.id} className="flex items-center justify-between rounded border border-slate-200 p-2.5 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      {u.firstName} {u.lastName} ({u.email})
                    </div>
                    <div className="mt-0.5 flex gap-1">
                      {u.roles.map((r) => (
                        <Badge key={r} status={r} />
                      ))}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggleUserMutation.mutate({ id: u.id, roles: u.roles, isActive: !u.isActive })}
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <h2 className="font-bold text-slate-900">Immutable Audit Trail</h2>
          </CardHeader>
          <CardContent>
            {auditLoading ? (
              <SkeletonRows count={4} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Timestamp</th>
                      <th className="py-2 pr-3">Actor</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Entity</th>
                      <th className="py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(auditLogs || []).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 whitespace-nowrap text-slate-500">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2 pr-3">{log.actor?.email || 'system'}</td>
                        <td className="py-2 pr-3">
                          <Badge status={log.actorRole} />
                        </td>
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-800">{log.action}</td>
                        <td className="py-2 pr-3 text-slate-600">{log.entityType}</td>
                        <td className="py-2 text-slate-600">{log.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
