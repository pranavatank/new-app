import React, { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, Text, TextInput } from 'react-native';
import { Layout, scaleTheme } from '../../constants/theme';
import { useTheme } from '../../store/ThemeContext';

export default function Input({
  label, style, inputStyle, labelStyle, labelLeading, labelRowStyle, inputRef, prefix, prominent = false, prominentSize = 'hero',
  multiline = false, editable = true, accessibilityLabel, placeholder, value, onFocus, onBlur, ...rest
}) {
  const { C, scale } = useTheme();
  const { Typography, Spacing } = scaleTheme(scale);
  const [focused, setFocused] = useState(false);
  const field = useRef(null);
  const assignRef = useCallback(node => {
    field.current = node;
    if (typeof inputRef === 'function') inputRef(node);
    else if (inputRef) inputRef.current = node;
  }, [inputRef]);
  const centeredAmount = prominent && !!prefix;
  const compactAmount = centeredAmount && prominentSize === 'display' && String(value ?? '').length > 8;
  const fontSize = prominent ? (compactAmount ? Typography.sizes.hero : Typography.sizes[prominentSize]) : Typography.sizes.md;
  const fieldHeight = prominent ? Math.max(Layout.fieldHeight, fontSize + Spacing.sm * 2) : Layout.fieldHeight;
  const weight = prominent ? Typography.weights.heavy : Typography.weights.medium;
  const labelText = typeof label === 'string' ? label : undefined;
  const prefixLabel = !!prefix && <Text accessible={false} importantForAccessibility="no" style={{
    color: centeredAmount ? C.primary : C.textSecondary, fontSize, fontWeight: weight, includeFontPadding: false,
  }}>{prefix}</Text>;
  const input = (
    <TextInput
      {...rest}
      ref={assignRef}
      value={value}
      accessibilityLabel={accessibilityLabel ?? labelText ?? placeholder}
      underlineColorAndroid="transparent"
      placeholder={placeholder}
      placeholderTextColor={C.textMuted}
      multiline={multiline}
      editable={editable}
      onFocus={(event) => { setFocused(true); onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); onBlur?.(event); }}
      style={[{
        flex: 1, minWidth: 0,
        minHeight: multiline ? Math.round(104 * scale) : fieldHeight,
        paddingHorizontal: 0, paddingVertical: Spacing.sm,
        fontSize, fontWeight: weight, color: editable ? C.textPrimary : C.textMuted,
        includeFontPadding: false,
        textAlignVertical: multiline ? 'top' : 'center',
      }, Platform.OS === 'web' && { outlineStyle: 'none' }, inputStyle]}
    />
  );

  return (
    <View style={style}>
      {!!label && (
        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
          centeredAmount && { justifyContent: 'center' }, labelRowStyle]}>
          {labelLeading}
          <Text style={[{
            fontWeight: Typography.weights.bold,
            color: C.textSecondary,
            flexShrink: 1,
            fontSize: Typography.sizes.base,
          }, labelStyle]}>{label}</Text>
        </View>
      )}
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
        paddingHorizontal: Spacing.xs, borderBottomWidth: 2, borderTopLeftRadius: Spacing.xs, borderTopRightRadius: Spacing.xs,
        borderBottomColor: focused && editable ? C.primary : C.fieldBorder,
        backgroundColor: focused && editable && !centeredAmount ? C.bgInput : C.transparent,
        ...(centeredAmount && { justifyContent: 'center', minHeight: fieldHeight }),
      }}>
        {centeredAmount ? <>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => field.current?.focus()} disabled={!editable} />
          <View style={{ maxWidth: '100%', minHeight: fieldHeight, justifyContent: 'center' }}>
            {/* Size the group from the amount so the currency symbol and digits stay centered together. */}
            <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
              style={{ opacity: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingRight: Spacing.xs }}>
              {prefixLabel}
              <Text numberOfLines={1} style={{ flexShrink: 1, fontSize, fontWeight: weight, fontVariant: ['tabular-nums'] }}>
                {value || placeholder || '0'}
              </Text>
            </View>
            <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }]}>
              {prefixLabel}
              {input}
            </View>
          </View>
        </> : <>{prefixLabel}{input}</>}
      </View>
    </View>
  );
}
