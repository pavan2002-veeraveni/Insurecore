import Link from 'next/link';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { Button, Card, CardContent } from '@/components/ui/primitives';

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-6">
        <h1 className="text-3xl font-bold text-slate-900">About InsureCore</h1>
        <p className="text-slate-600">
          InsureCore is a modular full-stack digital insurance platform built with Next.js App Router, Express + Prisma
          over PostgreSQL, Redis + BullMQ background workers, and a Python FastAPI Decimal rating and claims analytics
          engine.
        </p>

        <div className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardContent className="space-y-2">
              <h2 className="font-bold text-slate-900">Strict Domain Invariants</h2>
              <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">
                <li>Claims cannot be approved twice or settled twice.</li>
                <li>Expired policies fail eligibility automatically.</li>
                <li>Analytics indicators never make automated underwriting or claim decisions.</li>
                <li>Customers can only view their own policies, claims, and documents.</li>
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2">
              <h2 className="font-bold text-slate-900">Synthetic & Sandbox Notice</h2>
              <p className="text-sm text-slate-600">
                All customer records, insurance rates, payment gateway calls, identity verifications, and notifications
                use synthetic data and sandbox adapters exclusively.
              </p>
              <Link href="/login" className="inline-block pt-2">
                <Button size="sm">Sign In to Explore</Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
