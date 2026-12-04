import type { Metadata } from 'next';
import './globals.css';
import { AppProviders } from '@/lib/auth-context';

export const metadata: Metadata = {
  title: 'InsureCore | Digital Insurance Policy, Underwriting & Claims Platform',
  description: 'Enterprise-grade digital insurance policy management, underwriting, claims workflow, and analytics platform.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
