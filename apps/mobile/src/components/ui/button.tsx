import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors } from '@/theme/colors';

type Props = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'text';
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  variant = 'primary',
  loading = false,
  disabled,
  style,
  ...props
}: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        variantStyles[variant],
        disabled && !loading && styles.disabled,
        pressed && !disabled && !loading && styles.pressed,
        style,
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.surface : colors.primary} />
      ) : (
        <Text
          style={[
            styles.text,
            variant === 'secondary' && styles.secondaryText,
            variant === 'text' && styles.textLink,
            disabled && styles.disabledText,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const variantStyles = {
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.secondary },
  text: { backgroundColor: 'transparent' },
};

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primary: variantStyles.primary,
  secondary: variantStyles.secondary,
  text: { color: colors.surface, fontSize: 16, fontWeight: '700' },
  secondaryText: { color: colors.primary },
  textLink: { color: colors.primary, fontWeight: '600' },
  disabled: { backgroundColor: '#F4F3F7' },
  disabledText: { color: colors.textMuted },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
});
