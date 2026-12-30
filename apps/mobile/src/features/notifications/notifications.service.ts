import { useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/api/client';
import { mockNotifications } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import type { NotificationsResponse } from '@/features/subscriber/types';

export const notificationKeys = { all: ['subscriber', 'notifications'] as const };

export async function getNotifications(): Promise<NotificationsResponse> {
  if (subscriberDemoMode) return mockNotifications;
  return apiFetch<NotificationsResponse>('/notifications');
}

export async function markNotificationRead(id: string): Promise<void> {
  if (subscriberDemoMode) return;
  await apiFetch<void>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
}

export async function markAllRead() {
  if (!subscriberDemoMode) await apiFetch<void>('/notifications/read-all', { method: 'PATCH' });
}
export function useNotifications() {
  return useQuery({ queryKey: notificationKeys.all, queryFn: getNotifications, retry: false });
}
