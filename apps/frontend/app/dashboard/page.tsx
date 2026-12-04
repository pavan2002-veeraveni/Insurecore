'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Calculator, FileCheck2, Landmark, ShieldAlert } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function DashboardPage() {
  const { user } = useAuth();

  const { data: policies, isLoading: polLoading } = useQuery({
    queryKey: ['dashboard-policies'],
    queryFn: async () => (await apiFetch<Array<{ id: string; policyNumber: string; status: string; annualPremium: string; expirationDate: string; product: { name: string } }>>('/policies?limit=5')).data,
    enabled: Boolean(user),
  });

  const { data: quotes, isLoading: qtLoading } = useQuery({
    queryKey: ['dashboard-quotes'],
    queryFn: async () => (await apiFetch<Array<{ id: string; quoteNumber: string; status: string; totalPremium: string; product: { name: string } }>>('/quotes?limit=5')).data,
    enabled: Boolean(user),
  });

  const { data: claims, isLoading: clmLoading } = useQuery({
    queryKey: ['dashboard-claims'],
    queryFn: async () => (await apiFetch<Array<{ id: string; claimNumber: string; status: string; claimedAmount: string; claimType: string }>>('/claims?limit=5')).data,
    enabled: Boolean(user),
  });

  const { data: settlements } = useQuery({
    queryKey: ['dashboard-settlements'],
    queryFn: async () => (await apiFetch<Array<{ id: string; settlementNumber: string; status: string; settlementAmount: string }>>('/settlements?limit=5')).data,
    enabled: Boolean(user),
  });

  const activePolicies = (policies || []).filter((p) => p.status === 'ACTIVE').length;
  const pendingQuotes = (quotes || []).filter((q) => q.status !== 'ISSUED').length;
  const openClaims = (claims || []).filter((c) => !['SETTLED', 'REJECTED', 'FINAL_DECISION'].includes(c.status)).length;
  const totalSettled = (settlements || [])
    .filter((s) => s.status === 'COMPLETED')
    .reduce((acc, s) => acc + Number(s.settlementAmount), 0);

  return (
    <AppShell title="Workspace Overview">
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Active Policies</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{activePolicies}</p>
              </div>
              <FileCheck2 className="h-8 w-8 text-indigo-600" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Open / Pending Quotes</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{pendingQuotes}</p>
              </div>
              <Calculator className="h-8 w-8 text-amber-600" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Open Claims</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{openClaims}</p>
              </div>
              <ShieldAlert className="h-8 w-8 text-rose-600" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Completed Settlements</p>
                <p className="mt-1 text-2xl font-bold text-emerald-700">${totalSettled.toLocaleString()}</p>
              </div>
              <Landmark className="h-8 w-8 text-emerald-600" />
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Recent Policies</h2>
              <Link href="/portal/policies" className="text-xs font-semibold text-indigo-600 hover:underline">
                View all →
              </Link>
            </CardHeader>
            <CardContent>
              {polLoading ? (
                <SkeletonRows count={3} />
              ) : (policies || []).length === 0 ? (
                <p className="text-sm text-slate-500">No policies found yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {(policies || []).map((p) => (
                    <Link
                      key={p.id}
                      href={`/portal/policies/${p.id}`}
                      className="flex items-center justify-between py-3 hover:bg-slate-50 rounded px-2"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{p.policyNumber}</div>
                        <div className="text-xs text-slate-500">{p.product.name}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium">${Number(p.annualPremium).toFixed(2)}</span>
                        <Badge status={p.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Recent Claims</h2>
              <Link href="/portal/claims" className="text-xs font-semibold text-indigo-600 hover:underline">
                View all →
              </Link>
            </CardHeader>
            <CardContent>
              {clmLoading ? (
                <SkeletonRows count={3} />
              ) : (claims || []).length === 0 ? (
                <p className="text-sm text-slate-500">No claims recorded.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {(claims || []).map((c) => (
                    <Link
                      key={c.id}
                      href={`/portal/claims/${c.id}`}
                      className="flex items-center justify-between py-3 hover:bg-slate-50 rounded px-2"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{c.claimNumber}</div>
                        <div className="text-xs text-slate-500">{c.claimType}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium">${Number(c.claimedAmount).toFixed(2)}</span>
                        <Badge status={c.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Quick Actions</h2>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Link href="/portal/quotes/new">
              <Button>
                New Insurance Quote <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/portal/claims/new">
              <Button variant="outline">Submit a Claim</Button>
            </Link>
            {user?.roles.includes('UNDERWRITER') || user?.roles.includes('ADMIN') ? (
              <Link href="/underwriter">
                <Button variant="secondary">Open Underwriting Queue</Button>
              </Link>
            ) : null}
            {user?.roles.includes('CLAIMS_OFFICER') || user?.roles.includes('ADMIN') ? (
              <Link href="/claims-officer">
                <Button variant="secondary">Open Claims Workbench</Button>
              </Link>
            ) : null}
            {user?.roles.includes('FINANCE_OFFICER') || user?.roles.includes('ADMIN') ? (
              <Link href="/finance">
                <Button variant="secondary">Open Finance Payouts</Button>
              </Link>
            ) : null}
          </CardContent>
        </Card>

        {qtLoading ? null : null}
      </div>
    </AppShell>
  );
}
