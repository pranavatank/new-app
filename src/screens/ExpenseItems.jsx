import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import useAppStore from '../store/useAppStore';
import Ionicons from '@expo/vector-icons/Ionicons';
import { scaleTheme } from '../constants/theme';
import { translateCategoryName } from '../constants/defaultCategories';
import { useTheme } from '../store/ThemeContext';
import ScreenScrollView from '../components/common/ScreenScrollView';
import {
  Card, Button, IconBadge, Sheet, Input, Chip, EmptyState, ScreenHeader,
} from '../components/common';
import {
  getAllCategoryItems,
  addCategoryItem,
  updateCategoryItem,
  deleteCategoryItem,
  getAllCategories,
} from '../db/queries';

const ItemCard = ({ item, onEdit, onDelete }) => {
  const { t } = useTranslation();
  const { C, scale } = useTheme();
  const { Typography, Spacing } = scaleTheme(scale);
  const st = styles(scale);

  return (
    <Card padding="base" elevation="sm" style={st.itemCard}>
      <IconBadge
        photoUri={isPhoto(item) ? item.icon : undefined}
        emoji={!isPhoto(item) ? item.icon : undefined}
        size={44}
        style={{ marginRight: Spacing.sm }}
      />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: Typography.sizes.base, fontWeight: Typography.weights.semibold, color: C.textPrimary }}>
          {item.name}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: Spacing.xs }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('common.edit') + ' ' + item.name}
          style={[st.actionBtn, { backgroundColor: C.primaryDim }]}
          onPress={() => onEdit(item)}
        >
          <Ionicons name="create-outline" size={18} color={C.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('common.delete') + ' ' + item.name}
          style={[st.actionBtn, { backgroundColor: C.expenseLight }]}
          onPress={() => onDelete(item)}
        >
          <Ionicons name="trash-outline" size={18} color={C.expense} />
        </TouchableOpacity>
      </View>
    </Card>
  );
};

const isPhoto = item => item?.icon_type === 'image' || item?.icon_type === 'photo' ||
  (typeof item?.icon === 'string' && /^(file:|content:|data:|https?:)/i.test(item.icon));

const ItemFormSheet = ({ visible, item, categoryId, onSave, onClose }) => {
  const { C, scale } = useTheme();
  const { Spacing, Typography } = scaleTheme(scale);
  const { t } = useTranslation();
  const st = styles(scale);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('📦');
  const [iconType, setIconType] = useState('emoji');
  const [showIconOptions, setShowIconOptions] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(item?.name || '');
      setIcon(item?.icon || '📦');
      setIconType(item?.icon_type || 'emoji');
      setShowIconOptions(false);
    }
  }, [visible, item]);

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        setIcon(result.assets[0].uri);
        setIconType('image');
      }
    } catch {
      Alert.alert(t('common.error'), t('ledger.photo_pick_failed'));
    }
  };

  const handleSave = () => {
    if (!name.trim()) {
      Alert.alert(t('common.error'), t('ledger.item_required_name'));
      return;
    }
    if (onSave({ name: name.trim(), icon, icon_type: iconType })) onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={item ? t('expenseItems.editItem') : t('expenseItems.addItem')}
      footer={<Button label={t('common.save')} onPress={handleSave} fullWidth />}
    >
      <Input label={t('expenseItems.itemName')} value={name} onChangeText={setName}
        placeholder={t('expenseItems.itemNamePlaceholder')} />
      <Button label={t('ui.iconAndPhoto')} icon="image-outline" size="sm" variant="ghost"
        accessibilityState={{ expanded: showIconOptions }} onPress={() => setShowIconOptions(value => !value)} />
      {showIconOptions && <>
      <Text style={[st.label, { color: C.textSecondary }]}>{t('expenseItems.icon')}</Text>
      <View style={st.iconRow}>
        <IconBadge
          photoUri={iconType === 'image' ? icon : undefined}
          emoji={iconType !== 'image' ? icon : undefined}
          size={64}
        />
        {iconType !== 'image' && (
          <Input
            accessibilityLabel={t('expenseItems.icon')}
            style={{ flex: 1 }}
            inputStyle={{ textAlign: 'center', fontSize: Typography.sizes.lg }}
            value={icon}
            onChangeText={setIcon}
            placeholder="📦"
            maxLength={2}
          />
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('purchases.choosePhoto')}
          style={[st.imageBtn, { backgroundColor: C.primaryDim, borderColor: C.primary }]}
          onPress={pickImage}
        >
          <Ionicons name="camera" size={22} color={C.primary} />
        </TouchableOpacity>
        {iconType === 'image' && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('purchases.removePhoto')}
            style={[st.imageBtn, { backgroundColor: C.expenseLight, borderColor: C.expense }]}
            onPress={() => { setIcon('📦'); setIconType('emoji'); }}
          >
            <Ionicons name="close" size={22} color={C.expense} />
          </TouchableOpacity>
        )}
      </View>
      </>}

    </Sheet>
  );
};

export default function ExpenseItemsScreen({ navigation }) {
  const ledgerRevision = useAppStore(state => state.ledgerRevision);
  const { t } = useTranslation();
  const { C, scale } = useTheme();
  const st = styles(scale);

  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [items, setItems] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [categoryPicker, setCategoryPicker] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const { i18n } = useTranslation();
  const categoryMatches = categories.filter(cat => translateCategoryName(cat.name, t).toLocaleLowerCase().includes(categorySearch.trim().toLocaleLowerCase()));
  const visibleItems = items.filter(item => item.name.toLocaleLowerCase().includes(itemSearch.trim().toLocaleLowerCase()));

  useFocusEffect(
    React.useCallback(() => {
      loadCategories();
    }, [ledgerRevision])
  );

  useEffect(() => {
    if (selectedCategory) {
      loadItems(selectedCategory.id);
    }
  }, [selectedCategory, ledgerRevision]);

  const loadCategories = () => {
    try {
      const cats = getAllCategories();
      setCategories(cats);
      setSelectedCategory(current => cats.find(category => category.id === current?.id) ?? cats[0] ?? null);
    } catch (e) {
      console.error('loadCategories:', e);
    }
  };

  const loadItems = (categoryId) => {
    try {
      const itemsList = getAllCategoryItems(categoryId);
      setItems(itemsList);
    } catch (e) {
      console.error('loadItems:', e);
      setItems([]);
    }
  };

  const handleAddItem = () => {
    setEditingItem(null);
    setShowForm(true);
  };

  const handleEditItem = (item) => {
    setEditingItem(item);
    setShowForm(true);
  };

  const handleSaveItem = (data) => {
    try {
      if (editingItem) {
        updateCategoryItem(editingItem.id, data.name, data.icon, data.icon_type);
      } else {
        addCategoryItem(selectedCategory.id, data.name, data.icon, data.icon_type);
      }
      loadItems(selectedCategory.id);
      return true;
    } catch (e) {
      console.error('saveItem:', e);
      Alert.alert(t('common.error'), t('ledger.item_add_failed'));
      return false;
    }
  };

  const handleDeleteItem = (item) => {
    Alert.alert(
      t('common.delete'),
      t('expenseItems.deleteConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            try {
              deleteCategoryItem(item.id);
              loadItems(selectedCategory.id);
            } catch (e) {
              console.error('deleteItem:', e);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={[st.root, { backgroundColor: C.bg }]}>

      <ScreenHeader title={t('expenseItems.title')} onBack={() => navigation.goBack()}
        rightIcon="add" rightLabel={t('expenseItems.addItem')} onRightPress={selectedCategory ? handleAddItem : undefined} />

      <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
        <Button variant="secondary" icon="swap-vertical-outline" fullWidth
          label={selectedCategory ? translateCategoryName(selectedCategory.name, t) : (i18n.language === 'gu' ? 'શ્રેણી પસંદ કરો' : 'Choose category')}
          onPress={() => { setCategorySearch(''); setCategoryPicker(true); }} />
      </View>
      <Sheet visible={categoryPicker} onClose={() => setCategoryPicker(false)}
        title={i18n.language === 'gu' ? 'શ્રેણી પસંદ કરો' : 'Choose category'}>
        <Input value={categorySearch} onChangeText={setCategorySearch}
          placeholder={i18n.language === 'gu' ? 'શ્રેણી શોધો' : 'Search categories'} />
        {categoryMatches.map(cat => <Button key={cat.id} label={translateCategoryName(cat.name, t)}
          variant={selectedCategory?.id === cat.id ? 'primary' : 'ghost'}
          onPress={() => { setSelectedCategory(cat); setItemSearch(''); setCategoryPicker(false); }} />)}
        {!categoryMatches.length && <Text style={{ color: C.textSecondary }}>{i18n.language === 'gu' ? 'કોઈ શ્રેણી મળી નથી' : 'No matching categories'}</Text>}
      </Sheet>

      <ScreenScrollView style={st.content} contentContainerStyle={st.contentInner} keyboardShouldPersistTaps="handled">
        {selectedCategory && (
          <>
            <View style={st.sectionHeader}>
              <Text style={[st.itemCount, { color: C.textSecondary }]}>
                {t(items.length === 1 ? 'expenseItems.oneItem' : 'expenseItems.itemTotal', { count: items.length })}
              </Text>
            </View>

            {!!items.length && <Input value={itemSearch} onChangeText={setItemSearch}
              placeholder={i18n.language === 'gu' ? 'વસ્તુ શોધો' : 'Search items'} style={{ marginBottom: 12 }} />}
            {items.length === 0 ? (
              <EmptyState
                icon="cube-outline"
                title={t('expenseItems.noItems')}
                subtitle={t('expenseItems.addFirstItem')}
              />
            ) : (
              <View style={st.itemsList}>
                {visibleItems.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    onEdit={handleEditItem}
                    onDelete={handleDeleteItem}
                  />
                ))}
                {!visibleItems.length && <Text style={{ color: C.textSecondary }}>{i18n.language === 'gu' ? 'કોઈ વસ્તુ મળી નથી' : 'No matching items'}</Text>}
              </View>
            )}
          </>
        )}
      </ScreenScrollView>

      <ItemFormSheet
        visible={showForm}
        item={editingItem}
        categoryId={selectedCategory?.id}
        onSave={handleSaveItem}
        onClose={() => setShowForm(false)}
      />
    </View>
  );
}

const styles = (scale) => {
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  return StyleSheet.create({
    root: { flex: 1 },

    tabsContainer: { flexGrow: 0 },
    tabs: { paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm, gap: Spacing.sm },

    content: { flex: 1 },
    contentInner: { padding: Spacing.base },

    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: Spacing.base,
    },
    sectionTitle: { fontSize: Typography.sizes.lg, fontWeight: Typography.weights.bold },
    itemCount: { fontSize: Typography.sizes.sm, fontWeight: Typography.weights.medium },

    itemsList: { gap: Spacing.sm },
    itemCard: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    actionBtn: {
      width: 44,
      height: 44,
      borderRadius: Radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },

    label: { fontSize: Typography.sizes.sm, fontWeight: Typography.weights.semibold, marginBottom: Spacing.xs, marginTop: Spacing.sm },
    iconRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
    imageBtn: { width: 56, height: 56, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },

  });
};
