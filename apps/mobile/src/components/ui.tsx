import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import { colors, mono } from '@/theme';

export function Panel({ children, accent, style }: { children: React.ReactNode; accent?: boolean; style?: ViewStyle }) {
  return <View style={[ui.panel, accent && ui.accent, style]}>{children}</View>;
}

export function Button({ label, onPress, primary, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={[ui.button, primary && { backgroundColor: colors.accent, borderColor: colors.accent }, disabled && { opacity: 0.4 }]}>
      <Text style={ui.buttonText}>{label}</Text>
    </Pressable>
  );
}

/** Decimal input that commits on blur/submit; invalid or out-of-range text reverts. Empty commits undefined. */
export function NumberField({
  value,
  onChange,
  placeholder,
  label,
  min = 0,
  max = 1000,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  label: string;
  min?: number;
  max?: number;
}) {
  const [text, setText] = useState(value?.toString() ?? '');
  // Resync when the stored value changes elsewhere (e.g. paste import), without an effect.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value?.toString() ?? '');
  }
  const commit = () => {
    if (text.trim() === '') return onChange(undefined);
    const v = Number(text.replace(',', '.'));
    if (Number.isFinite(v) && v > min && v <= max) onChange(Math.round(v * 10) / 10);
    else setText(value?.toString() ?? '');
  };
  return (
    <TextInput
      value={text}
      onChangeText={setText}
      onBlur={commit}
      onSubmitEditing={commit}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      keyboardType="decimal-pad"
      accessibilityLabel={label}
      style={ui.input}
    />
  );
}

export const ui = StyleSheet.create({
  panel: { backgroundColor: colors.panel, borderColor: colors.border, borderWidth: 1, padding: 12, gap: 6 },
  accent: { borderLeftColor: colors.accent, borderLeftWidth: 3 },
  title: { ...mono, color: colors.text, fontSize: 16, fontWeight: '700', letterSpacing: 1 },
  h2: { ...mono, color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginTop: 8 },
  text: { color: colors.text, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 12 },
  num: { ...mono, color: colors.text, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  button: { borderColor: colors.border, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center' },
  buttonText: { ...mono, color: colors.text, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  input: { ...mono, color: colors.text, borderColor: colors.border, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 6, width: 88, textAlign: 'right' },
  tag: { ...mono, fontSize: 10, fontWeight: '700', borderWidth: 1, borderColor: colors.border, paddingHorizontal: 5, paddingVertical: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8 },
});
