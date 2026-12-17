import { Text, type TextProps, StyleSheet } from 'react-native';

import { colors } from '@/theme/colors';

type Props = TextProps & { children: React.ReactNode };

export function Heading({ style, ...props }: Props) {
  return <Text accessibilityRole="header" {...props} style={[styles.heading, style]} />;
}

export function Body({ style, ...props }: Props) {
  return <Text {...props} style={[styles.body, style]} />;
}

export function Label({ style, ...props }: Props) {
  return <Text {...props} style={[styles.label, style]} />;
}

const styles = StyleSheet.create({
  heading: { color: colors.text, fontSize: 28, lineHeight: 34, fontWeight: '700' },
  body: { color: colors.textMuted, fontSize: 15, lineHeight: 23 },
  label: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
});
