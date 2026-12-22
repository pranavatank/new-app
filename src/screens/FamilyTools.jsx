import React from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import ScreenScrollView from '../components/common/ScreenScrollView';
import { Card, Row, ScreenHeader } from '../components/common';
import { Layout, scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import { privateSms } from '../services/privateSms';

const groups = [
  ['everyday', [
    ['Notes', 'notes', 'document-text-outline', 'iconNotes'],
    ['Places', 'places', 'location-outline', 'iconPlaces'],
    ['Purchases', 'purchases', 'bag-handle-outline', 'iconExpense'],
  ]],
  ['money', [
    ['ExpenseItems', 'expenseItems', 'pricetag-outline', 'iconExpense'],
    ['Recurring', 'recurring', 'repeat-outline', 'iconBalance'],
    ['Vehicle', 'vehicle', 'speedometer-outline', 'iconPlaces'],
  ]],
  ['app', [
    ['Search', 'search', 'search-outline', 'iconHome'],
    ['Settings', 'settings', 'settings-outline', 'iconSettings'],
  ]],
];

export default function FamilyTools({ navigation }) {
  const { C, scale } = useTheme();
  const { Spacing, Typography } = scaleTheme(scale);
  const { t } = useTranslation();

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader showSync title={t('ledger.nav_tools')} />
      <ScreenScrollView contentContainerStyle={{ width: '100%', maxWidth: Layout.contentWidth, alignSelf: 'center', padding: Spacing.base, paddingBottom: Spacing.xl, gap: Spacing.lg }}>
        <Card padding="none">
          <Row icon="grid-outline" iconColor={C.iconExpense} label={t('ui.originalExpenseGrid')}
            subtitle={t('ui.originalExpenseHint')} onPress={() => navigation.navigate('Expense')}
            style={{ paddingHorizontal: Spacing.lg }} />
        </Card>
        {groups.map(([group, links]) => (
          <View key={group} style={{ gap: Spacing.sm }}>
            <Text accessibilityRole="header" style={{ color: C.textPrimary, fontSize: Typography.sizes.md, fontWeight: Typography.weights.bold }}>
              {t('ledger.tools_' + group)}
            </Text>
            <Card padding="none">
              {links.map(([route, label, icon, accent], index) => (
                <Row key={route} icon={icon} iconColor={C[accent]} label={t('ledger.tool_' + label)}
                  onPress={() => navigation.navigate(route)}
                  style={{ paddingHorizontal: Spacing.lg, borderTopWidth: index ? 1 : 0, borderTopColor: C.divider }} />
              ))}
            </Card>
          </View>
        ))}
        <View style={{ gap: Spacing.sm }}>
          <Text accessibilityRole="header" style={{ color: C.textPrimary, fontSize: Typography.sizes.md, fontWeight: Typography.weights.bold }}>{t('familySharing.title')}</Text>
          <Card padding="none">
            <Row icon="people-outline" iconColor={C.iconTask} label={t('familySharing.title')}
              onPress={() => navigation.navigate('Settings', { openFamily: true })} style={{ paddingHorizontal: Spacing.lg }} />
          </Card>
        </View>
        {privateSms && <Card padding="none">
          <Row icon="chatbubbles-outline" iconColor={C.iconExpense} label={t('ui.smsTools')}
            subtitle={t('ui.smsToolsHint')} onPress={() => navigation.navigate('Settings', { openPrivateSms: true })}
            style={{ paddingHorizontal: Spacing.lg }} />
        </Card>}
      </ScreenScrollView>
    </View>
  );
}
