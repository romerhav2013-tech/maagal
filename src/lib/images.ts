import { supabase } from './supabase';

/** מקטין תמונה מהמצלמה (לרוב 3–8MB) ל-JPEG של עד 1600px */
export async function compressImage(file: File, max = 1600, quality = 0.82): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
    return blob ?? file;
  } catch {
    return file;
  }
}

export async function uploadAttachment(circleId: string, file: File): Promise<string> {
  const blob = await compressImage(file);
  const path = `${circleId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from('attachments').upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

/** לינקים זמניים (שעה) לצפייה בתמונות פרטיות */
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from('attachments').createSignedUrls(paths, 3600);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const d of data) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}
