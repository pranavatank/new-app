import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Layout, scaleTheme } from '../../constants/theme';
import { useTheme } from '../../store/ThemeContext';

export default function SegmentedControl({ options, value, onChange, style, wrap = false }) {
  const { C, scale } = useTheme();
  const { Radius, Spacing, Typography } = scaleTheme(scale);

  return (
    <View accessibilityRole="tablist" style={[{
      flexDirection: 'row', flexWrap: wrap ? 'wrap' : 'nowrap', gap: Spacing.xs, padding: Spacing.xs,
      backgroundColor: C.bgElevated, borderRadius: Radius.lg, borderColor: C.border, borderWidth: 1,
    }, style]}>
      {options.map(([key, label]) => {
        const selected = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => { if (!selected) onChange(key); }}
            style={({ pressed }) => ({
              flexGrow: 1, flexBasis: wrap ? '44%' : 0, minWidth: 0, minHeight: Layout.touchTarget, justifyContent: 'center',
              paddingHorizontal: Spacing.xs, paddingVertical: Spacing.sm, borderWidth: 1, borderRadius: Radius.md,
              borderColor: selected ? C.border : C.transparent,
              backgroundColor: selected ? C.bgCard : pressed ? C.primaryDim : C.transparent,
            })}
          >
            <Text style={{
              textAlign: 'center', color: selected ? C.primary : C.textSecondary,
              fontWeight: Typography.weights.bold, fontSize: Typography.sizes.sm,
            }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
