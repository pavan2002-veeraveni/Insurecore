'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, LoginInput } from '@insurecore/validation';
import { Shield } from 'lucide-react';
import { Button, Card, CardContent, Input } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';

const DEMO_ACCOUNTS = [
  { label: 'Policyholder', email: 'policyholder@insurecore.test' },
  { label: 'Agent', email: 'agent@insurecore.test' },
  { label: 'Underwriter', email: 'underwriter@insurecore.test' },
  { label: 'Claims Officer', email: 'claims@insurecore.test' },
  { label: 'Finance Officer', email: 'finance@insurecore.test' },
  { label: 'Admin', email: 'admin@insurecore.test' },
];

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
      router.push('/dashboard');
    } catch (err) {
      setServerError((err as Error).message);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center">
          <Link href="/" className="inline-flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Shield className="h-7 w-7 text-indigo-600" />
            <span>InsureCore</span>
          </Link>
          <p className="mt-1 text-sm text-slate-600">Sign in to your insurance portal</p>
        </div>

        <Card>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {serverError ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
                  {serverError}
                </div>
              ) : null}

              <div>
                <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">
                  Email Address
                </label>
                <Input id="email" type="email" placeholder="you@insurecore.test" {...register('email')} />
                {errors.email ? <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p> : null}
              </div>

              <div>
                <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">
                  Password
                </label>
                <Input id="password" type="password" placeholder="••••••••" {...register('password')} />
                {errors.password ? <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p> : null}
              </div>

              <div className="flex items-center justify-between text-xs">
                <Link href="/forgot-password" className="font-medium text-indigo-600 hover:underline">
                  Forgot password?
                </Link>
                <Link href="/register" className="font-medium text-indigo-600 hover:underline">
                  Create policyholder account
                </Link>
              </div>

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Synthetic Seed Accounts (Click to Autofill)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setValue('email', acc.email);
                    setValue('password', 'InsureCore!2026');
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:border-indigo-200"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
