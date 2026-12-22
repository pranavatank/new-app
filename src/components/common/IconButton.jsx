import React from 'react';
import { ActivityIndicator, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Layout, scaleTheme } from '../../constants/theme';
import { useTheme } from '../../store/ThemeContext';

export default function IconButton({ icon, label, onPress, style, disabled = false, busy = false,
  color, accessibilityState, variant = 'tonal', onHoverIn, onHoverOut }) {
  const { C, scale } = useTheme();
  const { Radius } = scaleTheme(scale);
  const quiet = variant === 'quiet';
  const foreground = color ?? (quiet ? C.textSecondary : C.primary);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ ...accessibilityState, disabled, busy }}
      aria-expanded={accessibilityState?.expanded} onPress={onPress} disabled={disabled} onHoverIn={onHoverIn} onHoverOut={onHoverOut}
      style={({ pressed }) => [{
        width: Layout.touchTarget,
        height: Layout.touchTarget,
        borderRadius: Radius.lg,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? C.primaryDim : quiet ? C.transparent : C.bgElevated,
        opacity: disabled ? 0.45 : 1,
      }, style]}>
      {busy ? <ActivityIndicator size="small" color={foreground} /> : <Ionicons name={icon} size={22} color={foreground} />}
    </Pressable>
  );
}
