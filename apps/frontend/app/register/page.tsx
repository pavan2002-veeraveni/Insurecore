'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, RegisterInput } from '@insurecore/validation';
import { Shield } from 'lucide-react';
import { Button, Card, CardContent, Input } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function RegisterPage() {
  const router = useRouter();
  const { notify } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterInput) => {
    setServerError(null);
    try {
      await apiFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify(values),
        skipAuth: true,
      });
      notify('Registration complete! Please sign in.', 'success');
      router.push('/login');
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
          <p className="mt-1 text-sm text-slate-600">Create your Policyholder account</p>
        </div>

        <Card>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
              {serverError ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {serverError}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="firstName" className="mb-1 block text-xs font-medium text-slate-700">
                    First Name
                  </label>
                  <Input id="firstName" {...register('firstName')} />
                  {errors.firstName ? <p className="mt-1 text-xs text-rose-600">{errors.firstName.message}</p> : null}
                </div>
                <div>
                  <label htmlFor="lastName" className="mb-1 block text-xs font-medium text-slate-700">
                    Last Name
                  </label>
                  <Input id="lastName" {...register('lastName')} />
                  {errors.lastName ? <p className="mt-1 text-xs text-rose-600">{errors.lastName.message}</p> : null}
                </div>
              </div>

              <div>
                <label htmlFor="email" className="mb-1 block text-xs font-medium text-slate-700">
                  Email
                </label>
                <Input id="email" type="email" {...register('email')} />
                {errors.email ? <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p> : null}
              </div>

              <div>
                <label htmlFor="phone" className="mb-1 block text-xs font-medium text-slate-700">
                  Phone (optional)
                </label>
                <Input id="phone" {...register('phone')} />
              </div>

              <div>
                <label htmlFor="password" className="mb-1 block text-xs font-medium text-slate-700">
                  Password (min 8 chars, upper, lower, number)
                </label>
                <Input id="password" type="password" {...register('password')} />
                {errors.password ? <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p> : null}
              </div>

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Creating Account...' : 'Create Account'}
              </Button>

              <p className="text-center text-xs text-slate-600">
                Already registered?{' '}
                <Link href="/login" className="font-semibold text-indigo-600 hover:underline">
                  Sign in
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
