import { NativeModules, Platform } from 'react-native';

export const privateSms = Platform.OS === 'android' ? NativeModules.RojnishiPrivateSms : null;

export async function readSmsArchive() {
  const archive = [];
  let last = null;
  while (true) {
    const { messages, total } = await privateSms.listMessages(last?.receivedAt ?? 0, last?.id ?? null, 200);
    if (!messages.length || messages[messages.length - 1].id === last?.id) {
      if (archive.length !== total) throw new Error('The SMS archive changed while it was being read.');
      return archive;
    }
    archive.push(...messages);
    if (archive.length === total) return archive;
    last = messages[messages.length - 1];
  }
}
