import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FAB } from './common';
import { dockBottomGap, dockLayout, Layout, makeShadow } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';

const tabs = [
  { name: 'DailyBook', label: 'ledger.nav_today', icon: 'home' },
  { name: 'MonthlyLedger', label: 'ledger.nav_month', icon: 'calendar' },
  { name: 'Tasks', label: 'nav.tasks', icon: 'checkbox' },
  { name: 'FamilyTools', label: 'ledger.nav_tools', icon: 'grid' },
];

export default function AppTabBar({ state, navigation, onAddExpense }) {
  const { C } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const narrow = width - insets.left - insets.right < 354;
  const selected = state.routes[state.index]?.name;
  const section = tabs.some(tab => tab.name === selected) ? selected : 'FamilyTools';

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (keyboardVisible) return null;

  const renderTab = tab => {
    const route = state.routes.find(route => route.name === tab.name);
    const highlighted = section === tab.name;
    const open = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (selected !== tab.name && !event.defaultPrevented) navigation.navigate(tab.name);
    };
    return (
      <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={t(tab.label)}
        accessibilityState={{ selected: highlighted }} onPress={open}
        onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })} style={styles.slot}>
        {({ pressed }) => (
          <View style={[styles.indicator, { backgroundColor: highlighted ? C.primaryDim : pressed ? C.bgElevated : C.transparent }]}>
            <Ionicons name={highlighted ? tab.icon : tab.icon + '-outline'} size={23}
              color={highlighted ? C.primary : C.textSecondary} />
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={[styles.wrap, {
      bottom: dockBottomGap(insets.bottom),
      paddingLeft: insets.left + (narrow ? 7 : 20),
      paddingRight: insets.right + (narrow ? 7 : 20),
    }]}>
      <LinearGradient colors={C.gradients.dock} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={[styles.dock, makeShadow(C).lg, { backgroundColor: C.bgCard, borderColor: C.border }]}>
        {tabs.slice(0, 2).map(renderTab)}
        <View style={styles.slot}>
          <FAB size={dockLayout.actionSize} label={t('ledger.add_expense')} onPress={onAddExpense} />
        </View>
        {tabs.slice(2).map(renderTab)}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, zIndex: 1, alignItems: 'center' },
  dock: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: Layout.navigationWidth,
    paddingHorizontal: 4, paddingVertical: dockLayout.verticalPadding, borderWidth: dockLayout.borderWidth, borderRadius: 32 },
  slot: { flex: 1, minWidth: 0, minHeight: Layout.touchTarget, alignItems: 'center', justifyContent: 'center' },
  indicator: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
