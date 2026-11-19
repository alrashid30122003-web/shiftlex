import { getSession } from '@/lib/session';
import { asUser } from '@/lib/db';

// Download one stored document. The database decides who may read it (row-level security):
// a manager only their branch's documents, the general manager all; anyone else gets "not found".
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getSession();
  if (!s) return new Response('Please log in first.', { status: 401 });
  if (s.mustChange) return new Response('Please choose your own password first.', { status: 403 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found.', { status: 404 });
  const [doc] = await asUser(s.userId, (q) => q('select filename, mime, content from documents where id = $1', [id]));
  if (!doc) return new Response('Not found.', { status: 404 });
  // a PDF opens in the browser; other files (Excel) are saved
  const how = doc.mime === 'application/pdf' ? 'inline' : 'attachment';
  return new Response(new Uint8Array(doc.content), {
    headers: { 'Content-Type': doc.mime, 'Content-Disposition': `${how}; filename="${doc.filename}"`, 'Cache-Control': 'private, no-store' },
  });
}
