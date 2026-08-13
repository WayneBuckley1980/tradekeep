import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';

import { updateProfile } from '@/lib/customers';
import { supabase } from '@/lib/supabase';

const BUCKET = 'attachments';

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function contentTypeForExt(ext: string): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export async function pickBusinessLogo(): Promise<{ uri: string; fileName: string } | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Photo library permission is required to add a logo.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.85,
    allowsEditing: true,
    aspect: [2, 1],
  });

  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    fileName: asset.fileName ?? `logo.${asset.uri.split('.').pop() ?? 'jpg'}`,
  };
}

export async function uploadBusinessLogo(
  userId: string,
  uri: string,
  fileName: string,
  previousPath?: string | null,
): Promise<string> {
  const ext = (fileName.split('.').pop() ?? 'jpg').toLowerCase().replace('jpeg', 'jpg');
  const storagePath = `${userId}/branding/logo.${ext === 'png' || ext === 'webp' ? ext : 'jpg'}`;
  const contentType = contentTypeForExt(ext);

  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const body = base64ToArrayBuffer(base64);

  if (previousPath && previousPath !== storagePath) {
    await supabase.storage.from(BUCKET).remove([previousPath]);
  }

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, body, {
    contentType,
    upsert: true,
  });
  if (uploadError) throw uploadError;

  await updateProfile(userId, { logo_path: storagePath });
  return storagePath;
}

export async function removeBusinessLogo(userId: string, logoPath: string | null | undefined): Promise<void> {
  if (logoPath) {
    await supabase.storage.from(BUCKET).remove([logoPath]);
  }
  await updateProfile(userId, { logo_path: null });
}

export async function getBusinessLogoUrl(logoPath: string | null | undefined): Promise<string | null> {
  if (!logoPath) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(logoPath, 3600);
  if (error) return null;
  return data.signedUrl;
}

/** Base64 data URI for embedding in PDF HTML (expo-print cannot rely on signed URLs). */
export async function getBusinessLogoDataUri(logoPath: string | null | undefined): Promise<string | null> {
  if (!logoPath) return null;

  try {
    const { data: signed, error: signError } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(logoPath, 3600);
    if (signError || !signed?.signedUrl) return null;

    const ext = logoPath.split('.').pop()?.toLowerCase() ?? 'jpg';
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const cachePath = `${FileSystem.cacheDirectory}logo-${Date.now()}.${ext}`;

    const download = await FileSystem.downloadAsync(signed.signedUrl, cachePath);
    if (download.status !== 200) return null;

    const base64 = await FileSystem.readAsStringAsync(download.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    return `data:${mime};base64,${base64}`;
  } catch {
    // If logo fetch fails, PDFs still generate with the business name header.
    return null;
  }
}
