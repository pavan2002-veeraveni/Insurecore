'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, Card, CardContent, Input } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<{ message: string; sandboxResetToken?: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { data } = await apiFetch<{ message: string; sandboxResetToken?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuth: true,
    });
    setResult(data);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <Card className="w-full max-w-md">
        <CardContent className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Forgot Password</h1>
          <form onSubmit={onSubmit} className="space-y-3">
            <Input type="email" required placeholder="Account email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" className="w-full">
              Request Reset Token
            </Button>
          </form>
          {result ? (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900 space-y-1">
              <p>{result.message}</p>
              {result.sandboxResetToken ? (
                <p className="font-mono break-all">Sandbox Token: {result.sandboxResetToken}</p>
              ) : null}
              <Link href="/reset-password" className="inline-block font-semibold underline">
                Proceed to Reset Password →
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
