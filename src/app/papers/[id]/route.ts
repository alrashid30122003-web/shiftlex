import { getSession } from '@/lib/session';
import { asUser } from '@/lib/db';

// Open one file of a worker (contract, a photo of a certificate, a written holiday request). The database decides who
// may read it (row-level security on worker_files): the worker herself, her manager and the general manager; anyone
// else gets "not found", exactly as if the file did not exist.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getSession();
  if (!s) return new Response('Please log in first.', { status: 401 });
  if (s.mustChange) return new Response('Please choose your own password first.', { status: 403 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found.', { status: 404 });
  // every opening is written down (who, which file, when) before the file is read; log_file_view says no to anyone
  // who is not the worker, her manager or the general manager
  const [f] = await asUser(s.userId, async (q) => {
    const [{ ok }] = await q<{ ok: boolean }>('select log_file_view($1) as ok', [id]);
    return ok ? q('select filename, mime, content from worker_files where id = $1 and content is not null', [id]) : [];
  });
  if (!f) return new Response('Not found.', { status: 404 });
  const name = String(f.filename ?? 'file').replace(/[^\w.\- ]/g, '_');
  return new Response(new Uint8Array(f.content), {
    headers: { 'Content-Type': f.mime, 'Content-Disposition': `inline; filename="${name}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
