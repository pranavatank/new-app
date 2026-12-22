import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  Alert, Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Layout, scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import ScreenScrollView from '../components/common/ScreenScrollView';
import DayNavigator from '../components/DayNavigator';
import useAppStore from '../store/useAppStore';
import { Card, Sheet, Input, Chip, EmptyState, IconBadge, Button, ScreenHeader } from '../components/common';
import {
  getNotesForDay,
  addNote,
  updateNote,
  deleteNote,
} from '../db/queries';

// ── Format helpers ─────────────────────────────────────────────────────────────

const formatTime = (isoStr) => {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    return d.toLocaleTimeString('en-IN', {hour:'2-digit',minute:'2-digit',hour12:true});
  } catch { return ''; }
};

// ── Mood tags (optional note category) ───────────────────────────────────────
// NOTE: keys/colors are stored data values — do not rename. `icon` is purely
// visual (Ionicons name used in place of the old emoji prefix).

const MOODS = [
  { key: 'memory', icon: 'sparkles', colorToken: 'warning' },
  { key: 'visitor', icon: 'people', colorToken: 'iconNotes' },
  { key: 'errand', icon: 'clipboard', colorToken: 'iconTask' },
  { key: 'health', icon: 'medkit', colorToken: 'expense' },
  { key: 'other', icon: 'document-text', colorToken: 'textMuted' },
];

// ── Add / Edit Note Modal ─────────────────────────────────────────────────────

const NoteModal = ({ visible, editNote, onSave, onClose, C, t }) => {
  const { scale } = useTheme();
  const { i18n } = useTranslation();
  const bi = (en, gu) => i18n.language === 'gu' ? gu : en;
  const { Typography, Spacing } = scaleTheme(scale);
  const [text, setText] = useState('');
  const [mood, setMood] = useState('other');
  const [showTypes, setShowTypes] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (visible) {
      setText(editNote?.text  || '');
      setMood(editNote?.mood  || 'other');
      setShowTypes(false);
      setError('');
    }
  }, [visible, editNote]);

  const close = () => {
    const initialText = editNote?.text || '';
    const initialMood = editNote?.mood || 'other';
    if (text === initialText && mood === initialMood) { onClose(); return; }
    Alert.alert(bi('Discard note changes?', 'નોંધના ફેરફારો છોડવા?'),
      bi('Your unsaved changes will be lost.', 'સાચવ્યા વગરના ફેરફારો ગુમાશે.'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: bi('Discard', 'છોડો'), style: 'destructive', onPress: onClose },
      ]);
  };
  const handleSave = () => {
    if (!text.trim()) { setError(t('ledger.note_required')); return; }
    try {
      onSave(text.trim(), mood, editNote?.id);
      onClose();
    } catch (e) { setError(t('ledger.save_failed')); }
  };

  const MOODS_TRANSLATED = MOODS.map(m => ({ ...m, color: C[m.colorToken], label: t(`notes.moods.${m.key}`) }));
  const selectedMood = MOODS_TRANSLATED.find(m=>m.key===mood) || MOODS_TRANSLATED[4];

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={editNote?.id ? t('notes.editNote') : t('notes.newNote')}
      footer={<Button label={editNote?.id ? t('notes.update') : t('notes.saveNote')} onPress={handleSave} fullWidth />}
    >
      <Input
        label={t('ledger.note')}
        value={text}
        onChangeText={setText}
        placeholder={t('notes.writeHere')}
        multiline
        maxLength={1000}
      />
      <Text style={[nm.charCount,{color:C.textMuted, fontSize:Typography.sizes.xs, marginTop:Spacing.xs, marginBottom:Spacing.base}]}>
        {text.length}/1000
      </Text>

      <TouchableOpacity onPress={() => setShowTypes(v => !v)} style={{ minHeight: 48, justifyContent: 'center', marginBottom: Spacing.sm }}>
        <Text style={{ color: C.primary, fontSize: Typography.sizes.base }}>{bi('Optional tag', 'વૈકલ્પિક ટૅગ')} · {selectedMood.label} · {showTypes ? '−' : '+'}</Text>
      </TouchableOpacity>
      {showTypes && <View style={{flexDirection:"row", flexWrap:"wrap", gap:Spacing.xs, marginBottom:Spacing.base}}>
        {MOODS_TRANSLATED.map(m=>(
          <Chip
            key={m.key}
            label={m.label}
            icon={m.icon}
            color={m.color}
            active={mood===m.key}
            onPress={()=>setMood(m.key)}
          />
        ))}
      </View>}

      {!!error && <Text accessibilityRole="alert" style={{ color: C.expense, fontSize: Typography.sizes.base, marginTop: Spacing.sm }}>{error}</Text>}
    </Sheet>
  );
};

const nm = StyleSheet.create({
  label:      {letterSpacing:0.8,textTransform:'uppercase'},
  charCount:  {textAlign:'right'},
});

// ── Note Card ─────────────────────────────────────────────────────────────────

const NoteCard = ({ note, onEdit, onDelete, C, t }) => {
  const { scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const MOODS_TRANSLATED = MOODS.map(m => ({ ...m, color: C[m.colorToken], label: t(`notes.moods.${m.key}`) }));
  const mood = MOODS_TRANSLATED.find(m=>m.key===note.mood) || MOODS_TRANSLATED[4];
  const [expanded, setExpanded] = useState(false);
  const isLong = note.text.length > 120;

  return (
    <Card
      style={[nc.card, {borderLeftColor:mood.color, borderLeftWidth:3, marginBottom:Spacing.sm}]}
    >
      <View style={[nc.header, {gap:Spacing.xs, marginBottom:Spacing.sm}]}>
        <IconBadge icon={mood.icon} color={mood.color} size={30} />
        <Text style={[nc.moodTxt,{color:mood.color, fontSize:Typography.sizes.xs, fontWeight:Typography.weights.bold}]}>
          {mood.label}
        </Text>
        <Text style={[nc.time,{color:C.textMuted, fontSize:Typography.sizes.xs, marginLeft:Spacing.xs}]}>
          {formatTime(note.created_at)}
        </Text>
        <View style={[nc.actions, {gap:Spacing.xs}]}>
          <TouchableOpacity style={[nc.actionBtn,{backgroundColor:C.bgElevated, borderRadius:Radius.sm}]} onPress={()=>onEdit(note)} accessibilityLabel={t('common.edit')} accessibilityRole="button">
            <Ionicons name="create-outline" size={16} color={C.primary} />
          </TouchableOpacity>
          <TouchableOpacity style={[nc.actionBtn,{backgroundColor:C.expenseLight, borderRadius:Radius.sm}]} onPress={()=>onDelete(note.id)} accessibilityLabel={t('common.delete')} accessibilityRole="button">
            <Ionicons name="trash-outline" size={16} color={C.expense} />
          </TouchableOpacity>
        </View>
      </View>

      <Text
        style={[nc.text,{color:C.textPrimary, fontSize:Typography.sizes.base}]}
        numberOfLines={expanded ? undefined : 4}
      >
        {note.text}
      </Text>

      {isLong && (
        <TouchableOpacity onPress={()=>setExpanded(v=>!v)} style={{marginTop:Spacing.xs}}>
          <Text style={[nc.expandTxt,{color:C.primary, fontSize:Typography.sizes.xs, fontWeight:Typography.weights.semibold}]}>
            {expanded?t('notes.showLess'):t('notes.readMore')}
          </Text>
        </TouchableOpacity>
      )}
    </Card>
  );
};

const nc = StyleSheet.create({
  card:      {},
  header:    {flexDirection:'row',alignItems:'center',flexWrap:'wrap'},
  moodTxt:   {},
  time:      {flex:1},
  actions:   {flexDirection:'row'},
  actionBtn: {width:Layout.touchTarget,height:Layout.touchTarget,alignItems:'center',justifyContent:'center'},
  text:      {lineHeight:24},
  expandTxt: {},
});

// ── Main Notes Screen ─────────────────────────────────────────────────────────

export default function NotesScreen({ route, navigation }) {
  const { t } = useTranslation();
  const { C, scale } = useTheme();
  const { Typography, Spacing } = scaleTheme(scale);
  const { selectedDate, dayData, refreshDayData, ledgerRevision } = useAppStore();

  const [notes,    setNotes]    = useState([]);
  const [modal,    setModal]    = useState(false);
  const [editNote, setEditNote] = useState(null);
  useFocusEffect(useCallback(() => { refreshDayData(selectedDate); }, [selectedDate, refreshDayData]));

  const load = useCallback(() => {
    if (dayData) setNotes(getNotesForDay(dayData.id));
  }, [dayData, selectedDate]);

  useEffect(() => {
    if (dayData) setNotes(getNotesForDay(dayData.id));
  }, [selectedDate, dayData, ledgerRevision]);

  React.useEffect(() => {
    if (route?.params?.autoAdd) {
      setEditNote(null);
      setModal(true);
      navigation.setParams({ autoAdd: false });
    }
  }, [navigation, route?.params?.autoAdd]);

  const handleSave = (text, mood, id) => {
    if (!dayData) throw new Error('Day is not ready');
    if (id) updateNote(id, text, mood);
    else    addNote(dayData.id, text, mood);
    load();
  };

  const handleDelete = (id) => {
    Alert.alert(t('notes.delete'), t('notes.deleteNote'), [
      {text:t('common.cancel'),style:'cancel'},
      {text:t('common.delete'),style:'destructive',onPress:()=>{ deleteNote(id); load(); }},
    ]);
  };

  const handleEdit = (note) => {
    setEditNote(note);
    setModal(true);
  };

  return (
    <View style={[s.root,{backgroundColor:C.bg}]}>
      <ScreenHeader title={t('notes.title')} onBack={() => navigation.goBack()}
        subtitle={notes.length > 0 ? `${notes.length} ${t(notes.length === 1 ? 'notes.memoryCount' : 'notes.memoriesCount')}` : undefined}
        actions={<Button label={t('ledger.add_note')} icon="add" size="sm" onPress={() => { setEditNote(null); setModal(true); }} />} />
      <View style={{ paddingHorizontal: Spacing.base, paddingTop: Spacing.sm }}><DayNavigator /></View>

      <ScreenScrollView style={s.scroll} contentContainerStyle={[s.content, { padding: Spacing.base }]} showsVerticalScrollIndicator={false}>
        {notes.length === 0 ? (
          <Card style={{alignItems:'center'}}>
            <EmptyState icon="document-text-outline" title={t('notes.noNotes')} subtitle={t('notes.noNotesSub')} />
            <View style={[s.moodSuggest, {gap:Spacing.xs, marginTop:Spacing.xs}]}>
              {MOODS.slice(0,4).map(m=>(
                <Chip
                  key={m.key}
                  label={t(`notes.moods.${m.key}`)}
                  icon={m.icon}
                  color={C[m.colorToken]}
                  onPress={()=>{setEditNote({mood:m.key,text:''});setModal(true);}}
                />
              ))}
            </View>
          </Card>
        ) : (
          notes.map(note => (
            <NoteCard
              key={note.id}
              note={note}
              onEdit={handleEdit}
              onDelete={handleDelete}
              C={C} t={t}
            />
          ))
        )}
      </ScreenScrollView>

      <NoteModal
        visible={modal}
        editNote={editNote}
        onSave={handleSave}
        onClose={()=>{setModal(false);setEditNote(null);}}
        C={C} t={t}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1, maxWidth: Platform.OS === 'web' ? 1200 : '100%', width: '100%', alignSelf: 'center' },
  scroll:  { flex: 1 },
  content: {},
  moodSuggest:  { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});
