import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { scaleTheme, makeShadow } from '../../constants/theme';
import { useTheme } from '../../store/ThemeContext';

/**
 * Base surface used everywhere a "card" is needed (replaces the many
 * per-screen local `Card` consts). Use an explicit gradient for emphasis
 * or disable the surface treatment with `gradient={false}`.
 */
export default function Card({
  children,
  style,
  gradient,
  padding = 'base',
  elevation = 'sm', // 'none' | 'sm' | 'md' | 'lg'
  ...rest
}) {
  const { C, scale } = useTheme();
  const { Spacing, Radius } = scaleTheme(scale);
  const Shadow = makeShadow(C);

  const pad = padding === 'none' ? 0 : Spacing[padding] ?? Spacing.base;
  const shadowStyle = elevation === 'none' ? null : Shadow[elevation] || Shadow.sm;

  const base = {
    borderRadius: Radius.xl,
    padding: pad,
    borderWidth: 1,
    borderColor: C.border,
  };

  const tint = StyleSheet.flatten(style)?.backgroundColor;
  if (gradient !== false && (gradient || tint !== C.transparent)) {
    const colors = Array.isArray(gradient) ? gradient : tint && tint !== C.bgCard ? [tint, C.bgCard] : C.gradients.card;
    return (
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[base, { backgroundColor: colors[0] }, shadowStyle, style]}
        {...rest}
      >
        {children}
      </LinearGradient>
    );
  }

  return (
    <View style={[base, { backgroundColor: C.bgCard }, shadowStyle, style]} {...rest}>
      {children}
    </View>
  );
}
