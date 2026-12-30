import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors } from '@/theme/colors';

type Props = TextInputProps & {
  label: string;
  error?: string;
  passwordToggle?: boolean;
};

export function TextField({
  label,
  error,
  passwordToggle = false,
  secureTextEntry,
  onFocus,
  onBlur,
  style,
  ...props
}: Props) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const secure = passwordToggle ? !visible : secureTextEntry;
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputShell, focused && styles.inputFocused, error && styles.inputError]}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          placeholderTextColor={colors.textMuted}
          secureTextEntry={secure}
          style={[styles.input, style]}
          {...props}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        {passwordToggle && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            hitSlop={10}
            onPress={() => setVisible((value) => !value)}
            style={styles.toggle}
          >
            <Text style={styles.toggleText}>{visible ? 'Hide' : 'Show'}</Text>
          </Pressable>
        )}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { color: colors.text, fontSize: 14, fontWeight: '600' },
  inputShell: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    paddingHorizontal: 15,
  },
  inputFocused: { borderColor: colors.primary, borderWidth: 2, paddingHorizontal: 14 },
  inputError: { borderColor: colors.danger },
  input: { flex: 1, minHeight: 52, color: colors.text, fontSize: 16 },
  toggle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  toggleText: { color: colors.primary, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 13 },
});
