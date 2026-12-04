'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button, Card, CardContent, EmptyState, SkeletonRows } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  channel: string;
  readAt: string | null;
  createdAt: string;
}

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const { data: items, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await apiFetch<NotificationItem[]>('/notifications')).data,
  });

  const markRead = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <AppShell title="Notifications Center">
      <div className="max-w-3xl space-y-4">
        {isLoading ? (
          <SkeletonRows count={4} />
        ) : !items || items.length === 0 ? (
          <EmptyState title="No notifications" description="Policy, underwriting, and claim updates appear here." />
        ) : (
          items.map((n) => (
            <Card key={n.id} className={n.readAt ? 'opacity-75' : 'border-indigo-200'}>
              <CardContent className="flex items-start justify-between gap-4">
                <div className="flex gap-3">
                  <Bell className="mt-1 h-4 w-4 text-indigo-600 shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
                    <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                    <p className="mt-1 text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</p>
                  </div>
                </div>
                {!n.readAt ? (
                  <Button size="sm" variant="outline" onClick={() => markRead.mutate(n.id)}>
                    <Check className="h-3.5 w-3.5" /> Mark Read
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </AppShell>
  );
}
