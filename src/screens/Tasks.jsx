import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  Alert, Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Layout, Typography as BaseTypography, scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import ScreenScrollView from '../components/common/ScreenScrollView';
import DayNavigator from '../components/DayNavigator';
import DateField from '../components/DateField';
import { formatLedgerDate } from '../utils/dateUtils';
import useAppStore from '../store/useAppStore';
import { Card, Button, Sheet, Input, Chip, EmptyState, ScreenHeader, SegmentedControl } from '../components/common';
import {
  getTasksForDay,
  getCompletedTasks,
  addTask,
  updateTask,
  completeTask,
  revertTask,
  deleteTask,
} from '../db/queries';
import { useTaskSync, scheduleTaskSync } from '../services/taskSync';
import { getActiveLedger } from '../db/schema';
import { getCloudAccount } from '../services/cloudBackup';
import { getFamilyContext } from '../services/family';

// ── Date helpers ──────────────────────────────────────────────────────────────

const toDateString = (d) =>
  `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

const todayStr = () => toDateString(new Date());
const taskCopy = (language, en, gu) => language?.startsWith('gu') ? gu : en;

const getDaysOverdue = (startDate) => {
  const today = new Date(); today.setHours(0,0,0,0);
  const start = new Date(startDate + 'T00:00:00'); start.setHours(0,0,0,0);
  const diff  = Math.floor((today - start) / 86400000);
  return diff;
};

// ── Add / Edit Task Modal ─────────────────────────────────────────────────────

const TaskModal = ({ visible, editTask, initialDate, onSave, onClose, members, familyAccount }) => {
  const { t, i18n } = useTranslation();
  const { C, scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);

  const [title,     setTitle]     = useState('');
  const [assignee, setAssignee] = useState(null);
  const [startDate, setStartDate] = useState(todayStr());
  // Populate when editing
  React.useEffect(() => {
    if (visible) {
      setTitle(editTask?.title || '');
      setAssignee(editTask?.assignee_id || getCloudAccount()?.id || null);
      const date = editTask?.start_date || initialDate;
      setStartDate(date);
    }
  }, [visible, editTask, initialDate]);

  const handleSave = () => {
    if (!title.trim()) { Alert.alert(t('common.error'), t('tasks.whatToDo')); return; }
    onSave(title.trim(), startDate, editTask?.id, assignee);
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={editTask ? t('tasks.editTask') : t('tasks.newTaskTitle')}
      footer={<Button label={t('common.save')} onPress={handleSave} fullWidth />}>
      <Input
        label={t('tasks.taskTitle')}
        value={title}
        onChangeText={setTitle}
        placeholder={t('tasks.whatToDo')}
        multiline
        maxLength={200}
        style={{ marginBottom: Spacing.base }}
      />
      {members.length > 0 && <View style={{ gap: 8, marginBottom: Spacing.base }}>
        <Text style={{ color: C.textSecondary, fontWeight: Typography.weights.semibold }}>{t('familySharing.assign')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {members.map((member, index) => <TouchableOpacity key={member.id} accessibilityRole="radio"
          accessibilityState={{ checked: assignee === member.id }} onPress={() => setAssignee(member.id)}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: Radius.md,
            borderWidth: 1, borderColor: assignee === member.id ? C.primary : C.border,
            backgroundColor: assignee === member.id ? C.primaryDim : C.bgInput }}>
          {assignee === member.id && <Ionicons name="checkmark-circle" size={17} color={C.primary} />}
          <Text style={{ color: assignee === member.id ? C.primary : C.textPrimary }}>
            {member.id === getCloudAccount()?.id ? t('familySharing.me') : member.name || (member.isOwner ? t('familySharing.owner') : t('familySharing.member', { number: index + 1 }))}
          </Text>
        </TouchableOpacity>)}
        </View>
      </View>}
      {familyAccount && members.length === 0 && <Text style={{ color: C.textSecondary, marginBottom: Spacing.base }}>
        {taskCopy(i18n.language, 'Family members are unavailable. New tasks default to you.', 'પરિવારના સભ્યો ઉપલબ્ધ નથી. નવા કાર્યો તમને સોંપાશે.')}
      </Text>}

      {visible && <DateField label={t('tasks.startDate')} value={startDate} onChange={setStartDate}
        style={{ marginBottom: Spacing.md }} />}
    </Sheet>
  );
};

// ── Task Card ─────────────────────────────────────────────────────────────────

const TaskCard = ({ task, onComplete, onEdit, onDelete, assigneeName }) => {
  const { t, i18n } = useTranslation();
  const { C, scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);

  const overdue   = getDaysOverdue(task.start_date);
  const isOverdue = overdue > 0;
  const isNew     = overdue === 0;
  const accent    = isOverdue ? C.expense : isNew ? C.primary : C.transparent;

  return (
    <Card
      padding="none"
      elevation="sm"
      style={[tc.card, { marginBottom: Spacing.sm, borderLeftWidth: 3, borderLeftColor: accent }]}
    >
      <View style={[tc.top, { padding: Spacing.base, gap: Spacing.sm }]}>
        {/* Checkbox */}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('tasks.markComplete')}
          style={[tc.check, { borderColor: C.primary }]}
          onPress={()=>onComplete(task.id)}
          activeOpacity={0.7}
        >
          <Ionicons name="ellipse-outline" size={16} color={C.primary} />
        </TouchableOpacity>

        {/* Content */}
        <View style={tc.body}>
          <Text style={[tc.taskTitle, { color: C.textPrimary, fontSize: Typography.sizes.base, marginBottom: Spacing.xs }]}>{task.title}</Text>
          {!!assigneeName && <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.xs }}>{assigneeName}</Text>}
          <View style={[tc.meta, { gap: Spacing.xs }]}>
            <Chip icon="calendar-outline" color={C.textSecondary} label={`${t('common.from')} ${formatLedgerDate(task.start_date, i18n.language)}`} />
            {isOverdue && (
              <Chip
                icon="alert-circle"
                color={C.expense}
                label={overdue === 1 ? `1 ${t('tasks.dayOverdue')}` : `${overdue} ${t('tasks.daysOverdue')}`}
              />
            )}
            {isNew && (
              <Chip icon="sparkles" color={C.primary} label={t('tasks.newToday')} />
            )}
          </View>
        </View>

        {/* Actions */}
        <View style={[tc.actions, { gap: Spacing.xs }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('tasks.editTask')} style={[tc.actionBtn, { backgroundColor: C.primaryDim, borderRadius: Radius.sm }]} onPress={()=>onEdit(task)}>
            <Ionicons name="pencil" size={15} color={C.primary} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('tasks.delete')} style={[tc.actionBtn, { backgroundColor: C.expenseLight, borderRadius: Radius.sm }]} onPress={()=>onDelete(task.id)}>
            <Ionicons name="trash-outline" size={15} color={C.expense} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Complete bar */}
      <TouchableOpacity
        style={[tc.completeBar, { backgroundColor: C.primaryDim, gap: Spacing.xs, paddingVertical: Spacing.sm }]}
        onPress={()=>onComplete(task.id)}
        activeOpacity={0.8}
      >
        <Ionicons name="checkmark-circle" size={15} color={C.primary} />
        <Text style={[tc.completeTxt, { color: C.primary, fontSize: Typography.sizes.xs }]}>{t('tasks.markComplete')}</Text>
      </TouchableOpacity>
    </Card>
  );
};

const tc = StyleSheet.create({
  card:        { overflow: 'hidden' },
  top:         { flexDirection: 'row', alignItems: 'flex-start' },
  check:       { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  body:        { flex: 1 },
  taskTitle:   { fontWeight: BaseTypography.weights.semibold, lineHeight: 22 },
  meta:        { flexDirection: 'row', flexWrap: 'wrap' },
  actions:     { flexDirection: 'row' },
  actionBtn:   { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  completeBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  completeTxt: { fontWeight: BaseTypography.weights.semibold, letterSpacing: 0.3 },
});

// ── Completed Task Row ────────────────────────────────────────────────────────

const CompletedRow = ({ task, onDelete, onRevert, assigneeName }) => {
  const { t, i18n } = useTranslation();
  const { C, scale } = useTheme();
  const { Typography, Spacing } = scaleTheme(scale);

  return (
    <View style={[cr.row, { borderBottomColor: C.divider, gap: Spacing.sm, paddingVertical: Spacing.sm }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('tasks.pending')} onPress={()=>onRevert(task.id)} style={cr.checkBtn}>
        <Ionicons name="checkmark-circle" size={20} color={C.income} />
      </TouchableOpacity>
      <View style={cr.info}>
        <Text style={[cr.title, { color: C.textSecondary, fontSize: Typography.sizes.sm }]}>{task.title}</Text>
        <Text style={[cr.date, { color: C.textMuted, fontSize: Typography.sizes.xs }]}>
          {t('tasks.completed')} {task.completed_date ? formatLedgerDate(task.completed_date, i18n.language) : ''}
          {assigneeName ? ' · ' + assigneeName : ''}
        </Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('tasks.delete')} onPress={()=>onDelete(task.id)} style={cr.checkBtn}>
        <Ionicons name="trash-outline" size={16} color={C.textMuted} />
      </TouchableOpacity>
    </View>
  );
};
const cr = StyleSheet.create({
  row:   { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1 },
  checkBtn: { padding: 4 },
  info:  { flex: 1 },
  title: { fontWeight: BaseTypography.weights.medium },
  date:  { marginTop: 2 },
});

// ── Main Tasks Screen ─────────────────────────────────────────────────────────

export default function TasksScreen({ route, navigation }) {
  const { t, i18n } = useTranslation();
  const { C, scale } = useTheme();
  const { Typography, Spacing } = scaleTheme(scale);
  const { selectedDate } = useAppStore();
  const { status, taskRevision } = useTaskSync();
  const accountId = getCloudAccount()?.id;
  const [members, setMembers] = useState([]);
  useFocusEffect(useCallback(() => {
    if (getActiveLedger() !== 'family' || !getCloudAccount()) { setMembers([]); return; }
    let active = true;
    getFamilyContext().then(family => { if (active) setMembers(family?.members || []); }).catch(() => {});
    return () => { active = false; };
  }, [taskRevision, accountId]));

  const [pending,    setPending]    = useState([]);
  const [completed,  setCompleted]  = useState([]);
  const [showModal,  setShowModal]  = useState(false);
  const [editTask,   setEditTask]   = useState(null);
  const [showDone,   setShowDone]   = useState(false);
  const [tab,        setTab]        = useState('pending'); // 'pending' | 'completed'
  const [scope, setScope] = useState('everyone');
  const familyAccount = getActiveLedger() === 'family' && !!getCloudAccount();
  const visiblePending = scope === 'mine' && familyAccount ? pending.filter(task => task.assignee_id === accountId) : pending;
  const visibleCompleted = scope === 'mine' && familyAccount ? completed.filter(task => task.assignee_id === accountId) : completed;
  const assigneeLabel = task => {
    if (!familyAccount) return null;
    const index = members.findIndex(member => member.id === task.assignee_id);
    if (index < 0) return taskCopy(i18n.language, 'Member unavailable', 'સભ્ય ઉપલબ્ધ નથી');
    const member = members[index];
    if (member.id === accountId) return t('familySharing.me');
    return member.name || (member.isOwner ? t('familySharing.owner') : t('familySharing.member', { number: index + 1 }));
  };

  const load = useCallback(() => {
    setPending(getTasksForDay(selectedDate));
    setCompleted(getCompletedTasks());
  }, [selectedDate, taskRevision]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  React.useEffect(() => {
    load();
  }, [selectedDate, load]);

  // Auto-open add modal if navigated here with autoAdd param
  React.useEffect(() => {
    if (route?.params?.autoAdd) {
      setEditTask(null);
      setShowModal(true);
      navigation.setParams({ autoAdd: false });
    }
  }, [navigation, route?.params?.autoAdd]);

  const handleSave = (title, startDate, id, assignee) => {
    if (id) updateTask(id, title, startDate, assignee);
    else    addTask(title, startDate, assignee);
    scheduleTaskSync();
    load();
  };

  const handleComplete = (id) => {
    Alert.alert(t('tasks.markComplete'), t('tasks.completeConfirm'), [
      {text:t('common.cancel'), style:'cancel'},
      {text:t('tasks.complete'), onPress:()=>{ Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); completeTask(id); scheduleTaskSync(); load(); }},
    ]);
  };

  const handleDelete = (id) => {
    Alert.alert(t('tasks.delete'), t('tasks.deleteConfirm'), [
      {text:t('common.cancel'), style:'cancel'},
      {text:t('common.delete'), style:'destructive', onPress:()=>{ deleteTask(id); scheduleTaskSync(); load(); }},
    ]);
  };

  const handleEdit = (task) => {
    setEditTask(task);
    setShowModal(true);
  };

  const handleRevert = (id) => {
    revertTask(id);
    scheduleTaskSync();
    load();
  };

  const overdueCount = visiblePending.filter(t => getDaysOverdue(t.start_date) > 0).length;

  return (
    <View style={[s.root, { backgroundColor: C.bg }]}>

      <ScreenHeader showSync title={t('tasks.title')} subtitle={overdueCount ? `${overdueCount} ${t('tasks.overdue')}` : undefined}
        actions={<Button size="sm" icon="add" label={t('tasks.newTask')} style={{ flexShrink: 1 }}
          onPress={() => { setEditTask(null); setShowModal(true); }} />} />
      <View style={{ paddingHorizontal: Spacing.base, paddingTop: Spacing.sm }}><DayNavigator /></View>

      {['conflict', 'accountMismatch', 'offline', 'signedOut'].includes(status) && <TouchableOpacity
          accessibilityRole={status === 'signedOut' ? 'button' : undefined}
        onPress={() => {
          if (status === 'signedOut') navigation.navigate('Settings', { openCloudBackup: true });
        }}
        style={{ paddingHorizontal: Spacing.base, paddingVertical: Spacing.xs, backgroundColor: C.bgCard }}
      ><Text style={{ color: status === 'conflict' || status === 'accountMismatch' ? C.expense : C.textSecondary, fontSize: Typography.sizes.xs }}>
        {t(`tasks.sync.${status}`)}
      </Text></TouchableOpacity>}

      {/* Tab switcher */}
      {familyAccount && <View style={{ paddingHorizontal: Spacing.base, paddingTop: Spacing.sm,
        flexDirection: 'row', gap: Spacing.sm }}>
        {['everyone', 'mine'].map(value => <TouchableOpacity key={value} accessibilityRole="radio"
          accessibilityState={{ checked: scope === value }} onPress={() => setScope(value)}
          style={{ flex: 1, minHeight: Layout.touchTarget, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6,
            borderRadius: 12, borderWidth: 1, borderColor: scope === value ? C.primary : C.border,
            backgroundColor: scope === value ? C.primaryDim : C.bgInput }}>
          <Ionicons name={value === 'mine' ? 'person-outline' : 'people-outline'} size={17} color={scope === value ? C.primary : C.textSecondary} />
          <Text style={{ color: scope === value ? C.primary : C.textSecondary, fontWeight: Typography.weights.semibold }}>
            {value === 'mine' ? taskCopy(i18n.language, 'Mine', 'મારા') : taskCopy(i18n.language, 'Everyone', 'બધાના')}
          </Text>
        </TouchableOpacity>)}
      </View>}
      <SegmentedControl value={tab} onChange={setTab} style={{ marginHorizontal: Spacing.base, marginTop: Spacing.sm }}
        options={[
          ['pending', `${t('tasks.pending')} (${visiblePending.length})`],
          ['completed', `${t('tasks.completed')} (${visibleCompleted.length})`],
        ]} />
      <ScreenScrollView
        style={s.scroll}
        contentContainerStyle={[s.content, { padding: Spacing.base, paddingBottom: Spacing.xl }]}
        showsVerticalScrollIndicator={false}
      >

        {tab==='pending' && (
          <>
            {visiblePending.length === 0 ? (
              <View style={{ alignItems: 'center' }}>
                <EmptyState icon="flag-outline"
                  title={scope === 'mine' && familyAccount ? taskCopy(i18n.language, 'No tasks assigned to you', 'તમને કોઈ કાર્ય સોંપ્યું નથી') : t('tasks.noTasks')}
                  subtitle={scope === 'mine' && familyAccount ? taskCopy(i18n.language, 'Add a task or view everyone’s tasks.', 'કાર્ય ઉમેરો અથવા બધાના કાર્યો જુઓ.') : t('tasks.noTasksSub')} />
              </View>
            ) : (
              visiblePending.map(task => (
                <TaskCard
                  key={task.id} task={task}
                  assigneeName={assigneeLabel(task)}
                  onComplete={handleComplete}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              ))
            )}
          </>
        )}

        {tab==='completed' && (
          <Card padding="base">
            {visibleCompleted.length === 0 ? (
              <EmptyState icon="checkmark-done-circle-outline" subtitle={t('tasks.noCompleted')} />
            ) : (
              visibleCompleted.map(tk=>(
                <CompletedRow key={tk.id} task={tk} assigneeName={assigneeLabel(tk)} onDelete={handleDelete} onRevert={handleRevert} />
              ))
            )}
          </Card>
        )}
      </ScreenScrollView>

      <TaskModal
        visible={showModal}
        editTask={editTask}
        initialDate={selectedDate}
        members={getActiveLedger() === 'family' ? members : []}
        familyAccount={familyAccount}
        onSave={handleSave}
        onClose={()=>{setShowModal(false);setEditTask(null);}}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1, maxWidth: Platform.OS === 'web' ? 1200 : '100%', width: '100%', alignSelf: 'center' },
  scroll:  { flex: 1 },
  content: {},
});
