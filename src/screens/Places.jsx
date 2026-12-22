import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  Alert, Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Layout, scaleTheme, makeShadow } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import ScreenScrollView from '../components/common/ScreenScrollView';
import DayNavigator from '../components/DayNavigator';
import useAppStore from '../store/useAppStore';
import {
  Button, Card, IconBadge, Sheet, Input, EmptyState, ScreenHeader, SegmentedControl, Row,
} from '../components/common';
import {
  getAllPlaces,
  getPlacesForDate,
  addPlace,
  updatePlace,
  deletePlace,
  togglePlaceForDay,
  toggleFavoritePlace,
  getOrCreateDay,
} from '../db/queries';

// ── Suggested place icons (for quick selection) ───────────────────────────────

const PLACE_ICONS = ['🏪','🏬','🏥','⛽','🍽️','☕','🏦','🕌','🏫','🛒','🏠','🏋️','💊','🎓','🌳','🚂','✈️','🎭','💈','🔧'];

// ── Add / Edit Place Modal ────────────────────────────────────────────────────

const PlaceModal = ({ visible, editPlace, onSave, onDelete, onClose, C, scale, Shadow, t }) => {
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const pm = pmStyles(Typography, Spacing, Radius);
  const [name,  setName]  = useState('');
  const [icon,  setIcon]  = useState('📍');
  const [iconType, setIconType] = useState('emoji');
  const [showIconOptions, setShowIconOptions] = useState(false);
  const [isFav, setIsFav] = useState(false);

  React.useEffect(() => {
    if (visible) {
      setName(editPlace?.name   || '');
      setIcon(editPlace?.icon   || '📍');
      setIconType(editPlace?.icon_type || 'emoji');
      setShowIconOptions(false);
      setIsFav(editPlace?.is_favorite === 1);
    }
  }, [visible, editPlace]);

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });

    if (!result.canceled) {
      setIcon(result.assets[0].uri);
      setIconType('image');
    }
  };

  const handleSave = () => {
    if (!name.trim()) { Alert.alert('Required', t('places.placeName')); return; }
    onSave(name.trim(), icon, iconType, isFav ? 1 : 0, editPlace?.id);
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={editPlace ? t('places.editPlace') : t('places.addPlaceTitle')}
      footer={<View style={{ gap: Spacing.sm }}>
        <Button label={editPlace ? t('places.update') : t('places.addPlaceTitle')} onPress={handleSave} fullWidth />
        {editPlace && <Button variant="danger" icon="trash-outline" label={t('common.delete')} onPress={() => onDelete(editPlace)} fullWidth />}
      </View>}>
      <Input label={t('places.placeName')} value={name} onChangeText={setName}
        placeholder={t('places.namePlaceholder')} style={pm.inputSpacing} />
      <Button label={t('ui.iconAndPhoto')} icon="image-outline" size="sm" variant="ghost"
        accessibilityState={{ expanded: showIconOptions }} onPress={() => setShowIconOptions(value => !value)} />
      {showIconOptions && <>
      {/* Icon selector */}
      <View style={pm.labelRow}>
        <IconBadge
          photoUri={iconType === 'image' ? icon : undefined}
          emoji={iconType !== 'image' ? icon : undefined}
          size={32}
          color={C.iconPlaces}
          style={{ marginRight: Spacing.xs }}
        />
        <Text style={[pm.label, { color: C.textSecondary }]}>{t('places.icon')}</Text>
      </View>

      {/* Custom photo picker */}
      <View style={pm.photoRow}>
        <TouchableOpacity
          style={[pm.photoBtn, { backgroundColor: C.primaryDim, borderColor: C.primary }]}
          onPress={pickImage}
        >
          <Ionicons name="camera" size={20} color={C.primary} />
          <Text style={[pm.photoBtnTxt, { color: C.primary }]}>{t('places.choosePhoto')}</Text>
        </TouchableOpacity>
        {iconType === 'image' && (
          <TouchableOpacity
            style={[pm.photoRemoveBtn, { backgroundColor: C.expenseLight, borderColor: C.expense }]}
            onPress={() => { setIcon('📍'); setIconType('emoji'); }}
          >
            <Ionicons name="close" size={20} color={C.expense} />
          </TouchableOpacity>
        )}
      </View>

      {/* Emoji quick-picks */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={pm.iconScroll} contentContainerStyle={pm.iconRow}>
        {PLACE_ICONS.map(ic => (
          <TouchableOpacity
            key={ic}
            style={[
              pm.iconBtn, { borderColor: C.transparent },
              ic === icon && iconType !== 'image' && { borderColor: C.primary, borderWidth: 2, backgroundColor: C.primaryDim },
            ]}
            onPress={() => { setIcon(ic); setIconType('emoji'); }}
          >
            <IconBadge emoji={ic} size={40} color={C.primary} />
          </TouchableOpacity>
        ))}
      </ScrollView>
      </>}

      {/* Favorite toggle */}
      <Row
        icon="star"
        iconColor={C.warning}
        label={t('places.markFavourite')}
        subtitle={t('places.favSub')}
        switchValue={isFav}
        onSwitchChange={setIsFav}
        style={[pm.favRow, { backgroundColor: C.bgElevated, borderColor: C.border }]}
      />

    </Sheet>
  );
};

const pmStyles = (Typography, Spacing, Radius) => StyleSheet.create({
  labelRow:  { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  label:     { fontSize: Typography.sizes.xs, fontWeight: Typography.weights.semibold, letterSpacing: 0.8, textTransform: 'uppercase' },
  photoRow:  { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.base },
  photoBtn:  { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, borderRadius: Radius.lg, borderWidth: 1.5, paddingVertical: Spacing.sm },
  photoBtnTxt: { fontSize: Typography.sizes.sm, fontWeight: Typography.weights.bold },
  photoRemoveBtn: { width: 44, borderRadius: Radius.lg, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  iconScroll:{ marginBottom: Spacing.base },
  iconRow:   { gap: Spacing.xs, paddingBottom: 4 },
  iconBtn:   { borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 2, padding: 2 },
  inputSpacing: { marginBottom: Spacing.base },
  favRow:    { borderRadius: Radius.lg, borderWidth: 1, paddingHorizontal: Spacing.base, marginBottom: Spacing.base },
});

// ── Main Places Screen ────────────────────────────────────────────────────────

export default function PlacesScreen({ route, navigation }) {
  const { t, i18n } = useTranslation();
  const { C, scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const Shadow = makeShadow(C);
  const s = sStyles(Typography, Spacing, Radius);
  const selectedDate = useAppStore(state => state.selectedDate);
  const bi = (en, gu) => i18n.language === 'gu' ? gu : en;

  const ledgerRevision = useAppStore(state => state.ledgerRevision);
  const [allPlaces,   setAllPlaces]   = useState([]);
  const [visited,     setVisited]     = useState([]);
  const [showModal,   setShowModal]   = useState(false);
  const [editPlace,   setEditPlace]   = useState(null);
  const [filter,      setFilter]      = useState('all'); // 'all' | 'favorites'

  const load = useCallback(() => {
    setAllPlaces(getAllPlaces());
    setVisited(getPlacesForDate(selectedDate));
  }, [selectedDate, ledgerRevision]);

  useFocusEffect(load);
  useFocusEffect(useCallback(() => {
    if (!route?.params?.autoAdd) return;
    setEditPlace(null);
    setShowModal(true);
    navigation.setParams({ autoAdd: false });
  }, [navigation, route?.params?.autoAdd]));

  const handleToggle = (place) => {
    const dayId = getOrCreateDay(selectedDate).id;
    togglePlaceForDay(dayId, place.id);
    load();
  };

  const handleSave = (name, icon, iconType, isFav, id) => {
    if (id) {
      updatePlace(id, name, icon, iconType);
      if (isFav !== undefined) {
        const existing = allPlaces.find(p=>p.id===id);
        if (existing && existing.is_favorite !== isFav) toggleFavoritePlace(id);
      }
    } else {
      addPlace(name, isFav, icon, iconType);
    }
    load();
  };

  const handleDelete = (place) => {
    Alert.alert(t('places.deletePlace'), `${t('places.remove')} "${place.name}"? ${t('places.deleteConfirm')}`, [
      {text:t('common.cancel'),style:'cancel'},
      {text:t('common.delete'),style:'destructive',onPress:()=>{ deletePlace(place.id); setShowModal(false); setEditPlace(null); load(); }},
    ]);
  };

  const handleFavToggle = (id) => {
    toggleFavoritePlace(id);
    load();
  };

  const visitByPlace = new Map(visited.map(place => [place.id, place]));

  const displayPlaces = filter==='favorites'
    ? allPlaces.filter(p=>p.is_favorite===1)
    : allPlaces;

  const favCount = allPlaces.filter(p=>p.is_favorite===1).length;

  return (
    <View style={[s.root,{backgroundColor:C.bg}]}>

      <ScreenHeader title={t('places.title')} subtitle={t('places.visit_count', { count: visited.length })}
        onBack={() => navigation.goBack()} rightIcon="add" rightLabel={t('places.addPlaceTitle')}
        onRightPress={() => { setEditPlace(null); setShowModal(true); }} />
      <View style={{ paddingHorizontal: Spacing.base, paddingTop: Spacing.sm }}><DayNavigator /></View>

      <ScreenScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>

        <SegmentedControl value={filter} onChange={setFilter} style={{ marginBottom: Spacing.md }}
          options={[
            ['all', `${t('places.allPlaces')} (${allPlaces.length})`],
            ['favorites', `${t('places.favourites')} (${favCount})`],
          ]} />
        {/* ── Places grid ── */}
        {displayPlaces.length === 0 ? (
          <View style={[s.emptyCard,{backgroundColor:C.bgCard,borderColor:C.border}]}>
            <EmptyState
              icon="map-outline"
              title={t('places.noPlaces')}
              subtitle={filter==='favorites'?t('places.noFavSub'):t('places.noPlacesSub')}
            />
            {filter==='all' && (
              <Button
                variant="primary"
                label={t('places.addFirst')}
                onPress={()=>{setEditPlace(null);setShowModal(true);}}
                style={s.emptyBtn}
              />
            )}
          </View>
        ) : (
          <>
            <Text style={[s.hint,{color:C.textMuted}]}>{bi('Check a place to record a visit. Use Edit to change its details.', 'મુલાકાત નોંધવા જગ્યા પસંદ કરો. વિગતો બદલવા સંપાદિત કરો.')}</Text>
            <View style={s.grid}>
              {displayPlaces.map(place => {
                const visit = visitByPlace.get(place.id);
                const automatic = !!visit?.expense_visit && !visit.manual_visit;
                return (
                <Card key={place.id} padding="sm" elevation="none" style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                  <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: !!visit, disabled: automatic }}
                    disabled={automatic}
                    onPress={() => handleToggle(place)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48 }}>
                    <IconBadge photoUri={place.icon_type === 'image' ? place.icon : undefined} emoji={place.icon_type !== 'image' ? (place.icon || '📍') : undefined} size={38} color={C.iconPlaces} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.textPrimary, fontSize: Typography.sizes.base, fontWeight: Typography.weights.semibold }}>{place.name}</Text>
                      {!!visit?.expense_visit && <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm }}>{t('places.expenseVisit')}</Text>}
                    </View>
                    <Ionicons name={visit ? 'checkbox' : 'square-outline'} size={23} color={visit ? C.primary : C.textMuted} />
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('places.markFavourite')} onPress={() => handleFavToggle(place.id)} style={{ width: Layout.touchTarget, height: Layout.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={place.is_favorite ? 'star' : 'star-outline'} size={20} color={C.warning} />
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.edit')} onPress={() => { setEditPlace(place); setShowModal(true); }}
                    style={{ width: Layout.touchTarget, height: Layout.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="create-outline" size={20} color={C.primary} />
                  </TouchableOpacity>
                </Card>
                );
              })}
            </View>
          </>
        )}

      </ScreenScrollView>

      <PlaceModal
        visible={showModal}
        editPlace={editPlace}
        onSave={handleSave}
        onDelete={handleDelete}
        onClose={()=>{setShowModal(false);setEditPlace(null);}}
        C={C} scale={scale} Shadow={Shadow} t={t}
      />
    </View>
  );
}

const sStyles = (Typography, Spacing, Radius) => StyleSheet.create({
  root:   { flex: 1, maxWidth: Platform.OS === 'web' ? 1200 : '100%', width: '100%', alignSelf: 'center' },
  scroll:       { flex: 1 },
  content:      { padding: Spacing.base },
  hint:         { fontSize: Typography.sizes.xs, textAlign: 'center', marginBottom: Spacing.sm },
  grid:         { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.xs },
  emptyCard:    { borderRadius: Radius.xl, borderWidth: 1, alignItems: 'center', paddingVertical: Spacing.md },
  emptyBtn:     { marginTop: Spacing.sm },
});
