import { teamDatabase, verifiedUser } from '@/lib/authServer';
import { unpackAnnotationArchive } from '@/lib/exportArchive';
import { isWorkspace } from '@/lib/storage';
import { MAX_ANNOTATION_BYTES, isAnnotationExport, validWorkspaceId } from '@/lib/voice';
import { applyPreview, EMPTY, previewImport, type Coverage, type Source } from '@/lib/workspace';

const result = (data: object, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});
const fail = (error: string, status: number) => result({ error }, status);

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if ((origin && origin !== new URL(request.url).origin) || (site && site !== 'same-origin')
    || !request.headers.get('content-type')?.startsWith('multipart/form-data;')) {
    return fail('Submit your annotation export from the project upload page.', 403);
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
    || !isAnnotationExport(file.name) || !file.size || file.size > MAX_ANNOTATION_BYTES) {
    return fail('Choose a project and a JSON, JSONL, or ZIP export up to 3 MB.', 400);
  }
  const scope = { p_team: team, p_project: project, p_actor: user.id };
  const current = await db.rpc('corpus_read_own_annotations', scope);
  if (current.error) return fail('Your saved annotations could not be loaded.', 503);
  if (!current.data) return fail('Recording project not found.', 404);
  const { revision, snapshot } = current.data as { revision: number; snapshot: unknown };
  const workspace = snapshot ?? EMPTY;
  if (!isWorkspace(workspace)) return fail('Your saved annotations could not be read.', 500);

  let content: string;
  let source: Source = 'speech-platform';
  let coverage: Coverage = 'unknown';
  try {
    if (/\.zip$/i.test(file.name)) {
      const archive = unpackAnnotationArchive(new Uint8Array(await file.arrayBuffer()), file.name);
      content = archive.content;
      source = archive.source ?? source;
      if (archive.manifest) coverage = 'approved-only';
    } else content = (await file.text()).replace(/^\uFEFF/, '');
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'This export could not be opened.', 400);
  }
  const options = { filename: file.name, projectId: source === 'speech-platform' ? project : '',
    projectName: '', coverage, source };
  let preview;
  try {
    preview = previewImport(content, options, workspace);
    if (!preview.ok && source === 'speech-platform' && /\.json$/i.test(file.name)) {
      const alternative = previewImport(content, { ...options, projectId: '', source: 'label-studio' }, workspace);
      if (alternative.ok) preview = alternative;
    }
  } catch { return fail('The export structure is too large or complex.', 400); }
  if (!preview.ok || preview.batch.rejected > 0) {
    return fail(preview.batch.issues[0] ?? preview.errors[0] ?? 'The export contains unsupported rows.', 422);
  }
  if (!preview.records.some(record => record.transcript.trim())) {
    return fail('This export does not contain usable transcript text.', 422);
  }
  const next = applyPreview(workspace, preview);
  next.batches = [];
  const annotated = next.recordings.filter(record => record.transcript.trim());
  const known = annotated.reduce((total, record) => total + (record.seconds ?? 0), 0);
  const unknown = annotated.filter(record => record.seconds === null).length;
  if (!Number.isFinite(known) || new TextEncoder().encode(JSON.stringify(next)).length > MAX_ANNOTATION_BYTES) {
    return fail('Your saved annotation snapshot would exceed the 3 MB limit.', 413);
  }
  const saved = await db.rpc('corpus_save_own_annotations', {
    ...scope, p_revision: revision, p_snapshot: next, p_count: annotated.length, p_seconds: known, p_unknown: unknown,
  });
  if (saved.error) return fail('The annotations could not be saved.', 503);
  if (typeof saved.data !== 'number') return fail('Your annotations changed in another tab. Re-submit the export.', 409);
  return result({ count: annotated.length, seconds: known, unknown });
}
