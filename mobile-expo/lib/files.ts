// Reading a picked file and saving a text file, on phone and on web.
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Linking, Platform, Share } from 'react-native';

export async function pickTextFile(): Promise<{ name: string; text: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  if ((a.size ?? 0) > 5 * 1024 * 1024) throw new Error('O arquivo passa de 5 MB. Exporte um período menor no banco.');
  const text = Platform.OS === 'web' && a.file ? await a.file.text() : await new File(a.uri).text();
  return { name: a.name, text };
}

/** Saves the text and opens the share sheet (phone) or downloads it (web). */
export async function saveTextFile(name: string, text: string, mime = 'application/json') {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const link = document.createElement('a');
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return;
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: 'Salvar backup' });
}

/** Opens WhatsApp with the text ready, to pick who gets it. Without WhatsApp, the phone's own share sheet. */
export async function sendText(text: string) {
  if (Platform.OS === 'web') { await navigator.clipboard?.writeText(text); return; }
  try { await Linking.openURL(`whatsapp://send?text=${encodeURIComponent(text)}`); } catch { await Share.share({ message: text }); }
}

/** Copies the text on web; on the phone opens the share sheet (copy is one of its options). */
export async function copyText(text: string) {
  if (Platform.OS === 'web') { await navigator.clipboard?.writeText(text); return; }
  await Share.share({ message: text });
}
