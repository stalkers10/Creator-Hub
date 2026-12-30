import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { useCreatorDashboard } from '@/features/creators/creators.service';
import { relativeTime } from '@/features/subscriber/format';
import { colors } from '@/theme/colors';

export function StudioDashboard({ root = false }: { root?: boolean }) {
  const router = useRouter();
  const query = useCreatorDashboard();

  return (
    <Screen>
      {!root && (
        <Button label="Back" variant="text" onPress={() => router.back()} style={styles.back} />
      )}
      <View style={styles.heading}>
        <Text style={styles.title}>Your studio</Text>
        <Text style={styles.subtitle}>Audience growth and post performance.</Text>
      </View>

      {query.isLoading ? (
        <LoadingState label="Loading creator analytics" />
      ) : query.isError || !query.data ? (
        <ErrorState
          message={query.error?.message ?? 'Could not load dashboard.'}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <Card style={styles.statusCard}>
            <Text style={styles.metaLabel}>Approval status</Text>
            <Text style={styles.approval}>{query.data.approvalStatus}</Text>
          </Card>

          <View style={styles.grid}>
            <MetricCard label="Followers" value={query.data.followerCount} />
            <MetricCard label="Active subscribers" value={query.data.activeSubscriberCount} />
            <MetricCard label="Published posts" value={query.data.publishedPostCount} />
            <MetricCard label="Total views" value={query.data.totalViews} />
            <MetricCard label="Total likes" value={query.data.totalLikes} />
            <MetricCard label="Total comments" value={query.data.totalComments} />
          </View>

          <Text style={styles.sectionTitle}>Studio tools</Text>
          <Card>
            <Button
              label="Your content"
              variant="secondary"
              onPress={() => router.push('/(subscriber)/content/manage')}
            />
            <Button
              label="Membership tiers"
              variant="secondary"
              onPress={() => router.push('/(subscriber)/profile/plans')}
            />
            <Button
              label="Edit creator profile"
              variant="secondary"
              onPress={() => router.push('/(subscriber)/profile/creator-edit')}
            />
          </Card>
          <Text style={styles.sectionTitle}>Post breakdown</Text>
          {query.data.posts.length ? (
            query.data.posts.map((post) => (
              <Card key={post.id} style={styles.postCard}>
                <View style={styles.row}>
                  <Text style={styles.postType}>
                    {post.type.toUpperCase()}
                    {post.isPremium ? ' · MEMBERS' : ''}
                  </Text>
                  <Text style={styles.muted}>{relativeTime(post.createdAt)}</Text>
                </View>
                <Text style={styles.caption} numberOfLines={2}>
                  {post.caption || 'Untitled post'}
                </Text>
                <View style={styles.metricsRow}>
                  <Text style={styles.metric}>{post.viewCount} views</Text>
                  <Text style={styles.metric}>{post.likeCount} likes</Text>
                  <Text style={styles.metric}>{post.commentCount} comments</Text>
                </View>
                <Button
                  label="Edit post"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/(subscriber)/content/edit/[id]',
                      params: { id: post.id },
                    })
                  }
                />
              </Card>
            ))
          ) : (
            <EmptyState
              title="No posts yet"
              message="Publish your first post to start tracking views, likes, and comments."
              actionLabel="Create post"
              onAction={() => router.replace('/(tabs)/create')}
            />
          )}
        </>
      )}
    </Screen>
  );
}

function MetricCard({ label, value }: { label: string; value: number }) {
  return (
    <Card style={styles.metricCard}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  heading: { gap: 6 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14 },
  statusCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metaLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  approval: { color: colors.primary, fontSize: 13, fontWeight: '800', textTransform: 'capitalize' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { width: '48%', alignItems: 'center', gap: 4, paddingVertical: 14 },
  metricValue: { color: colors.text, fontSize: 22, fontWeight: '800' },
  metricLabel: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: 4 },
  postCard: { gap: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  postType: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  muted: { color: colors.textMuted, fontSize: 12 },
  caption: { color: colors.text, fontSize: 14, fontWeight: '600' },
  metricsRow: { flexDirection: 'row', gap: 14 },
  metric: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
});
