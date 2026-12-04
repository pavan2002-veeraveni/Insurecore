import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Badge, Button, EmptyState } from '@/components/ui/primitives';
import LoginPage from '@/app/login/page';
import { AppProviders } from '@/lib/auth-context';

describe('InsureCore Frontend UI & Auth Form Tests', () => {
  it('renders status badges and accessible empty states', () => {
    render(
      <div>
        <Badge status="UNDER_REVIEW" />
        <Badge status="SETTLED" />
        <EmptyState title="No claims found" description="Submit a claim to begin." />
      </div>
    );
    expect(screen.getByText('UNDER REVIEW')).toBeInTheDocument();
    expect(screen.getByText('SETTLED')).toBeInTheDocument();
    expect(screen.getByText('No claims found')).toBeInTheDocument();
  });

  it('triggers click handlers on Button primitive', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Issue Policy</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Issue Policy' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders Login page with validation and synthetic role autofill buttons', async () => {
    render(
      <AppProviders>
        <LoginPage />
      </AppProviders>
    );

    expect(screen.getByText('InsureCore')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Policyholder' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Underwriter' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Claims Officer' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Underwriter' }));
    const emailInput = screen.getByLabelText('Email Address') as HTMLInputElement;
    expect(emailInput.value).toBe('underwriter@insurecore.test');
  });
});
