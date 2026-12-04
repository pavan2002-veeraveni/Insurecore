'use client';

import { useQuery } from '@tanstack/react-query';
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
import { Badge, Card, CardContent, CardHeader, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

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

export default function AdminPortalPage() {
  const { data: report, isLoading: repLoading } = useQuery({
    queryKey: ['admin-reports'],
    queryFn: async () => (await apiFetch<ReportsResponse>('/analytics/reports')).data,
  });

  const { data: auditLogs, isLoading: auditLoading } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: async () => (await apiFetch<AuditItem[]>('/audit-logs?limit=20')).data,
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
