import { createHash } from 'node:crypto';
import { teamDatabase, verifiedUser } from '@/lib/authServer';
import { unpackAnnotationArchive } from '@/lib/exportArchive';
import { MAX_ANNOTATION_BYTES, isAnnotationExport, validWorkspaceId } from '@/lib/voice';
import { EMPTY, previewImport, type Coverage, type Source } from '@/lib/workspace';

const result = (data: object, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});
const fail = (error: string, status: number) => result({ error }, status);

function sameSite(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  return (!site || site === 'same-origin') && (!origin || origin === new URL(request.url).origin
    || (origin === 'null' && site === 'same-origin'));
}

export async function POST(request: Request) {
  if (!sameSite(request) || !request.headers.get('content-type')?.startsWith('multipart/form-data;')) {
    return fail('Submit the file from the project upload page.', 403);
  }
  const user = await verifiedUser();
  if (!user) return fail('Sign in with a verified email to submit annotations.', 401);
  const db = teamDatabase();
  if (!db) return fail('Annotation uploads are unavailable.', 503);
  if (Number(request.headers.get('content-length')) > MAX_ANNOTATION_BYTES + 8192) {
    return fail('Choose an annotation export up to 3 MB.', 413);
  }
  let form: FormData;
  try { form = await request.formData(); } catch { return fail('The export could not be read.', 400); }
  const team = form.get('team');
  const project = form.get('project');
  const file = form.get('file');
  if (!validWorkspaceId(team) || !validWorkspaceId(project) || !(file instanceof File)
    || !isAnnotationExport(file.name) || !file.size || file.size > MAX_ANNOTATION_BYTES || file.name.length > 180) {
    return fail('Choose a project and a JSON, JSONL, or ZIP export up to 3 MB.', 400);
  }

  let bytes: Uint8Array;
  let content: string;
  let source: Source = 'speech-platform';
  let coverage: Coverage = 'unknown';
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.zip$/i.test(file.name)) {
      const archive = unpackAnnotationArchive(bytes, file.name);
      content = archive.content;
      source = archive.source ?? source;
      if (archive.manifest) coverage = 'approved-only';
    } else content = new TextDecoder().decode(bytes);
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'This export could not be opened.', 400);
  }

  let preview;
  try {
    const options = { filename: file.name, projectId: source === 'speech-platform' ? project : '',
      projectName: '', coverage, source };
    preview = previewImport(content, options, EMPTY);
    if (!preview.ok && source === 'speech-platform' && /\.json$/i.test(file.name)) {
      const alternative = previewImport(content, { ...options, projectId: '', source: 'label-studio' }, EMPTY);
      if (alternative.ok) preview = alternative;
    }
  } catch { return fail('The export structure is too large or complex.', 400); }
  if (preview.batch.duplicates) return fail('Duplicate records were found inside this file. Remove the repeated records and upload again.', 409);
  if (!preview.ok || preview.batch.rejected > 0) {
    return fail(preview.batch.issues[0] ?? preview.errors[0] ?? 'The export contains unsupported rows.', 422);
  }
  const recordings = preview.records.filter(record => record.transcript.trim());
  if (!recordings.length) return fail('This export does not contain usable transcript text.', 422);

  const snapshot = { recordings };
  if (new TextEncoder().encode(JSON.stringify(snapshot)).length > MAX_ANNOTATION_BYTES) {
    return fail('The extracted annotation data exceeds 3 MB. Upload a smaller export.', 413);
  }
  const saved = await db.rpc('corpus_add_annotation_upload', {
    p_team: team, p_project: project, p_actor: user.id, p_filename: file.name,
    p_fingerprint: createHash('sha256').update(bytes).digest('hex'), p_snapshot: snapshot,
  });
  if (saved.data === 'duplicate' || saved.error?.code === '23505') {
    return fail('This file or one of its records is already in the project. Upload a file with only new records.', 409);
  }
  if (saved.error) return fail('The annotations could not be saved.', 503);
  if (saved.data !== 'saved') return fail('Recording project not found.', 404);
  return result({ count: recordings.length }, 201);
}

export async function DELETE(request: Request) {
  if (!sameSite(request)) return fail('Delete the file from your project workspace.', 403);
  const query = new URL(request.url).searchParams;
  const team = query.get('team'), id = query.get('id');
  if (!validWorkspaceId(team) || !validWorkspaceId(id)) return fail('Choose a valid annotation upload.', 400);
  const user = await verifiedUser();
  if (!user) return fail('Sign in to delete your uploads.', 401);
  const db = teamDatabase();
  if (!db) return fail('Annotation deletion is unavailable.', 503);
  const removed = await db.rpc('corpus_remove_annotation_upload', { p_team: team, p_actor: user.id, p_id: id });
  if (removed.error) return fail('The annotation upload could not be deleted. Try again.', 503);
  return removed.data ? result({ deleted: true }) : fail('This annotation upload is unavailable or belongs to another member.', 404);
}
