import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { apiFetch } from '@/api/client';
import { EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { formatPlanPrice } from '@/features/subscriber/format';
import { colors } from '@/theme/colors';

type AdminTab = 'overview' | 'reports' | 'users' | 'creators' | 'transactions';

interface AdminDashboard {
  users: {
    total: number;
    active: number;
    suspended: number;
    banned: number;
    creators: number;
    subscribers: number;
  };
  creators: { total: number; pendingApproval: number; approved: number; rejected: number };
  posts: { total: number; visible: number; hidden: number; removed: number };
  subscriptions: {
    total: number;
    active: number;
    pending: number;
    cancelled: number;
    expired: number;
  };
  payments: {
    total: number;
    success: number;
    pending: number;
    failed: number;
    totalRevenueXaf: number;
  };
  reports: { total: number; open: number; resolved: number; dismissed: number };
}

interface AdminReport {
  id: string;
  targetType: 'post' | 'comment' | 'user';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
  reporter: { id: string; name: string; email: string };
}

interface AdminUser {
  id: string;
  name: string;
  email: string;
  username: string | null;
  role: 'subscriber' | 'creator' | 'admin';
  status: 'active' | 'suspended' | 'banned';
  createdAt: string;
}

interface PendingCreator {
  id: string;
  userId: string;
  displayName: string;
  username: string | null;
  createdAt: string;
}

interface AdminTransaction {
  id: string;
  amount: number;
  currency: string;
  operator: string;
  phoneNumber: string;
  status: 'pending' | 'success' | 'failed';
  createdAt: string;
  planName: string;
  creatorName: string | null;
  subscriber: { id: string; name: string; email: string };
}

export default function AdminConsoleScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [search, setSearch] = useState('');

  const dashboard = useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: () =>
      apiFetch<{ dashboard: AdminDashboard }>('/admin/dashboard').then((r) => r.dashboard),
    retry: false,
  });

  const reports = useQuery({
    queryKey: ['admin', 'reports'],
    queryFn: () => apiFetch<{ reports: AdminReport[] }>('/admin/reports').then((r) => r.reports),
    enabled: tab === 'reports',
    retry: false,
  });

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', search],
    queryFn: () =>
      apiFetch<{ users: AdminUser[] }>(
        `/admin/users?search=${encodeURIComponent(search.trim())}`,
      ).then((r) => r.users),
    enabled: tab === 'users',
    retry: false,
  });

  const pendingCreators = useQuery({
    queryKey: ['admin', 'creators', 'pending'],
    queryFn: () =>
      apiFetch<{ creators: PendingCreator[] }>('/admin/creators/pending').then((r) => r.creators),
    enabled: tab === 'creators',
    retry: false,
  });

  const transactions = useQuery({
    queryKey: ['admin', 'transactions'],
    queryFn: () =>
      apiFetch<{ transactions: AdminTransaction[] }>('/admin/transactions').then(
        (r) => r.transactions,
      ),
    enabled: tab === 'transactions',
    retry: false,
  });

  const invalidateAdmin = () => void client.invalidateQueries({ queryKey: ['admin'] });

  const reviewReport = useMutation({
    mutationFn: ({
      id,
      status,
      moderationStatus,
    }: {
      id: string;
      status: 'resolved' | 'dismissed';
      moderationStatus?: 'hidden' | 'removed';
    }) =>
      apiFetch(`/admin/reports/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: moderationStatus ? { status, moderationStatus } : { status },
      }),
    onSuccess: invalidateAdmin,
  });

  const updateUserStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'suspended' | 'banned' }) =>
      apiFetch(`/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
    onSuccess: invalidateAdmin,
  });

  const approveCreator = useMutation({
    mutationFn: ({ id, approvalStatus }: { id: string; approvalStatus: 'approved' | 'rejected' }) =>
      apiFetch(`/admin/creators/${encodeURIComponent(id)}/approval`, {
        method: 'PATCH',
        body: { approvalStatus },
      }),
    onSuccess: invalidateAdmin,
  });

  return (
    <Screen>
      <Button label="Back" variant="text" onPress={() => router.back()} style={styles.back} />
      <View style={styles.heading}>
        <Text style={styles.title}>Admin console</Text>
        <Text style={styles.subtitle}>Moderation, user management, and platform monitoring.</Text>
      </View>

      <View style={styles.tabs}>
        {(['overview', 'reports', 'creators', 'users', 'transactions'] as AdminTab[]).map(
          (item) => (
            <Pressable
              key={item}
              onPress={() => setTab(item)}
              style={[styles.tab, tab === item && styles.tabSelected]}
            >
              <Text style={[styles.tabText, tab === item && styles.tabTextSelected]}>{item}</Text>
            </Pressable>
          ),
        )}
      </View>

      {tab === 'overview' ? (
        dashboard.isLoading ? (
          <LoadingState label="Loading platform stats" />
        ) : dashboard.isError || !dashboard.data ? (
          <ErrorState
            message={dashboard.error?.message ?? 'Stats unavailable.'}
            onRetry={() => void dashboard.refetch()}
          />
        ) : (
          <View style={styles.section}>
            <Card style={styles.card}>
              <Text style={styles.cardTitle}>Users ({dashboard.data.users.total})</Text>
              <Text style={styles.muted}>
                Active: {dashboard.data.users.active} · Suspended: {dashboard.data.users.suspended}{' '}
                · Banned: {dashboard.data.users.banned}
              </Text>
              <Text style={styles.muted}>
                Creators: {dashboard.data.users.creators} · Subscribers:{' '}
                {dashboard.data.users.subscribers}
              </Text>
            </Card>
            <Card style={styles.card}>
              <Text style={styles.cardTitle}>Creators & Content</Text>
              <Text style={styles.muted}>
                Pending approval: {dashboard.data.creators.pendingApproval} · Approved:{' '}
                {dashboard.data.creators.approved}
              </Text>
              <Text style={styles.muted}>
                Posts — Visible: {dashboard.data.posts.visible} · Hidden:{' '}
                {dashboard.data.posts.hidden} · Removed: {dashboard.data.posts.removed}
              </Text>
            </Card>
            <Card style={styles.card}>
              <Text style={styles.cardTitle}>Subscriptions & Revenue</Text>
              <Text style={styles.muted}>
                Active subs: {dashboard.data.subscriptions.active} · Pending:{' '}
                {dashboard.data.subscriptions.pending}
              </Text>
              <Text style={styles.muted}>
                Successful payments: {dashboard.data.payments.success} · Total XAF:{' '}
                {formatPlanPrice(dashboard.data.payments.totalRevenueXaf, 'XAF')}
              </Text>
            </Card>
            <Card style={styles.card}>
              <Text style={styles.cardTitle}>Moderation Reports</Text>
              <Text style={styles.muted}>
                Open: {dashboard.data.reports.open} · Resolved: {dashboard.data.reports.resolved} ·
                Dismissed: {dashboard.data.reports.dismissed}
              </Text>
            </Card>
          </View>
        )
      ) : null}

      {tab === 'reports' ? (
        reports.isLoading ? (
          <LoadingState label="Loading reports" />
        ) : reports.isError ? (
          <ErrorState message={reports.error.message} onRetry={() => void reports.refetch()} />
        ) : reports.data?.length ? (
          reports.data.map((report) => (
            <Card key={report.id} style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.badge}>
                  {report.targetType.toUpperCase()} · {report.status.toUpperCase()}
                </Text>
                <Text style={styles.muted}>{new Date(report.createdAt).toLocaleDateString()}</Text>
              </View>
              <Text style={styles.cardTitle}>{report.reason}</Text>
              <Text style={styles.muted}>
                Reported by {report.reporter.name} ({report.reporter.email})
              </Text>
              {report.status === 'open' ? (
                <View style={styles.actions}>
                  {report.targetType === 'post' ? (
                    <Button
                      label="Hide post"
                      onPress={() =>
                        reviewReport.mutate({
                          id: report.id,
                          status: 'resolved',
                          moderationStatus: 'hidden',
                        })
                      }
                    />
                  ) : null}
                  <Button
                    label="Resolve"
                    variant="secondary"
                    onPress={() => reviewReport.mutate({ id: report.id, status: 'resolved' })}
                  />
                  <Button
                    label="Dismiss"
                    variant="text"
                    onPress={() => reviewReport.mutate({ id: report.id, status: 'dismissed' })}
                  />
                </View>
              ) : null}
            </Card>
          ))
        ) : (
          <EmptyState title="No reports" message="There are no reports to review." />
        )
      ) : null}

      {tab === 'creators' ? (
        pendingCreators.isLoading ? (
          <LoadingState label="Loading creator approvals" />
        ) : pendingCreators.isError ? (
          <ErrorState
            message={pendingCreators.error.message}
            onRetry={() => void pendingCreators.refetch()}
          />
        ) : pendingCreators.data?.length ? (
          pendingCreators.data.map((creator) => (
            <Card key={creator.id} style={styles.card}>
              <Text style={styles.cardTitle}>{creator.displayName}</Text>
              <Text style={styles.muted}>
                {creator.username ? `@${creator.username}` : 'No username'} · Applied{' '}
                {new Date(creator.createdAt).toLocaleDateString()}
              </Text>
              <View style={styles.actions}>
                <Button
                  label="Approve"
                  onPress={() =>
                    approveCreator.mutate({ id: creator.id, approvalStatus: 'approved' })
                  }
                />
                <Button
                  label="Reject"
                  variant="secondary"
                  onPress={() =>
                    approveCreator.mutate({ id: creator.id, approvalStatus: 'rejected' })
                  }
                />
              </View>
            </Card>
          ))
        ) : (
          <EmptyState
            title="No pending creators"
            message="All creator applications have been reviewed."
          />
        )
      ) : null}

      {tab === 'users' ? (
        <View style={styles.section}>
          <TextField
            label="Search users"
            value={search}
            onChangeText={setSearch}
            placeholder="Name, email, or username"
          />
          {usersQuery.isLoading ? (
            <LoadingState label="Loading users" />
          ) : usersQuery.isError ? (
            <ErrorState
              message={usersQuery.error.message}
              onRetry={() => void usersQuery.refetch()}
            />
          ) : usersQuery.data?.length ? (
            usersQuery.data.map((u) => (
              <Card key={u.id} style={styles.card}>
                <View style={styles.row}>
                  <Text style={styles.cardTitle}>{u.name}</Text>
                  <Text style={styles.badge}>
                    {u.role} · {u.status}
                  </Text>
                </View>
                <Text style={styles.muted}>{u.email}</Text>
                {u.role !== 'admin' ? (
                  <View style={styles.actions}>
                    {u.status !== 'active' ? (
                      <Button
                        label="Activate"
                        onPress={() => updateUserStatus.mutate({ id: u.id, status: 'active' })}
                      />
                    ) : null}
                    {u.status !== 'suspended' ? (
                      <Button
                        label="Suspend"
                        variant="secondary"
                        onPress={() => updateUserStatus.mutate({ id: u.id, status: 'suspended' })}
                      />
                    ) : null}
                    {u.status !== 'banned' ? (
                      <Button
                        label="Ban"
                        variant="text"
                        onPress={() => updateUserStatus.mutate({ id: u.id, status: 'banned' })}
                      />
                    ) : null}
                  </View>
                ) : null}
              </Card>
            ))
          ) : (
            <EmptyState title="No users found" message="Try a different search term." />
          )}
        </View>
      ) : null}

      {tab === 'transactions' ? (
        transactions.isLoading ? (
          <LoadingState label="Loading transactions" />
        ) : transactions.isError ? (
          <ErrorState
            message={transactions.error.message}
            onRetry={() => void transactions.refetch()}
          />
        ) : transactions.data?.length ? (
          transactions.data.map((tx) => (
            <Card key={tx.id} style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.cardTitle}>{tx.planName}</Text>
                <Text style={styles.badge}>{tx.status.toUpperCase()}</Text>
              </View>
              <Text style={styles.muted}>
                {tx.subscriber.name} ({tx.subscriber.email})
              </Text>
              <Text style={styles.muted}>
                {formatPlanPrice(tx.amount, tx.currency)} · {tx.operator.toUpperCase()}{' '}
                {tx.phoneNumber}
              </Text>
              <Text style={styles.muted}>{new Date(tx.createdAt).toLocaleString()}</Text>
            </Card>
          ))
        ) : (
          <EmptyState title="No transactions" message="Payment records will appear here." />
        )
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  heading: { gap: 6 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tabSelected: { backgroundColor: colors.secondary, borderColor: colors.primary },
  tabText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  tabTextSelected: { color: colors.primary },
  section: { gap: 12 },
  card: { gap: 8 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  muted: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  badge: { color: colors.primary, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
