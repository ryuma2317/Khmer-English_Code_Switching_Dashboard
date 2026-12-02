import fixture from '../../../../fixtures/native_review_sample.json';
export const dynamic = 'force-static';
export async function GET() {
  return Response.json(fixture);
}
