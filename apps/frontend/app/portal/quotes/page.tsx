'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Send, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface QuoteRow {
  id: string;
  quoteNumber: string;
  status: string;
  ruleVersion: string;
  deductible: string;
  termMonths: number;
  basePremium: string;
  coveragePremium: string;
  adjustmentsTotal: string;
  totalPremium: string;
  product: { name: string; category: string };
  items: Array<{ coverageCode: string; coverageName: string; limitAmount: string; premiumShare: string }>;
}

export default function QuotesPage() {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const { data: quotes, isLoading, error } = useQuery({
    queryKey: ['quotes'],
    queryFn: async () => (await apiFetch<QuoteRow[]>('/quotes')).data,
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/quotes/${id}/submit`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      notify('Quote submitted to Underwriting', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const issueMutation = useMutation({
    mutationFn: (quoteId: string) =>
      apiFetch('/policies/issue', {
        method: 'POST',
        body: JSON.stringify({ quoteId, paymentMethodToken: 'sandbox_card_visa_4242' }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['policies'] });
      notify('Policy issued successfully!', 'success');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev));
  };

  const comparedQuotes = (quotes || []).filter((q) => compareIds.includes(q.id));

  return (
    <AppShell title="Quotes & Plan Comparison">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            Select up to 3 quotes to compare side-by-side, submit calculated quotes to underwriting, or issue approved policies.
          </p>
          <Link href="/portal/quotes/new">
            <Button>
              <Plus className="h-4 w-4" /> Generate New Quote
            </Button>
          </Link>
        </div>

        {comparedQuotes.length >= 2 ? (
          <Card className="border-indigo-300 bg-indigo-50/40">
            <CardHeader>
              <h2 className="font-bold text-indigo-950">Side-by-Side Quote Comparison</h2>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              {comparedQuotes.map((q) => (
                <div key={q.id} className="rounded-lg border border-indigo-200 bg-white p-4 space-y-2 text-sm">
                  <div className="font-bold text-slate-900">{q.product.name}</div>
                  <div className="text-xs font-mono text-slate-500">{q.quoteNumber}</div>
                  <div className="text-xl font-bold text-indigo-700">${Number(q.totalPremium).toFixed(2)}</div>
                  <div className="text-xs text-slate-600">Deductible: ${Number(q.deductible).toFixed(2)}</div>
                  <div className="text-xs text-slate-600">Rule Version: {q.ruleVersion}</div>
                  <div className="text-xs text-slate-600">Coverages: {q.items.map((i) => i.coverageCode).join(', ')}</div>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {isLoading ? (
          <SkeletonRows count={4} />
        ) : error ? (
          <EmptyState title="Unable to load quotes" description={(error as Error).message} />
        ) : !quotes || quotes.length === 0 ? (
          <EmptyState
            title="No quotes yet"
            description="Calculate a custom insurance quote using our Decimal rating engine."
            action={
              <Link href="/portal/quotes/new">
                <Button>Create First Quote</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {quotes.map((q) => (
              <Card key={q.id}>
                <CardContent className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{q.quoteNumber}</span>
                      <Badge status={q.status} />
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-600">
                        {q.ruleVersion}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-700">{q.product.name}</div>
                    <div className="text-xs text-slate-500">
                      Deductible: ${Number(q.deductible).toFixed(2)} • Term: {q.termMonths} months • Coverages:{' '}
                      {q.items.length}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right mr-2">
                      <div className="text-xs text-slate-500">Total Premium</div>
                      <div className="text-lg font-bold text-indigo-700">${Number(q.totalPremium).toFixed(2)}</div>
                    </div>

                    <Button
                      size="sm"
                      variant={compareIds.includes(q.id) ? 'secondary' : 'outline'}
                      onClick={() => toggleCompare(q.id)}
                    >
                      {compareIds.includes(q.id) ? 'Selected' : 'Compare'}
                    </Button>

                    {q.status === 'CALCULATED' ? (
                      <Button size="sm" onClick={() => submitMutation.mutate(q.id)} disabled={submitMutation.isPending}>
                        <Send className="h-3.5 w-3.5" /> Submit to Underwriting
                      </Button>
                    ) : null}

                    {q.status === 'UNDERWRITING_APPROVED' ? (
                      <Button size="sm" onClick={() => issueMutation.mutate(q.id)} disabled={issueMutation.isPending}>
                        <ShieldCheck className="h-3.5 w-3.5" /> Purchase & Issue Policy
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
