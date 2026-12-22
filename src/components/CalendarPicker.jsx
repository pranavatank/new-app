import React, { useState } from 'react';
import { Modal, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Layout, scaleTheme, makeShadow } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import IconButton from './common/IconButton';

const WEEKDAY_INDICES = Array.from({ length: 7 }, (_, index) => index);

const toDStr = (d) =>
  `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

const parseD = (s) => { const [y,m,d] = s.split('-').map(Number); return new Date(y,m-1,d); };

export default function CalendarPicker({ visible, selected, onSelect, onClose }) {
  const { C, scale } = useTheme();
  const { t, i18n } = useTranslation();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const Shadow = makeShadow(C);
  const pd   = parseD(selected);
  const [yr, setYr] = useState(pd.getFullYear());
  const [mo, setMo] = useState(pd.getMonth());

  React.useEffect(() => {
    if (visible) {
      const d = parseD(selected);
      setYr(d.getFullYear());
      setMo(d.getMonth());
    }
  }, [visible, selected]);

  const todayStr = toDStr(new Date());
  const days     = new Date(yr, mo+1, 0).getDate();
  const first    = new Date(yr, mo, 1).getDay();
  const cells    = Array(first).fill(null).concat(Array.from({length:days},(_,i)=>i+1));

  const prev = () => mo===0 ? (setYr(y=>y-1),setMo(11)) : setMo(m=>m-1);
  const next = () => mo===11 ? (setYr(y=>y+1),setMo(0)) : setMo(m=>m+1);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessible={false} style={[{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.sm }, { backgroundColor: C.overlay }]} onPress={onClose}>
        <Pressable accessible={false} accessibilityViewIsModal style={[{ width: '100%', maxWidth: 420, borderRadius: Radius.xxl, padding: Spacing.md, borderWidth: 1 }, { backgroundColor: C.bgCard, borderColor: C.border }, Shadow.md]} onPress={e=>e.stopPropagation()}>

          {/* Header with close button */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md }}>
            <Text style={[{ fontSize: Typography.sizes.lg, fontWeight: Typography.weights.bold }, { color: C.textPrimary }]}>{t('ledger.select_date')}</Text>
            <IconButton icon="close" label={t('common.close')} onPress={onClose} />
          </View>

          {/* Month nav */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md }}>
            <IconButton icon="chevron-back" label={t('ledger.previous_month')} onPress={prev} />
            <Text style={{ flex: 1, textAlign: 'center', fontSize: Typography.sizes.md, fontWeight: Typography.weights.bold, color: C.textPrimary }}>{new Date(yr,mo,1).toLocaleDateString(i18n.language === 'gu' ? 'gu-IN-u-nu-latn' : 'en-IN', { month:'long', year:'numeric' })}</Text>
            <IconButton icon="chevron-forward" label={t('ledger.next_month')} onPress={next} />
          </View>

          {/* Day headers */}
          <View style={{ flexDirection: 'row', marginBottom: Spacing.xs }}>
            {WEEKDAY_INDICES.map(i => {
              const d = new Date(2023, 0, 1 + i).toLocaleDateString(i18n.language === 'gu' ? 'gu-IN-u-nu-latn' : 'en-IN', { weekday: 'short' });
              return <Text key={i} style={[{ flex: 1, textAlign: 'center', fontSize: Typography.sizes.sm, fontWeight: Typography.weights.semibold, letterSpacing: 0.5 }, { color: C.textMuted }]}>{d}</Text>;
            })}
          </View>

          {/* Grid */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: Spacing.sm }}>
            {cells.map((day, i) => {
              if (!day) return <View key={`e${i}`} style={{ width: `${100/7}%`, minHeight: Layout.touchTarget }} />;
              const ds    = `${yr}-${String(mo+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
              const isSel = ds === selected;
              const isT   = ds === todayStr;
              return (
                <TouchableOpacity
                  key={ds}
                  accessibilityRole="button"
                  accessibilityLabel={new Date(yr, mo, day).toLocaleDateString(i18n.language, { dateStyle: 'full' })}
                  accessibilityState={{ selected: isSel }}
                  style={[
                    { width: `${100/7}%`, minHeight: Layout.touchTarget, alignItems: 'center', justifyContent: 'center', padding: 2 },
                    isSel && { backgroundColor: C.primary, borderRadius: Radius.sm },
                    isT && !isSel && { borderWidth: 1.5, borderColor: C.primary, borderRadius: Radius.sm },
                  ]}
                  onPress={() => { onSelect(ds); onClose(); }}
                >
                  <Text style={[
                    { fontSize: Math.max(16, Typography.sizes.sm), fontWeight: Typography.weights.medium },
                    { color: C.textSecondary },
                    isSel && { color: C.textOnPrimary, fontWeight: Typography.weights.bold },
                    isT && !isSel && { color: C.primary, fontWeight: Typography.weights.bold },
                  ]}>{new Date(yr, mo, day).toLocaleDateString(i18n.language === 'gu' ? 'gu-IN-u-nu-latn' : 'en-IN', { day: 'numeric' })}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Today shortcut */}
          <TouchableOpacity
            accessibilityRole="button"
            style={[{ marginTop: Spacing.sm, minHeight: Layout.touchTarget, paddingVertical: Spacing.sm, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' }, { backgroundColor: C.primaryDim }]}
            onPress={() => { onSelect(toDStr(new Date())); onClose(); }}
          >
            <Text style={[{ fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold }, { color: C.primary }]}>{t('ledger.jump_to_today')}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
