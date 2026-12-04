'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Button, Card, CardContent, CardHeader, Input, Select } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface Product {
  id: string;
  code: string;
  name: string;
  minDeductible: string;
  maxDeductible: string;
  productCoverages: Array<{
    isRequired: boolean;
    limitAmount: string;
    coverage: { code: string; name: string; baseRate: string };
  }>;
}

function NewQuoteWizardInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { notify } = useAuth();
  const [step, setStep] = useState(1);

  const { data: products } = useQuery({
    queryKey: ['products-for-quote'],
    queryFn: async () => (await apiFetch<Product[]>('/products', { skipAuth: true })).data,
  });

  const [productId, setProductId] = useState(params.get('productId') || '');
  const [selectedCoverages, setSelectedCoverages] = useState<string[]>([]);
  const [deductible, setDeductible] = useState(500);
  const [termMonths, setTermMonths] = useState(12);
  const [age, setAge] = useState(35);
  const [region, setRegion] = useState('US-EAST');
  const [priorClaimsCount, setPriorClaimsCount] = useState(0);
  const [assetValue, setAssetValue] = useState(40000);
  const [riskTier, setRiskTier] = useState<'LOW' | 'STANDARD' | 'ELEVATED' | 'HIGH'>('STANDARD');

  const activeProduct = (products || []).find((p) => p.id === productId) || products?.[0];

  useEffect(() => {
    if (activeProduct) {
      if (!productId) setProductId(activeProduct.id);
      const requiredCodes = activeProduct.productCoverages.filter((pc) => pc.isRequired).map((pc) => pc.coverage.code);
      setSelectedCoverages(requiredCodes.length > 0 ? requiredCodes : activeProduct.productCoverages.map((c) => c.coverage.code));
      setDeductible(Number(activeProduct.minDeductible));
    }
  }, [activeProduct?.id]);

  const createQuoteMutation = useMutation({
    mutationFn: () =>
      apiFetch('/quotes', {
        method: 'POST',
        body: JSON.stringify({
          productId: activeProduct!.id,
          coverageCodes: selectedCoverages,
          deductible: Number(deductible),
          termMonths: Number(termMonths),
          riskProfile: {
            age: Number(age),
            region,
            priorClaimsCount: Number(priorClaimsCount),
            assetValue: Number(assetValue),
            riskTier,
          },
        }),
      }),
    onSuccess: () => {
      notify('Quote calculated with Decimal precision!', 'success');
      router.push('/portal/quotes');
    },
    onError: (err) => notify((err as Error).message, 'error'),
  });

  const toggleCoverage = (code: string, required: boolean) => {
    if (required) return;
    setSelectedCoverages((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
        <span className={`rounded-full px-3 py-1 ${step === 1 ? 'bg-indigo-600 text-white' : 'bg-slate-200'}`}>
          1. Product & Coverages
        </span>
        <span>→</span>
        <span className={`rounded-full px-3 py-1 ${step === 2 ? 'bg-indigo-600 text-white' : 'bg-slate-200'}`}>
          2. Risk Profile & Deductible
        </span>
        <span>→</span>
        <span className={`rounded-full px-3 py-1 ${step === 3 ? 'bg-indigo-600 text-white' : 'bg-slate-200'}`}>
          3. Confirm & Calculate
        </span>
      </div>

      <Card>
        <CardHeader>
          <h2 className="font-bold text-slate-900">
            {step === 1 ? 'Select Insurance Product & Coverages' : step === 2 ? 'Risk Parameters' : 'Review Quote Request'}
          </h2>
        </CardHeader>
        <CardContent className="space-y-4">
          {step === 1 && activeProduct ? (
            <>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Product</label>
                <Select value={activeProduct.id} onChange={(e) => setProductId(e.target.value)}>
                  {(products || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">Coverages</label>
                {activeProduct.productCoverages.map((pc) => (
                  <label
                    key={pc.coverage.code}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={selectedCoverages.includes(pc.coverage.code)}
                        disabled={pc.isRequired}
                        onChange={() => toggleCoverage(pc.coverage.code, pc.isRequired)}
                      />
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {pc.coverage.name} {pc.isRequired ? '(Required)' : '(Optional)'}
                        </div>
                        <div className="text-xs text-slate-500">Limit: ${Number(pc.limitAmount).toLocaleString()}</div>
                      </div>
                    </div>
                    <span className="text-sm font-medium text-slate-700">${Number(pc.coverage.baseRate).toFixed(2)}</span>
                  </label>
                ))}
              </div>

              <div className="flex justify-end">
                <Button onClick={() => setStep(2)}>Next: Risk Parameters</Button>
              </div>
            </>
          ) : null}

          {step === 2 && activeProduct ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Deductible (${Number(activeProduct.minDeductible)} - ${Number(activeProduct.maxDeductible)})
                  </label>
                  <Input
                    type="number"
                    min={Number(activeProduct.minDeductible)}
                    max={Number(activeProduct.maxDeductible)}
                    value={deductible}
                    onChange={(e) => setDeductible(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Term (Months)</label>
                  <Select value={termMonths} onChange={(e) => setTermMonths(Number(e.target.value))}>
                    <option value={6}>6 Months</option>
                    <option value={12}>12 Months</option>
                    <option value={24}>24 Months</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Applicant Age</label>
                  <Input type="number" min={18} max={110} value={age} onChange={(e) => setAge(Number(e.target.value))} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Region</label>
                  <Select value={region} onChange={(e) => setRegion(e.target.value)}>
                    <option value="US-EAST">US-EAST</option>
                    <option value="US-WEST">US-WEST</option>
                    <option value="US-CENTRAL">US-CENTRAL</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Prior Claims Count</label>
                  <Input
                    type="number"
                    min={0}
                    max={20}
                    value={priorClaimsCount}
                    onChange={(e) => setPriorClaimsCount(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Insured Asset Value ($)</label>
                  <Input
                    type="number"
                    min={1000}
                    value={assetValue}
                    onChange={(e) => setAssetValue(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Risk Tier</label>
                  <Select value={riskTier} onChange={(e) => setRiskTier(e.target.value as typeof riskTier)}>
                    <option value="LOW">LOW</option>
                    <option value="STANDARD">STANDARD</option>
                    <option value="ELEVATED">ELEVATED</option>
                    <option value="HIGH">HIGH</option>
                  </Select>
                </div>
              </div>

              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button onClick={() => setStep(3)}>Review Quote</Button>
              </div>
            </>
          ) : null}

          {step === 3 && activeProduct ? (
            <div className="space-y-4 text-sm">
              <div className="rounded-lg bg-slate-50 p-4 space-y-1.5 border border-slate-200">
                <div>
                  <strong>Product:</strong> {activeProduct.name}
                </div>
                <div>
                  <strong>Selected Coverages:</strong> {selectedCoverages.join(', ')}
                </div>
                <div>
                  <strong>Deductible:</strong> ${deductible} • <strong>Term:</strong> {termMonths} months
                </div>
                <div>
                  <strong>Risk Profile:</strong> Age {age}, {region}, {priorClaimsCount} prior claims, Tier {riskTier}
                </div>
              </div>
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep(2)}>
                  Back
                </Button>
                <Button onClick={() => createQuoteMutation.mutate()} disabled={createQuoteMutation.isPending}>
                  {createQuoteMutation.isPending ? 'Calculating via FastAPI...' : 'Calculate & Save Quote'}
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewQuotePage() {
  return (
    <AppShell title="Request Insurance Quote">
      <Suspense fallback={<div className="text-sm text-slate-500">Loading quote wizard...</div>}>
        <NewQuoteWizardInner />
      </Suspense>
    </AppShell>
  );
}
