import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ActivityIndicator, Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Layout, scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import useAppStore from '../store/useAppStore';
import { translateCategoryName } from '../constants/defaultCategories';
import { paymentLabel } from '../utils/cash';
import { formatLedgerDate } from '../utils/dateUtils';
import { formatRupees as fmtAmount } from '../utils/currency';
import ScreenScrollView from '../components/common/ScreenScrollView';
import {
  Card, Input, Chip, Badge, Row, IconBadge, EmptyState, SectionHeader, ScreenHeader,
} from '../components/common';
import {
  searchExpenses, searchNotes, searchTasks, getAllCategories, SEARCH_MIN_QUERY_LENGTH,
} from '../db/queries';

const SEARCH_DEBOUNCE_MS = 280;
const EMPTY_RESULTS = { expenses: [], notes: [], tasks: [] };

export default function SearchScreen({ navigation }) {
  const { t, i18n } = useTranslation();
  const fmtDate = value => formatLedgerDate(value, i18n.language);
  const { C, scale } = useTheme();
  const { Spacing, Typography } = scaleTheme(scale);
  const st = styles(scale);
  const ledgerRevision = useAppStore(state => state.ledgerRevision);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);

  const [query,       setQuery]       = useState('');
  const [results,     setResults]     = useState(EMPTY_RESULTS);
  const [searching,   setSearching]   = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scope, setScope] = useState('all');
  const [attempt, setAttempt] = useState(0);
  const bi = (en, gu) => i18n.language === 'gu' ? gu : en;

  useEffect(() => {
    const q = query.trim();
    if (q.length < SEARCH_MIN_QUERY_LENGTH) {
      setResults(EMPTY_RESULTS);
      setSearching(false);
      setHasSearched(false);
      setFailed(false);
      return;
    }
    setSearching(true);
    setFailed(false);
    const handle = setTimeout(() => {
      try {
        const qLower = q.toLowerCase();
        const matchedCategoryIds = getAllCategories()
          .filter((cat) => translateCategoryName(cat.name, t).toLowerCase().includes(qLower))
          .map((cat) => cat.id);
        setResults({
          expenses: searchExpenses(q, undefined, matchedCategoryIds),
          notes:    searchNotes(q),
          tasks:    searchTasks(q),
        });
      } catch (e) {
        console.error('search error:', e);
        setResults(EMPTY_RESULTS);
        setFailed(true);
      } finally {
        setSearching(false);
        setHasSearched(true);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query, ledgerRevision, attempt]);

  const openDay = (date, screen) => {
    if (date) setSelectedDate(date);
    navigation.navigate(screen);
  };

  const total = scope === 'all' ? results.expenses.length + results.notes.length + results.tasks.length : results[scope].length;
  const q = query.trim();
  const tooShort = q.length < SEARCH_MIN_QUERY_LENGTH;

  return (
    <View style={[st.root, { backgroundColor: C.bg }]}>

      <ScreenHeader
        title={t('search.title')}
        subtitle={t('search.subtitle')}
        onBack={() => navigation.goBack()}
      />

      <View style={[st.searchRow, { backgroundColor: C.bgCard, borderBottomColor: C.border }]}>
        <Ionicons name="search" size={20} color={C.primary} style={{ marginRight: Spacing.sm }} />
        <Input
          style={{ flex: 1 }}
          value={query}
          onChangeText={setQuery}
          placeholder={t('search.placeholder')}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          maxLength={80}
        />
        <TouchableOpacity
          onPress={() => setQuery('')}
          disabled={!query}
          style={[st.clearBtn, !query && { opacity: 0 }]}
          accessibilityRole="button"
          accessible={Boolean(query)}
          importantForAccessibility={query ? 'yes' : 'no-hide-descendants'}
          accessibilityLabel={t('search.clear')}
        >
          <Ionicons name="close-circle" size={22} color={C.textMuted} />
        </TouchableOpacity>
      </View>

      <View style={{ backgroundColor: C.bgCard, paddingHorizontal: Spacing.base, paddingBottom: Spacing.md, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs }}>
        {[
          ['all', bi('All', 'બધું')],
          ['expenses', t('search.expenses')],
          ['notes', t('search.notes')],
          ['tasks', t('search.tasks')],
        ].map(([key, label]) => <Chip key={key} label={label} color={C.primary} active={scope === key}
          size="md" style={{ minHeight: Layout.touchTarget }} onPress={() => setScope(key)} />)}
      </View>
      <ScreenScrollView
        style={st.scroll}
        contentContainerStyle={st.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {tooShort ? (
          <EmptyState
            icon="search-outline"
            title={t('search.prompt')}
            subtitle={q.length === 0 ? t('search.promptSub') : t('search.minChars')}
          />
        ) : searching ? (
          <View style={st.loadingBox}>
            <ActivityIndicator size="small" color={C.primary} />
            <Text style={[st.loadingTxt, { color: C.textSecondary }]}>{t('search.searching')}</Text>
          </View>
        ) : failed ? (
          <View>
            <EmptyState icon="alert-circle-outline" title={bi('Search unavailable', 'શોધ ઉપલબ્ધ નથી')}
              subtitle={bi('Please try again.', 'કૃપા કરીને ફરી પ્રયાસ કરો.')} />
            <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(n => n + 1)} style={{ alignSelf: 'center', padding: Spacing.md }}>
              <Text style={{ color: C.primary, fontWeight: Typography.weights.bold }}>{bi('Retry', 'ફરી પ્રયાસ કરો')}</Text>
            </TouchableOpacity>
          </View>
        ) : hasSearched && total === 0 ? (
          <EmptyState
            icon="alert-circle-outline"
            title={t('search.noResults')}
            subtitle={t('search.noResultsSub')}
          />
        ) : (
          <>
            {(scope === 'all' || scope === 'expenses') && results.expenses.length > 0 && (
              <Card style={st.group}>
                <SectionHeader
                  icon="wallet"
                  color={C.iconExpense}
                  title={t('search.expenses')}
                  badge={results.expenses.length}
                />
                {results.expenses.map((r) => {
                  const useItemIcon = !!r.item_name;
                  const rawIcon     = useItemIcon ? r.item_icon      : r.category_icon;
                  const rawIconType = useItemIcon ? r.item_icon_type : r.category_icon_type;
                  const label = r.item_name
                    ? `${translateCategoryName(r.category_name, t)} · ${r.item_name}`
                    : translateCategoryName(r.category_name, t);
                  return (
                    <TouchableOpacity
                      key={`exp-${r.id}`}
                      activeOpacity={0.7}
                      onPress={() => openDay(r.date, 'DailyBook')}
                      style={[st.resultRow, { borderBottomColor: C.divider }]}
                    >
                      <IconBadge
                        photoUri={rawIconType === 'image' ? rawIcon : undefined}
                        emoji={rawIconType !== 'image' ? (rawIcon || '💰') : undefined}
                        size={38}
                        color={C.iconExpense}
                        style={{ marginRight: Spacing.md }}
                      />
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={[st.rowTitle, { color: C.textPrimary }]}>{label}</Text>
                        <Text numberOfLines={1} style={[st.rowSub, { color: C.textMuted }]}>
                          {fmtDate(r.date)}{r.note ? ` · ${r.note}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={[st.amount, { color: C.expense }]}>{fmtAmount(r.amount)}</Text>
                        <Chip
                          label={t(paymentLabel(r.payment_type))}
                          color={r.payment_type === 'online' ? C.online : C.income}
                        />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </Card>
            )}

            {(scope === 'all' || scope === 'notes') && results.notes.length > 0 && (
              <Card style={st.group}>
                <SectionHeader
                  icon="document-text"
                  color={C.iconNotes}
                  title={t('search.notes')}
                  badge={results.notes.length}
                />
                {results.notes.map((n) => (
                  <TouchableOpacity
                    key={`note-${n.id}`}
                    activeOpacity={0.7}
                    onPress={() => openDay(n.date, 'Notes')}
                    style={[st.resultRow, { borderBottomColor: C.divider }]}
                  >
                    <IconBadge icon="reader-outline" size={38} color={C.iconNotes} style={{ marginRight: Spacing.md }} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={[st.rowTitle, { color: C.textPrimary }]}>{n.text}</Text>
                      <Text numberOfLines={1} style={[st.rowSub, { color: C.textMuted }]}>{fmtDate(n.date)}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
                  </TouchableOpacity>
                ))}
              </Card>
            )}

            {(scope === 'all' || scope === 'tasks') && results.tasks.length > 0 && (
              <Card style={st.group}>
                <SectionHeader
                  icon="checkmark-circle"
                  color={C.iconTask}
                  title={t('search.tasks')}
                  badge={results.tasks.length}
                />
                {results.tasks.map((tk) => {
                  const done = tk.status === 'completed';
                  return (
                    <Row
                      key={`task-${tk.id}`}
                      icon={done ? 'checkmark-circle' : 'ellipse-outline'}
                      iconColor={done ? C.income : C.iconTask}
                      label={tk.title}
                      subtitle={fmtDate(tk.start_date)}
                      onPress={() => openDay(tk.start_date, 'Tasks')}
                      right={
                        <Badge
                          label={done ? t('tasks.completed') : t('tasks.pending')}
                          color={done ? C.income : C.iconTask}
                        />
                      }
                      style={{ borderBottomWidth: 1, borderBottomColor: C.divider }}
                    />
                  );
                })}
              </Card>
            )}
          </>
        )}

      </ScreenScrollView>
    </View>
  );
}

const styles = (scale) => {
  const { Typography, Spacing } = scaleTheme(scale);
  return StyleSheet.create({
    root:       { flex: 1, maxWidth: Platform.OS === 'web' ? 1200 : '100%', width: '100%', alignSelf: 'center' },
    searchRow:  { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.base, paddingVertical: Spacing.md, borderBottomWidth: 1 },
    clearBtn:   { width: Layout.touchTarget, height: Layout.touchTarget, alignItems: 'center', justifyContent: 'center' },
    scroll:     { flex: 1 },
    content:    { padding: Spacing.base },
    group:      { marginBottom: Spacing.base },
    resultRow:  { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md, borderBottomWidth: 1 },
    rowTitle:   { fontSize: Typography.sizes.base, fontWeight: Typography.weights.semibold },
    rowSub:     { fontSize: Typography.sizes.xs, marginTop: 2 },
    amount:     { fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold },
    loadingBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm },
    loadingTxt: { fontSize: Typography.sizes.sm, marginTop: Spacing.sm },
  });
};
