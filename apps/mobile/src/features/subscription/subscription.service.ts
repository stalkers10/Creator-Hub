import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/api/client';
import type { CreatorPlan, Membership, MembershipsResponse } from '@/features/subscriber/types';

export type PlanDraft = {
  name: string;
  description: string | null;
  price: number;
  currency: 'XAF' | 'USD';
  billingInterval: 'monthly' | 'yearly';
  benefits: string[];
  isActive?: boolean;
};
export type ManagedPlan = CreatorPlan & { description: string | null; isActive: boolean; subscriberCount: number; subscriptionCount: number; createdAt: string; updatedAt: string };

export const subscriptionKeys = {
  memberships: ['subscriber', 'memberships'] as const,
  detail: (id: string) => ['subscriber', 'memberships', id] as const,
  plans: ['subscriber', 'plans'] as const,
  creatorPlans: (creatorId: string) => ['subscriber', 'plans', creatorId] as const,
  managedPlans: ['creator', 'plans'] as const,
};

export async function getMemberships(): Promise<MembershipsResponse> {
  return apiFetch<MembershipsResponse>('/subscriptions/me');
}

export async function getMembership(id: string): Promise<Membership> {
  return (await apiFetch<{ subscription: Membership }>(`/subscriptions/${encodeURIComponent(id)}`)).subscription;
}

export async function getPlans(creatorId: string): Promise<CreatorPlan[]> {
  return (await apiFetch<{ plans: CreatorPlan[] }>(`/creators/${encodeURIComponent(creatorId)}/plans`)).plans;
}

export async function getManagedPlans(): Promise<ManagedPlan[]> {
  return (await apiFetch<{ plans: ManagedPlan[] }>('/creator/plans')).plans;
}

export async function savePlan(input: PlanDraft, planId?: string): Promise<ManagedPlan> {
  const result = await apiFetch<{ plan: ManagedPlan }>(planId ? `/creator/plans/${encodeURIComponent(planId)}` : '/creator/plans', {
    method: planId ? 'PATCH' : 'POST', body: input,
  });
  return result.plan;
}

export async function setPlanActive(planId: string, isActive: boolean): Promise<ManagedPlan> {
  return (await apiFetch<{ plan: ManagedPlan }>(`/creator/plans/${encodeURIComponent(planId)}`, { method: 'PATCH', body: { isActive } })).plan;
}

export async function deletePlan(planId: string): Promise<void> {
  await apiFetch<void>(`/creator/plans/${encodeURIComponent(planId)}`, { method: 'DELETE' });
}

export async function beginCheckout(input: { planId: string; operator: 'mtn' | 'orange'; phoneNumber: string }): Promise<{ subscription: Membership; paymentPending: boolean }> {
  const { subscription } = await apiFetch<{ subscription: Membership & { paymentRequired: boolean; message: string } }>('/subscriptions', {
    method: 'POST', body: { planId: input.planId },
  });
  try {
    await apiFetch('/payments', { method: 'POST', body: {
      subscriptionId: subscription.id, idempotencyKey: subscription.id, operator: input.operator, phoneNumber: input.phoneNumber,
    } });
    return { subscription, paymentPending: false };
  } catch (error) {
    if (error instanceof ApiError && error.code === 'PAYMENT_PROVIDER_UNAVAILABLE') return { subscription, paymentPending: true };
    throw error;
  }
}

export async function cancelMembership(id: string): Promise<Membership> {
  return (await apiFetch<{ subscription: Membership }>(`/subscriptions/${encodeURIComponent(id)}/cancel`, { method: 'PATCH', body: {} })).subscription;
}

export async function beginRenewal(input: { subscriptionId: string; operator: 'mtn' | 'orange'; phoneNumber: string; idempotencyKey: string }): Promise<void> {
  await apiFetch(`/subscriptions/${encodeURIComponent(input.subscriptionId)}/renew`, { method: 'POST', body: {
    operator: input.operator, phoneNumber: input.phoneNumber.trim(), idempotencyKey: input.idempotencyKey,
  } });
}

function invalidateMembershipQueries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: subscriptionKeys.memberships });
  void queryClient.invalidateQueries({ queryKey: subscriptionKeys.plans });
}

export function useMemberships() {
  return useQuery({ queryKey: subscriptionKeys.memberships, queryFn: getMemberships, retry: false });
}

export function useMembership(id: string) {
  return useQuery({ queryKey: subscriptionKeys.detail(id), queryFn: () => getMembership(id), enabled: Boolean(id), retry: false });
}

export function useCreatorPlans(creatorId: string) {
  return useQuery({ queryKey: subscriptionKeys.creatorPlans(creatorId), queryFn: () => getPlans(creatorId), enabled: Boolean(creatorId), retry: false });
}

export function useManagedPlans() {
  return useQuery({ queryKey: subscriptionKeys.managedPlans, queryFn: getManagedPlans, retry: false });
}

export function usePlanMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: (input: { draft: PlanDraft; planId?: string }) => savePlan(input.draft, input.planId),
    onSuccess: () => { void client.invalidateQueries({ queryKey: subscriptionKeys.managedPlans }); void client.invalidateQueries({ queryKey: subscriptionKeys.plans }); } });
}

export function usePlanDeleteMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: deletePlan, onSuccess: () => void client.invalidateQueries({ queryKey: subscriptionKeys.managedPlans }) });
}

export function useMembershipMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: beginCheckout, onSuccess: () => invalidateMembershipQueries(client) });
}

export function useCancelMembership() {
  const client = useQueryClient();
  return useMutation({ mutationFn: cancelMembership, onSuccess: () => invalidateMembershipQueries(client) });
}

export function useRenewMembership() {
  const client = useQueryClient();
  return useMutation({ mutationFn: beginRenewal, onSuccess: () => invalidateMembershipQueries(client) });
}
