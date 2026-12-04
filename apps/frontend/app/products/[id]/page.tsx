'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

interface ProductDetail {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  basePremium: string;
  minDeductible: string;
  maxDeductible: string;
  productCoverages: Array<{
    id: string;
    limitAmount: string;
    isRequired: boolean;
    coverage: { code: string; name: string; description: string; baseRate: string };
  }>;
  exclusions: Array<{ id: string; code: string; title: string; description: string }>;
}

export default function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: product, isLoading, error } = useQuery({
    queryKey: ['product-detail', id],
    queryFn: async () => (await apiFetch<ProductDetail>(`/products/${id}`, { skipAuth: true })).data,
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-6">
        <Link href="/products" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
          ← Back to Products
        </Link>

        {isLoading ? (
          <SkeletonRows count={4} />
        ) : error || !product ? (
          <EmptyState title="Product not found" description="This insurance product could not be loaded." />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Badge status={product.category} />
                  <h1 className="mt-2 text-2xl font-bold text-slate-900">{product.name}</h1>
                  <p className="mt-1 text-sm text-slate-600">{product.description}</p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  <div className="text-xs text-slate-500">Base Annual Rate</div>
                  <div className="text-2xl font-bold text-indigo-700">${Number(product.basePremium).toFixed(2)}</div>
                  <Link href={`/portal/quotes/new?productId=${product.id}`} className="mt-3 inline-block">
                    <Button>Generate Quote</Button>
                  </Link>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-lg font-bold text-slate-900">Included & Optional Coverages</h2>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100">
                {product.productCoverages.map((pc) => (
                  <div key={pc.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{pc.coverage.name}</span>
                        <Badge status={pc.isRequired ? 'REQUIRED' : 'OPTIONAL'} />
                      </div>
                      <p className="text-sm text-slate-600">{pc.coverage.description}</p>
                    </div>
                    <div className="text-sm font-semibold text-slate-800">
                      Limit: ${Number(pc.limitAmount).toLocaleString()}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-lg font-bold text-slate-900">Policy Exclusions</h2>
              </CardHeader>
              <CardContent className="space-y-3">
                {product.exclusions.map((ex) => (
                  <div key={ex.id} className="rounded-lg border border-rose-200 bg-rose-50/50 p-3">
                    <div className="text-sm font-bold text-rose-900">
                      {ex.title} <span className="font-mono text-xs text-rose-600">({ex.code})</span>
                    </div>
                    <p className="text-sm text-rose-800">{ex.description}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
