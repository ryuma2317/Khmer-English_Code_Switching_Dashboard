import fixture from '../../../fixtures/synthetic_edge_cases.json';
export const dynamic = 'force-static';
export async function GET() {
  return Response.json(fixture);
}
