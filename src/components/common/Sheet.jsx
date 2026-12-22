import React from 'react';
import { View, Text, Modal, Pressable, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { Layout, scaleTheme, makeShadow } from '../../constants/theme';
import { useTheme } from '../../store/ThemeContext';
import IconButton from './IconButton';
import KeyboardScrollView from './KeyboardScrollView';

/**
 * Shared bottom-sheet modal. Consolidates the duplicated local `Sheet`
 * components previously defined separately in Expense.jsx / ExpenseItems.jsx.
 */
export default function Sheet({ visible, onClose, title, subtitle, titleLeading, children, scroll = true, footer, bodyKey }) {
  const { C, scale } = useTheme();
  const { t } = useTranslation();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const Shadow = makeShadow(C);
  const insets = useSafeAreaInsets();

  const Body = scroll ? KeyboardScrollView : View;
  const bodyProps = scroll
    ? { keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'on-drag', nestedScrollEnabled: true, style: styles.body }
    : {};

  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        enabled={Platform.OS !== 'web'}
      >
        <View style={styles.overlay}>
          <Pressable accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: C.overlay }]} onPress={onClose} />
          <LinearGradient colors={C.gradients.card}
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                backgroundColor: C.bgCard,
                borderColor: C.border,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopLeftRadius: Radius.xxl,
                borderTopRightRadius: Radius.xxl,
                marginTop: insets.top,
                paddingBottom: Platform.OS === 'ios' ? Math.max(insets.bottom, Spacing.sm) : Spacing.sm,
                paddingHorizontal: Spacing.base,
              },
              Shadow.lg,
            ]}
          >
            <View style={[styles.handle, { backgroundColor: C.fieldBorder }]} />
            {!!title && (
              <View style={[styles.header, { marginBottom: subtitle ? Spacing.sm : Spacing.md }]}>
                {titleLeading}
                <View style={styles.title}>
                  <Text accessibilityRole="header" style={{ fontSize: Typography.sizes.lg,
                    fontWeight: Typography.weights.black, color: C.textPrimary }}>{title}</Text>
                  {!!subtitle && <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm, marginTop: 2 }}>{subtitle}</Text>}
                </View>
                <IconButton icon="close" label={t('common.close')} onPress={onClose} />
              </View>
            )}
            <Body key={bodyKey} {...bodyProps}>{children}</Body>
            {footer && <View style={{ paddingTop: Spacing.sm, borderTopColor: C.divider, borderTopWidth: 1 }}>{footer}</View>}
          </LinearGradient>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { width: '100%', maxWidth: Layout.contentWidth, alignSelf: 'center', maxHeight: '94%', paddingTop: 8, overflow: 'hidden' },
  handle: { alignSelf: 'center', width: 34, height: 4, borderRadius: 2, marginBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, minWidth: 0 },
  body: { flexGrow: 0, flexShrink: 1 },
});
