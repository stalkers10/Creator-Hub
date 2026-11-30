import { useQuery } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/api/client';
import { mockMemberships, mockPlans } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import type { CreatorPlan, MembershipsResponse } from '@/features/subscriber/types';

export const subscriptionKeys = {
  memberships: ['subscriber', 'memberships'] as const,
  plans: ['subscriber', 'plans'] as const,
};

export async function getMemberships(): Promise<MembershipsResponse> {
  if (subscriberDemoMode) return mockMemberships;
  return apiFetch<MembershipsResponse>('/subscriptions/me');
}

export async function getPlans(): Promise<CreatorPlan[]> {
  if (subscriberDemoMode) return mockPlans;
  return apiFetch<CreatorPlan[]>('/plans');
}

/** Checkout stays unavailable until the API confirms a real payment result. */
export async function beginCheckout(_creatorId: string, _planId: string): Promise<never> {
  throw new ApiError(501, 'NOT_IMPLEMENTED', 'Checkout is not connected to payment confirmation. No payment was submitted.');
}

export function useMemberships() {
  return useQuery({ queryKey: subscriptionKeys.memberships, queryFn: getMemberships, retry: false });
}

export function usePlans() {
  return useQuery({ queryKey: subscriptionKeys.plans, queryFn: getPlans, retry: false });
}
