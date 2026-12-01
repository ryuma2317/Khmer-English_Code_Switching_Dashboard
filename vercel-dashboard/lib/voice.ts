export const VOICE_BUCKET = 'corpus-voice';
export const MAX_VOICE_BYTES = 20 * 1024 * 1024;
export const MAX_ANNOTATION_BYTES = 3 * 1024 * 1024;
export const isAnnotationExport = (filename: string) => /\.(json|jsonl|zip)$/i.test(filename);
export const validWorkspaceId = (value: unknown): value is string => typeof value === 'string'
  && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export const voiceFormats = {
  wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4',
  aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm', flac: 'audio/flac',
} as const;

export function voiceMime(filename: string) {
  const extension = filename.split('.').pop()?.toLowerCase() ?? '';
  return Object.hasOwn(voiceFormats, extension) ? voiceFormats[extension as keyof typeof voiceFormats] : null;
}

export type VoiceUpload = { id: string; project_id: string; author: string; filename: string; completed_at: string };
export type AnnotationTotal = { project_id: string; author: string; count: number; seconds: number; unknown: number };
export type VoiceWorkspace = {
  role: 'lead' | 'member';
  projects: Array<{ id: string; name: string; count: number }>;
  contributors: Array<{ project_id: string; author: string; count: number }>;
  uploads: VoiceUpload[];
  annotations: AnnotationTotal[];
  myAnnotations: AnnotationTotal[];
};
