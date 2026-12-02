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

export const MAX_RECORDING_SECONDS = 7 * 24 * 60 * 60;
export const ANNOTATION_TARGET_SECONDS = 10 * 60 * 60;
type RecordingTotal = { count: number; recorded_seconds: number; untimed_recordings: number };
export type VoiceUpload = {
  id: string; project_id: string; owner_id: string | null; author: string; filename: string; completed_at: string; duration_seconds: number | null;
};
export type AnnotationTotal = {
  project_id: string; owner_id: string; author: string; count: number;
  annotated_seconds: number; untimed: number; updated_at: string;
};
export type SubmittedTranscript = { id: string; name: string; transcript: string; seconds: number; timed: boolean };
export type AnnotationUpload = AnnotationTotal & {
  id: string; filename: string; legacy: boolean; records: SubmittedTranscript[];
};
export type VoiceWorkspace = {
  role: 'lead' | 'member';
  projects: Array<RecordingTotal & { id: string; name: string }>;
  contributors: Array<RecordingTotal & { project_id: string; owner_id: string | null; author: string; last_upload: string }>;
  members: Array<{ id: string; name: string; role: 'lead' | 'member' }>;
  uploads: VoiceUpload[];
  annotations: AnnotationTotal[];
  annotationFiles: AnnotationUpload[];
  myAnnotations: AnnotationTotal[];
  viewer_id: string;
};
