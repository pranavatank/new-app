import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { makeShadow } from '../../constants/theme';
import { useTheme } from '../../store/ThemeContext';

/** Floating primary action. */
export default function FAB({ icon = 'add', label, onPress, size = 56, style, gradient }) {
  const { C } = useTheme();
  const Shadow = makeShadow(C);
  const colors = gradient || C.gradients.primary;

  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label}
      activeOpacity={0.85} onPress={onPress} style={[{ width: size, height: size }, style]}>
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.base, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors[0],
          borderWidth: StyleSheet.hairlineWidth, borderColor: C.gradientBorder }, Shadow.primary]}
      >
        <Ionicons name={icon} size={size * 0.46} color={gradient ? C.textOnPrimary : C.textOnAction} />
      </LinearGradient>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
});
