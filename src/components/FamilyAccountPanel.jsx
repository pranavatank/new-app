import React, { useState } from 'react';
import { Share, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { Button, Input } from './common';
import { useTheme } from '../store/ThemeContext';
import { scaleTheme } from '../constants/theme';
import { acceptFamilyInvite, createFamily, createFamilyInvite, setFamilyDisplayName } from '../services/family';
import { getCloudAccount } from '../services/cloudBackup';

export default function FamilyAccountPanel({ family, onFamilyChanged }) {
  const { C, scale } = useTheme();
  const { t, i18n } = useTranslation();
  const { Typography: T, Spacing: S, Radius: R } = scaleTheme(scale);
  const copy = (en, gu) => i18n.language?.startsWith('gu') ? gu : en;
  const [mode, setMode] = useState('choose');
  const [token, setToken] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const title = { color: C.textPrimary, fontSize: T.sizes.md, fontWeight: T.weights.bold };
  const text = { color: C.textSecondary, fontSize: T.sizes.sm };
  const panel = { padding: S.md, backgroundColor: C.bgInput, borderRadius: R.md, gap: S.sm };

  const run = async (action, work) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await work();
    } catch (error) {
      const message = String(error?.message || '');
      const invalid = action === 'join' && (/invalid|expired|uuid|syntax/i.test(message) || ['22P02', 'P0001'].includes(error?.code));
      const already = action === 'join' && /already in a family/i.test(message);
      setFeedback({ error: true, text: invalid
        ? copy('Check the code and whether this account already belongs to a family. Ask the owner for a new code if it expired.', 'કોડ અને આ એકાઉન્ટ પહેલેથી પરિવારમાં છે કે નહીં તે તપાસો. મુદત પૂરી થઈ હોય તો નવો કોડ માગો.')
        : already
          ? copy('This account already belongs to a family.', 'આ એકાઉન્ટ પહેલેથી જ એક પરિવારમાં છે.')
          : t('familySharing.error') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: S.md, paddingVertical: S.sm }}>
      {family ? <>
        <Text style={text}>{copy('Members can share family tasks and ledger activity.', 'સભ્યો પરિવારના કાર્યો અને ખાતાની પ્રવૃત્તિ શેર કરી શકે છે.')}</Text>
        <View style={{ gap: S.xs }}>
          {(family.members || []).map((member, index) => {
            const isYou = member.id === getCloudAccount()?.id;
            const role = member.isOwner ? t('familySharing.owner') : t('familySharing.member', { number: index + 1 });
            const label = member.name || (isYou ? t('familySharing.you') : role);
            return <View key={member.id} style={{ flexDirection: 'row', alignItems: 'center', gap: S.sm, paddingVertical: S.sm,
              borderBottomWidth: 1, borderBottomColor: C.divider }}>
              <Ionicons name="person-circle-outline" size={26} color={C.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.textPrimary, fontWeight: T.weights.semibold }}>{label}{isYou && member.name ? ' · ' + t('familySharing.you') : ''}</Text>
                {(member.name || isYou) && <Text style={text}>{member.isOwner ? copy('Owner', 'માલિક') : copy('Member', 'સભ્ય')}</Text>}
              </View>
            </View>;
          })}
        </View>
        <Input label={t('familySharing.name')} value={name} onChangeText={setName} maxLength={50}
          placeholder={copy('Enter your name', 'તમારું નામ લખો')} />
        <Button label={t('familySharing.saveName')} variant="secondary" disabled={busy || !name.trim()} onPress={() => run('name', async () => {
          await onFamilyChanged(await setFamilyDisplayName(name));
          setName('');
          setFeedback({ text: copy('Your display name was saved.', 'તમારું નામ સાચવ્યું છે.') });
        })} />
        {family.isOwner && <View style={panel}>
          <Text style={title}>{copy('Invite a member', 'સભ્યને આમંત્રણ આપો')}</Text>
          <Text style={text}>{copy('Share a single-use invitation. It expires after 24 hours.', 'એક વખત વાપરી શકાય તેવું આમંત્રણ શેર કરો. તેની મુદત 24 કલાક છે.')}</Text>
          <Button label={t('familySharing.invite')} icon="share-outline" disabled={busy} onPress={() => run('invite', async () => {
            const invite = await createFamilyInvite(family.id);
            await Share.share({ message: t('familySharing.share') + ': ' + invite });
          })} />
        </View>}
      </> : mode === 'choose' ? <>
        <Text style={text}>{copy('Create a family to invite others, or join one with an invitation code.', 'બીજાને આમંત્રણ આપવા પરિવાર બનાવો અથવા આમંત્રણ કોડથી જોડાઓ.')}</Text>
        <View style={panel}>
          <Text style={title}>{copy('Start a family', 'પરિવાર શરૂ કરો')}</Text>
          <Text style={text}>{copy('You will be the owner and can invite members.', 'તમે માલિક બનશો અને સભ્યોને આમંત્રણ આપી શકશો.')}</Text>
          <Button label={t('familySharing.create')} disabled={busy} onPress={() => run('create', async () => onFamilyChanged(await createFamily()))} />
        </View>
        <Button label={t('familySharing.join')} variant="secondary" icon="enter-outline" disabled={busy} onPress={() => { setMode('join'); setFeedback(null); }} />
      </> : <View style={panel}>
        <Text style={title}>{t('familySharing.join')}</Text>
        <Text style={text}>{copy('Enter the code shared by the family owner within 24 hours.', 'પરિવારના માલિકે આપેલો કોડ 24 કલાકમાં લખો.')}</Text>
        <Input label={t('familySharing.code')} value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} />
        <Button label={t('familySharing.join')} disabled={busy || !token.trim()} onPress={() => run('join', async () => {
          const joined = await acceptFamilyInvite(token);
          setToken('');
          setMode('choose');
          await onFamilyChanged(joined);
        })} />
        <Button label={t('common.cancel')} variant="ghost" disabled={busy} onPress={() => { setMode('choose'); setFeedback(null); }} />
      </View>}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={{ ...text, color: feedback.error ? C.expense : C.income }}>{feedback.text}</Text>}
    </View>
  );
}
