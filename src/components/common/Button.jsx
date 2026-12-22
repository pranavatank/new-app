import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Layout, scaleTheme, makeShadow } from '../../constants/theme';
import { useTheme } from '../../store/ThemeContext';

/**
 * variant: 'primary' (gradient fill) | 'secondary' (tinted) | 'ghost' (text only) | 'danger'
 * size: 'sm' | 'md' | 'lg'
 */
export default function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  wrap = true,
  style,
  accessibilityLabel = label,
  accessibilityState,
}) {
  const { C, scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const Shadow = makeShadow(C);

  const sizes = {
    sm: { padV: Spacing.sm, padH: Spacing.md, font: Typography.sizes.base, iconSize: 18 },
    md: { padV: Spacing.md, padH: Spacing.lg, font: Typography.sizes.base, iconSize: 18 },
    lg: { padV: Spacing.lg, padH: Spacing.xl, font: Typography.sizes.md, iconSize: 20 },
  };
  const sz = sizes[size] || sizes.md;
  const isDisabled = disabled || loading;
  const gradient = { primary: C.gradients.primary, secondary: C.gradients.secondary, danger: C.gradients.expense }[variant];
  const foreground = { primary: C.textOnAction, danger: C.textOnPrimary }[variant] ?? C.primary;
  const accessibility = {
    accessibilityRole: 'button',
    accessibilityLabel,
    accessibilityState: { ...accessibilityState, disabled: isDisabled, busy: loading },
    'aria-expanded': accessibilityState?.expanded,
  };

  const content = (
    <>
      <View style={[styles.row, { gap: Spacing.xs }, loading && { opacity: 0 }]} importantForAccessibility="no-hide-descendants">
        {icon && <Ionicons name={icon} size={sz.iconSize} color={foreground} />}
        {!!label && <Text style={{
          fontSize: sz.font, fontWeight: Typography.weights.bold, flexShrink: 1, flexWrap: 'wrap',
          textAlign: 'center', color: foreground,
        }} numberOfLines={wrap ? undefined : 1}>{label}</Text>}
      </View>
      {loading && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.row]}>
        <ActivityIndicator size="small" color={foreground} />
      </View>}
    </>
  );

  const shared = {
    minHeight: Layout.touchTarget,
    paddingVertical: sz.padV,
    paddingHorizontal: sz.padH,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: isDisabled ? 0.5 : 1,
    width: fullWidth ? '100%' : undefined,
  };

  if (gradient) {
    const shadow = isDisabled || variant === 'secondary' ? null : variant === 'danger' ? Shadow.sm : Shadow.primary;
    return (
      <TouchableOpacity {...accessibility} activeOpacity={0.84} onPress={onPress} disabled={isDisabled}
        style={[fullWidth && { width: '100%' }, style]}>
        <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={[shared, { flexGrow: 1, backgroundColor: gradient[0] }, shadow]}>
          {content}
        </LinearGradient>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      {...accessibility}
      activeOpacity={0.72}
      onPress={onPress}
      disabled={isDisabled}
      style={[shared, { backgroundColor: C.transparent }, style]}
    >
      {content}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
});
