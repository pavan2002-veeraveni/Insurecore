'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { Badge, Button, Card, CardContent, EmptyState, Input, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

interface ProductItem {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  basePremium: string;
  minDeductible: string;
  maxDeductible: string;
  productCoverages: Array<{ limitAmount: string; isRequired: boolean; coverage: { code: string; name: string } }>;
  exclusions: Array<{ code: string; title: string }>;
}

export default function ProductsPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');

  const { data: products, isLoading, error } = useQuery({
    queryKey: ['products-catalog'],
    queryFn: async () => (await apiFetch<ProductItem[]>('/products', { skipAuth: true })).data,
  });

  const filtered = (products || []).filter((p) => {
    const matchesCat = category === 'ALL' || p.category === category;
    const matchesSearch =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.description.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesSearch;
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <PublicHeader />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Insurance Products</h1>
            <p className="text-sm text-slate-600">Inspect coverage limits, exclusions, and request an instant quote.</p>
          </div>
          <Link href="/portal/quotes/new">
            <Button>Request a Quote</Button>
          </Link>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search products..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {['ALL', 'AUTO', 'PROPERTY', 'HEALTH', 'CYBER'].map((cat) => (
              <Button
                key={cat}
                size="sm"
                variant={category === cat ? 'primary' : 'outline'}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <SkeletonRows count={4} />
        ) : error ? (
          <EmptyState title="Unable to load products" description={(error as Error).message} />
        ) : filtered.length === 0 ? (
          <EmptyState title="No matching products" description="Adjust your search or category filter." />
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {filtered.map((p) => (
              <Card key={p.id}>
                <CardContent className="space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <Badge status={p.category} />
                      <h2 className="mt-2 text-xl font-bold text-slate-900">{p.name}</h2>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">Base Premium</div>
                      <div className="text-lg font-bold text-indigo-700">${Number(p.basePremium).toFixed(2)}</div>
                    </div>
                  </div>
                  <p className="text-sm text-slate-600">{p.description}</p>
                  <div className="text-xs text-slate-500">
                    Deductible range: ${Number(p.minDeductible).toFixed(0)} – ${Number(p.maxDeductible).toFixed(0)} •{' '}
                    {p.productCoverages.length} coverages • {p.exclusions.length} exclusions
                  </div>
                  <div className="flex gap-3 pt-2">
                    <Link href={`/products/${p.id}`}>
                      <Button variant="outline" size="sm">
                        View Coverages & Exclusions
                      </Button>
                    </Link>
                    <Link href={`/portal/quotes/new?productId=${p.id}`}>
                      <Button size="sm">Get Quote</Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
