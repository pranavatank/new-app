import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, Alert, Platform, TouchableOpacity,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Typography as BaseTypography, scaleTheme } from '../constants/theme';
import { translateCategoryName } from '../constants/defaultCategories';
import useAppStore from '../store/useAppStore';
import { useTheme } from '../store/ThemeContext';
import { parseCashAmount, paymentLabel } from '../utils/cash';
import { formatRupees } from '../utils/currency';
import ScreenScrollView from '../components/common/ScreenScrollView';
import {
  AmountInput, Card, Button, Sheet, Input, Chip, Badge, IconBadge,
  EmptyState, SectionHeader, ScreenHeader, SegmentedControl,
} from '../components/common';
import {
  getAllRecurringExpenses,
  addRecurringExpense,
  updateRecurringExpense,
  deleteRecurringExpense,
  toggleRecurringExpenseActive,
  getAllCategories,
  getAllCategoryItems,
  computeFirstDueDate,
} from '../db/queries';

const DAYS_OF_MONTH = Array.from({ length: 31 }, (_, i) => i + 1);
const WEEKDAY_KEYS  = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export default function RecurringScreen() {
  const navigation = useNavigation();
  const { C, scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const { t, i18n } = useTranslation();
  const bi = (en, gu) => i18n.language === 'gu' ? gu : en;
  const dateLabel = value => value ? new Date(value + 'T00:00:00').toLocaleDateString(i18n.language === 'gu' ? 'gu-IN-u-nu-latn' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const s = styles(scale);

  const ledgerRevision = useAppStore(state => state.ledgerRevision);
  const [rules, setRules]           = useState([]);
  const [categories, setCategories] = useState([]);
  const [items, setItems]           = useState([]);
  const [sheetOpen, setSheetOpen]   = useState(false);
  const [editingId, setEditingId]   = useState(null);
  const [saving, setSaving]         = useState(false);

  const [categoryId, setCategoryId]   = useState(null);
  const [itemId, setItemId]           = useState(null);
  const [amount, setAmount]           = useState('');
  const [paymentType, setPaymentType] = useState('locker');
  const [note, setNote]               = useState('');
  const [frequency, setFrequency]     = useState('monthly');
  const [dayOfMonth, setDayOfMonth]   = useState(1);
  const [dayOfWeek, setDayOfWeek]     = useState(1);
  const [selectingCategory, setSelectingCategory] = useState(false);
  const [selectingDays, setSelectingDays] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');

  const load = useCallback(() => {
    try {
      setRules(getAllRecurringExpenses());
      setCategories(getAllCategories());
    } catch (e) {
      console.warn('Recurring load failed:', e?.message || e);
    }
  }, [ledgerRevision]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const loadItems = (catId) => {
    if (!catId) { setItems([]); return; }
    try { setItems(getAllCategoryItems(catId)); }
    catch (_) { setItems([]); }
  };

  const resetForm = () => {
    setEditingId(null);
    setCategoryId(null);
    setItemId(null);
    setAmount('');
    setPaymentType('locker');
    setNote('');
    setFrequency('monthly');
    setDayOfMonth(1);
    setDayOfWeek(1);
    setSelectingCategory(false);
    setSelectingDays(false);
    setCategorySearch('');
    setItems([]);
  };

  const openAdd = () => { resetForm(); setSheetOpen(true); };

  const openEdit = (rule) => {
    setEditingId(rule.id);
    setCategoryId(rule.category_id);
    setItemId(rule.item_id ?? null);
    setAmount(String(rule.amount ?? ''));
    setPaymentType(rule.payment_type || 'cash');
    setNote(rule.note || '');
    setFrequency(rule.frequency === 'weekly' ? 'weekly' : 'monthly');
    setDayOfMonth(rule.day_of_month || 1);
    setDayOfWeek(rule.day_of_week ?? 1);
    setSelectingCategory(false);
    setSelectingDays(false);
    setCategorySearch('');
    loadItems(rule.category_id);
    setSheetOpen(true);
  };

  const pickCategory = (id) => {
    setCategoryId(id);
    setItemId(null);
    loadItems(id);
    setSelectingCategory(false);
    setCategorySearch('');
  };

  const handleSave = () => {
    const amt = parseCashAmount(amount);
    if (!categoryId)      { Alert.alert(t('recurring.title'), t('recurring.errNoCategory')); return; }
    if (!Number.isFinite(amt) || amt <= 0) { Alert.alert(t('recurring.title'), t('recurring.errNoAmount')); return; }

    const payload = {
      categoryId,
      itemId,
      amount: amt,
      paymentType,
      note: note.trim() ? note.trim() : null,
      frequency,
      dayOfMonth,
      dayOfWeek,
    };

    setSaving(true);
    try {
      if (editingId) updateRecurringExpense(editingId, payload);
      else           addRecurringExpense(payload);
      setSheetOpen(false);
      resetForm();
      load();
    } catch (e) {
      Alert.alert(t('recurring.title'), String(e?.message || e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (rule) => {
    Alert.alert(
      t('recurring.deleteTitle'),
      t('recurring.deleteMsg'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            try { deleteRecurringExpense(rule.id); setSheetOpen(false); resetForm(); load(); }
            catch (e) { Alert.alert(t('recurring.title'), String(e?.message || e)); }
          },
        },
      ]
    );
  };

  const handleToggle = (rule) => {
    try { toggleRecurringExpenseActive(rule.id); load(); }
    catch (e) { Alert.alert(t('recurring.title'), String(e?.message || e)); }
  };

  const freqLabel = (rule) => {
    if (rule.frequency === 'weekly') {
      return `${t('recurring.weekly')} · ${t(`recurring.weekdays.${WEEKDAY_KEYS[rule.day_of_week ?? 1]}`)}`;
    }
    return `${t('recurring.monthly')} · ${t('recurring.dayN', { day: rule.day_of_month })}`;
  };

  const activeRules = rules.filter(r => r.is_active === 1);
  const pausedRules = rules.filter(r => r.is_active !== 1);

  const renderRule = (rule) => {
    const paused  = rule.is_active !== 1;
    const isPhoto = rule.category_icon_type === 'photo';
    return (
      <Card key={rule.id} style={[s.ruleCard, paused && s.ruleCardPaused]}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => openEdit(rule)}
          style={s.ruleRow}
        >
          <IconBadge
            emoji={isPhoto ? undefined : rule.category_icon}
            photoUri={isPhoto ? rule.category_icon : undefined}
            color={C.iconExpense}
            size={44}
          />
          <View style={{ flex: 1, marginLeft: Spacing.md }}>
            <Text
              numberOfLines={2}
              style={{ fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold, color: C.textPrimary }}
            >
              {translateCategoryName(rule.category_name, t)}{rule.item_name ? ' · ' + rule.item_name : ''}
            </Text>
            <View style={s.metaRow}>
              <Ionicons name="repeat" size={12} color={C.textSecondary} style={{ marginRight: 4 }} />
              <Text numberOfLines={1} style={{ fontSize: Typography.sizes.xs, color: C.textSecondary, flexShrink: 1 }}>
                {freqLabel(rule)}
              </Text>
            </View>
            <View style={s.metaRow}>
              <Ionicons name="time-outline" size={12} color={C.textMuted} style={{ marginRight: 4 }} />
              <Text numberOfLines={1} style={{ fontSize: Typography.sizes.xs, color: C.textMuted, flexShrink: 1 }}>
                {t('recurring.nextDue')}: {dateLabel(rule.next_due_date)}
              </Text>
            </View>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4, marginLeft: Spacing.sm }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: Typography.sizes.lg, fontWeight: Typography.weights.black, color: C.expense }}
            >
              {formatRupees(rule.amount, i18n.language)}
            </Text>
            <Badge
              label={t(paymentLabel(rule.payment_type))}
              color={rule.payment_type === 'online' ? C.online : C.income}
            />
            {paused && (
              <Badge label={t('recurring.pausedSection')} color={C.textMuted} />
            )}
          </View>
        </TouchableOpacity>

        <View style={s.actionRow}>
          <Button variant="ghost" size="sm" icon="create-outline" label={t('common.edit')} onPress={() => openEdit(rule)} style={{ flex: 1 }} />
          <Button
            variant="secondary"
            size="sm"
            icon={paused ? 'play' : 'pause'}
            label={paused ? t('recurring.resume') : t('recurring.pause')}
            onPress={() => handleToggle(rule)}
            style={{ flex: 1 }}
          />
        </View>
      </Card>
    );
  };

  return (
    <View style={[s.root, { backgroundColor: C.bg }]}>

      <ScreenHeader
        title={t('recurring.title')}
        subtitle={t('recurring.subtitle')}
        onBack={() => navigation.goBack()}
        rightIcon="add"
        rightLabel={t('recurring.addTitle')}
        onRightPress={openAdd}
      />

      <ScreenScrollView
        style={s.scroll}
        contentContainerStyle={{ padding: Spacing.base }}
        showsVerticalScrollIndicator={false}
      >
        {rules.length === 0 ? (
          <EmptyState
            icon="repeat-outline"
            title={t('recurring.emptyTitle')}
            subtitle={t('recurring.emptySubtitle')}
          />
        ) : (
          <>
            {activeRules.length > 0 && (
              <>
                <SectionHeader
                  title={t('recurring.activeSection')}
                  icon="repeat"
                  color={C.income}
                  badge={String(activeRules.length)}
                  style={{ marginTop: Spacing.sm }}
                />
                {activeRules.map(renderRule)}
              </>
            )}
            {pausedRules.length > 0 && (
              <>
                <SectionHeader
                  title={t('recurring.pausedSection')}
                  icon="pause-circle"
                  color={C.textMuted}
                  badge={String(pausedRules.length)}
                  style={{ marginTop: Spacing.xl }}
                />
                {pausedRules.map(renderRule)}
              </>
            )}
          </>
        )}
      </ScreenScrollView>

      <Sheet
        visible={sheetOpen}
        onClose={() => { setSheetOpen(false); resetForm(); }}
        title={editingId ? t('recurring.editTitle') : t('recurring.addTitle')}
        footer={<Button label={t('common.save')} onPress={handleSave} loading={saving} fullWidth />}
      >
        <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm, marginBottom: Spacing.md }}>
          {bi('An active rule adds an expense on each due date.', 'સક્રિય નિયમ દરેક નિયત તારીખે ખર્ચ ઉમેરે છે.')}
        </Text>
        <AmountInput
          prominent
          label={t('recurring.amount')}
          value={amount}
          onChangeText={setAmount}
          history={sheetOpen ? { kind: 'recurring', categoryId, itemId, paymentType } : null}
          style={{ marginBottom: Spacing.base }}
        />
        <Text style={[s.lbl, { color: C.textSecondary, fontSize: Typography.sizes.xs }]}>
          {t('recurring.category')}
        </Text>
        <Button size="sm" variant="secondary" icon="chevron-down"
          label={categoryId == null ? t('ledger.choose_category_title') : translateCategoryName(categories.find(cat => cat.id === categoryId)?.name || '', t)}
          onPress={() => setSelectingCategory(current => !current)} accessibilityState={{ expanded: selectingCategory }} />
        {selectingCategory && <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          <Input value={categorySearch} onChangeText={setCategorySearch}
            placeholder={bi('Search categories', 'શ્રેણી શોધો')} />
          <View style={s.wrapRow}>
          {categories.filter(cat => translateCategoryName(cat.name, t).toLocaleLowerCase().includes(categorySearch.trim().toLocaleLowerCase())).map(cat => (
            <Chip
              key={cat.id}
              size="md"
              label={translateCategoryName(cat.name, t)}
              emoji={cat.icon_type === 'photo' ? undefined : cat.icon}
              color={categoryId === cat.id ? C.primary : C.textSecondary}
              active={categoryId === cat.id}
              onPress={() => pickCategory(cat.id)}
            />
          ))}
          </View>
        </View>}

        {categoryId && items.length > 0 && (
          <>
            <Text style={[s.lbl, { color: C.textSecondary, fontSize: Typography.sizes.xs, marginTop: Spacing.base }]}>
              {t('recurring.item')}
            </Text>
            <View style={s.wrapRow}>
              <Chip
                label={t('recurring.noItem')}
                color={C.textMuted}
                active={itemId === null}
                onPress={() => setItemId(null)}
              />
              {items.map(it => (
                <Chip
                  key={it.id}
                  label={it.name}
                  emoji={it.icon_type === 'photo' ? undefined : it.icon}
                  color={C.iconExpense}
                  active={itemId === it.id}
                  onPress={() => setItemId(it.id)}
                />
              ))}
            </View>
          </>
        )}

        <Text style={[s.lbl, { color: C.textSecondary, fontSize: Typography.sizes.xs, marginTop: Spacing.base }]}>
          {bi('Pay from', 'ચુકવણી ક્યાંથી')}
        </Text>
        <SegmentedControl value={paymentType} onChange={setPaymentType}
          options={[[ 'cash', t('ledger.wallet_short') ], [ 'locker', t('ledger.locker_short') ], [ 'online', t('ledger.online_short') ]]} />

        <Text style={[s.lbl, { color: C.textSecondary, fontSize: Typography.sizes.xs, marginTop: Spacing.base }]}>
          {t('recurring.frequency')}
        </Text>
        <SegmentedControl value={frequency} onChange={setFrequency}
          options={[[ 'monthly', t('recurring.monthly') ], [ 'weekly', t('recurring.weekly') ]]} />

        {frequency === 'monthly' ? (
          <>
            <Text style={[s.lbl, { color: C.textSecondary, fontSize: Typography.sizes.xs, marginTop: Spacing.base }]}>
              {t('recurring.dayOfMonth')}
            </Text>
            <Button size="sm" variant="secondary" icon="chevron-down" label={t('recurring.dayN', { day: dayOfMonth })}
              accessibilityState={{ expanded: selectingDays }} onPress={() => setSelectingDays(current => !current)} />
            {selectingDays && <>
            <Text style={{ fontSize: Typography.sizes.xs, color: C.textMuted, marginBottom: Spacing.sm, marginTop: Spacing.sm }}>
              {t('ledger.monthly_day_hint')}
            </Text>
            <Card padding="sm" elevation="none" style={{ backgroundColor: C.bgElevated, borderColor: C.border }}>
              <View style={s.dayGrid}>
                {DAYS_OF_MONTH.map(d => {
                  const active = dayOfMonth === d;
                  return (
                    <TouchableOpacity
                      key={d}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => { setDayOfMonth(d); setSelectingDays(false); }}
                      activeOpacity={0.8}
                      style={[
                        s.dayCell,
                        {
                          borderRadius: Radius.md,
                          borderColor: active ? C.primary : C.border,
                          backgroundColor: active ? C.primary : C.bgCard,
                        },
                      ]}
                    >
                      <Text style={{
                        fontSize: Typography.sizes.sm,
                        fontWeight: Typography.weights.bold,
                        color: active ? C.textOnPrimary : C.textPrimary,
                      }}>{d}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Card>
            </>}
          </>
        ) : (
          <>
            <Text style={[s.lbl, { color: C.textSecondary, fontSize: Typography.sizes.xs, marginTop: Spacing.base }]}>
              {t('recurring.dayOfWeek')}
            </Text>
            <View style={s.wrapRow}>
              {WEEKDAY_KEYS.map((key, idx) => (
                <Chip
                  key={key}
                  label={t(`recurring.weekdays.${key}`)}
                  color={C.primary}
                  active={dayOfWeek === idx}
                  onPress={() => setDayOfWeek(idx)}
                />
              ))}
            </View>
          </>
        )}

        {!editingId && <Card padding="sm" elevation="none" style={{ backgroundColor: C.primaryDim, marginTop: Spacing.md }}>
          <Text style={{ color: C.textPrimary, fontSize: Typography.sizes.sm }}>
            {t('recurring.nextDue')}: {dateLabel(computeFirstDueDate(frequency, dayOfMonth, dayOfWeek))}
          </Text>
        </Card>}
        <Input
          label={t('recurring.note')}
          value={note}
          onChangeText={setNote}
          placeholder={t('recurring.notePlaceholder')}
          placeholderTextColor={C.textMuted}
          style={{ marginTop: Spacing.base }}
        />
        {editingId != null && <Button variant="ghost" size="sm" icon="trash-outline" label={t('recurring.deleteTitle')}
          onPress={() => handleDelete({ id: editingId })} />}

      </Sheet>
    </View>
  );
}

const styles = (scale) => {
  const { Spacing, Radius } = scaleTheme(scale);
  return StyleSheet.create({
    root:   { flex: 1, maxWidth: Platform.OS === 'web' ? 1200 : '100%', width: '100%', alignSelf: 'center' },
    scroll: { flex: 1 },
    lbl:    { fontWeight: BaseTypography.weights.bold, marginBottom: 6, letterSpacing: 0.5, textTransform: 'uppercase' },

    ruleCard:       { marginTop: Spacing.sm },
    ruleCardPaused: { opacity: 0.6 },
    ruleRow:        { flexDirection: 'row', alignItems: 'center' },
    metaRow:        { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
    actionRow:      { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },

    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },

    dayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
    dayCell: {
      width: 44, minHeight: 44, borderWidth: 1,
      alignItems: 'center', justifyContent: 'center',
    },
  });
};
