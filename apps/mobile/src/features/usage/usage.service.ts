import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/api/client';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import type { CreatorPlan, LiveQuotaStatus } from '@/features/subscriber/types';

export const usageKeys = {
  quota: ['usage', 'today'] as const,
  publicPlans: ['plans', 'public'] as const,
};

export async function registerDevice(): Promise<void> {
  if (subscriberDemoMode) return;
  await apiFetch<{ deviceId: string }>('/devices/register', { method: 'POST' });
}

export async function getTodayQuota(): Promise<LiveQuotaStatus> {
  if (subscriberDemoMode) {
    return {
      unlimited: false,
      remainingSeconds: 900,
      dailyLimitSeconds: 900,
      resetsAt: new Date(Date.now() + 3_600_000).toISOString(),
      warning: false,
    };
  }
  return (await apiFetch<{ quota: LiveQuotaStatus }>('/usage/today')).quota;
}

export async function sendUsageHeartbeat(elapsed: number): Promise<LiveQuotaStatus> {
  if (subscriberDemoMode) return getTodayQuota();
  return (
    await apiFetch<{ quota: LiveQuotaStatus }>('/usage/heartbeat', {
      method: 'POST',
      body: { elapsed },
    })
  ).quota;
}

export async function getPublicPlans(): Promise<CreatorPlan[]> {
  if (subscriberDemoMode) return [];
  return (await apiFetch<{ plans: CreatorPlan[] }>('/plans')).plans;
}

export function useTodayQuota() {
  return useQuery({
    queryKey: usageKeys.quota,
    queryFn: getTodayQuota,
    retry: false,
  });
}

export function usePublicPlans() {
  return useQuery({
    queryKey: usageKeys.publicPlans,
    queryFn: getPublicPlans,
    retry: false,
  });
}

export function useQuotaUpdater() {
  const client = useQueryClient();
  return useCallback(
    (quota: LiveQuotaStatus) => {
      void client.cancelQueries({ queryKey: usageKeys.quota });
      client.setQueryData(usageKeys.quota, quota);
    },
    [client],
  );
}

export function formatRemainingTime(seconds: number | null): string {
  if (seconds == null) return 'Unlimited';
  if (seconds <= 0) return '0s';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
}
