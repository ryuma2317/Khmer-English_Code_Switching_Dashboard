import { teamDatabase, verifiedUser } from '@/lib/authServer';
import { MAX_RECORDING_SECONDS, MAX_VOICE_BYTES, VOICE_BUCKET, validWorkspaceId as validId, voiceMime, type AnnotationTotal, type AnnotationUpload } from '@/lib/voice';

const json = (value: object, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
const error = (message: string, status: number) => json({ error: message }, status);
type VoiceFile = { path: string; size: number; mime: string };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const team = searchParams.get('team');
  const project = searchParams.get('project');
  const recording = searchParams.get('recording');
  if (!validId(team) || (project && !validId(project)) || (recording && !validId(recording))) {
    return error('Choose a valid team and recording project.', 400);
  }
  const user = await verifiedUser();
  if (!user) return error('Sign in to open voice uploads.', 401);
  const db = teamDatabase();
  if (!db) return error('Voice uploads are unavailable.', 503);
  if (recording) {
    const file = await db.rpc('corpus_voice_file', { p_team: team, p_actor: user.id, p_id: recording, p_pending: false });
    if (file.error) return error('The recording could not be checked.', 503);
    if (!file.data) return error('Recording not found.', 404);
    const signed = await db.storage.from(VOICE_BUCKET).createSignedUrl((file.data as VoiceFile).path, 300);
    return signed.error ? error('The recording could not be opened.', 503) : json({ url: signed.data.signedUrl });
  }
  const actor = { p_team: team, p_actor: user.id };
  const [view, annotations] = await Promise.all([
    db.rpc('corpus_voice_view', { ...actor, p_project: project }),
    db.rpc('corpus_annotation_feed', { ...actor, p_project: project, p_details: searchParams.get('details') === '1' }),
  ]);
  if (view.error || annotations.error) return error('Project uploads could not be loaded.', 503);
  if (!view.data || !annotations.data) return error('You do not have access to this team.', 404);
  const files = annotations.data as AnnotationUpload[];
  const byContributor = new Map<string, AnnotationTotal>();
  for (const file of files) {
    const key = file.project_id + ':' + file.owner_id;
    const total = byContributor.get(key);
    if (total) {
      total.count += file.count;
      total.annotated_seconds += file.annotated_seconds;
      total.untimed += file.untimed;
    } else {
      const { project_id, owner_id, author, count, annotated_seconds, untimed, updated_at } = file;
      byContributor.set(key, { project_id, owner_id, author, count, annotated_seconds, untimed, updated_at });
    }
  }
  const totals = [...byContributor.values()];
  return json({ ...view.data, viewer_id: user.id, annotations: totals, annotationFiles: files,
    myAnnotations: totals.filter(row => row.owner_id === user.id) });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  if ((origin && origin !== new URL(request.url).origin && !(origin === 'null' && fetchSite === 'same-origin')) || (fetchSite && fetchSite !== 'same-origin')
    || request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return error('This action must come from the dashboard.', 403);
  }
  const user = await verifiedUser();
  if (!user) return error('Sign in with a verified email to upload a recording.', 401);
  const db = teamDatabase();
  if (!db) return error('Voice uploads are unavailable.', 503);
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return error('Upload details are too large.', 413);
    body = JSON.parse(raw);
  } catch { return error('Invalid request.', 400); }
  if (!body || !validId(body.team)) return error('Choose a valid team.', 400);
  const identity = { p_team: body.team, p_actor: user.id };
  if (body.action === 'create-project') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 80) return error('Enter a project name of up to 80 characters.', 400);
    const saved = await db.rpc('corpus_add_voice_project', { ...identity, p_name: name });
    if (saved.error?.code === '23505') return error('A recording project already uses that name.', 409);
    if (saved.error) return error('The recording project could not be created.', 503);
    return saved.data ? json({ id: saved.data }, 201) : error('A team lead must create the project.', 403);
  }
  if (!validId(body.id)) return error('Choose a valid recording.', 400);
  const upload = { ...identity, p_id: body.id };
  if (body.action === 'delete') {
    const lookup = await db.rpc('corpus_voice_file', { ...upload, p_pending: true });
    if (lookup.error) return error('The recording could not be checked.', 503);
    if (!lookup.data) return error('This recording is unavailable or belongs to another member.', 404);
    const removedFile = await db.storage.from(VOICE_BUCKET).remove([(lookup.data as VoiceFile).path]);
    if (removedFile.error) return error('The audio file could not be deleted. Try again.', 503);
    const removed = await db.rpc('corpus_remove_audio', upload);
    if (removed.error) return error('The recording could not be removed from the project. Try again.', 503);
    return json({ deleted: true });
  }
  if (body.action === 'reserve') {
    const filename = typeof body.filename === 'string' ? body.filename.trim() : '';
    const bytes = body.size;
    const fingerprint = body.fingerprint;
    const mime = voiceMime(filename);
    if (!validId(body.project) || !mime || !filename || filename.length > 180
      || /[\u0000-\u001f\u007f/\\]/u.test(filename)
      || typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 1 || bytes > MAX_VOICE_BYTES
      || typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint)) {
      return error('Choose a supported audio file up to 20 MB.', 400);
    }
    const reservation = await db.rpc('corpus_reserve_audio', {
      ...upload, p_project: body.project, p_filename: filename, p_mime: mime, p_bytes: bytes, p_fingerprint: fingerprint,
    });
    if (reservation.data?.duplicate || reservation.error?.code === '23505') {
      return error('This audio file already exists in the project.', 409);
    }
    if (reservation.error) return error('The recording could not be reserved.', 503);
    if (!reservation.data?.path) return error('Recording project unavailable or an upload already uses that ID.', 404);
    const signed = await db.storage.from(VOICE_BUCKET).createSignedUploadUrl(reservation.data.path, { upsert: false });
    return signed.error ? error('The upload could not be started.', 503)
      : json({ path: signed.data.path, token: signed.data.token, mime });
  }
  if (body.action === 'complete') {
    const duration = body.duration;
    if (duration != null && (typeof duration !== 'number' || !Number.isFinite(duration)
      || duration <= 0 || duration > MAX_RECORDING_SECONDS)) return error('Invalid recording duration.', 400);
    const lookup = await db.rpc('corpus_voice_file', { ...upload, p_pending: true });
    if (lookup.error) return error('The upload could not be checked.', 503);
    if (!lookup.data) return error('Your recording was not found.', 404);
    const file = lookup.data as VoiceFile;
    const info = await db.storage.from(VOICE_BUCKET).info(file.path);
    if (info.error || info.data.size !== file.size || info.data.contentType !== file.mime) {
      return error('The stored file could not be verified. Retry the upload.', 409);
    }
    const saved = await db.rpc('corpus_complete_voice', { ...upload, p_seconds: duration ?? null });
    if (saved.error) return error('The upload could not be saved.', 503);
    return saved.data ? json({ id: saved.data }) : error('Your recording was not found.', 404);
  }
  return error('Invalid voice action.', 400);
}
