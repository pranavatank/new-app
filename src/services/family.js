import { cloudRpc } from './cloudBackup';

export const getFamilyContext = () => cloudRpc('get_family_context', {});
export const createFamily = () => cloudRpc('create_family', {});
export const createFamilyInvite = familyId => cloudRpc('create_family_invite', { p_family_id: familyId });
export const acceptFamilyInvite = token => cloudRpc('accept_family_invite', { p_token: token.trim() });
export const setFamilyDisplayName = name => cloudRpc('set_family_display_name', { p_name: name.trim() });
