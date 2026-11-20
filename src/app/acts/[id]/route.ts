import { getSession } from '@/lib/session';
import { asUser } from '@/lib/db';
import { loadActs } from '@/lib/acts';
import { lendingActPdf } from '@/lib/documents';

// One hours act as a PDF. It is made from the record at this moment, so it shows who has confirmed so far.
// The database decides who may read it (row-level security): the two restaurants of the act and their general
// manager; anyone else gets "not found".
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getSession();
  if (!s) return new Response('Please log in first.', { status: 401 });
  if (s.mustChange) return new Response('Please choose your own password first.', { status: 403 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found.', { status: 404 });
  const [act] = await asUser(s.userId, (q) => loadActs(q, { id }));
  if (!act) return new Response('Not found.', { status: 404 });
  const pdf = await lendingActPdf(act);
  return new Response(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="valandu-aktas-${act.number}.pdf"`, 'Cache-Control': 'private, no-store' },
  });
}
