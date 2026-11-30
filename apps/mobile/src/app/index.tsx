import { LoadingIndicator } from '@/components/ui/feedback';

/** AuthGate selects the first destination after restoring the stored session. */
export default function IndexScreen() {
  return <LoadingIndicator label="Opening CreatorHub" />;
}
