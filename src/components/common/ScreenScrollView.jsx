import React, { forwardRef } from 'react';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dockBottomGap, dockLayout } from '../../constants/theme';
import KeyboardScrollView from './KeyboardScrollView';

const ScreenScrollView = forwardRef(function ScreenScrollView({ contentContainerStyle, ...props }, ref) {
  const insets = useSafeAreaInsets();
  const style = StyleSheet.flatten(contentContainerStyle);
  const padding = style?.paddingBottom ?? style?.paddingVertical ?? style?.padding ?? 0;
  const clearance = dockBottomGap(insets.bottom) + dockLayout.actionSize
    + 2 * (dockLayout.verticalPadding + dockLayout.borderWidth);

  return <KeyboardScrollView ref={ref} {...props}
    contentContainerStyle={[contentContainerStyle, { paddingBottom: padding + clearance }]} />;
});

export default ScreenScrollView;
