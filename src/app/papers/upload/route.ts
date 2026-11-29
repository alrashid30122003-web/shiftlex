import { getSession } from '@/lib/session';
import { asUser } from '@/lib/db';
import { FILE_TYPES, MAX_FILE_BYTES } from '@/lib/papers';
import { texts } from '@/lib/worker-texts';

// Add a file for a worker: a worker adds a photo of her own certificate; a manager adds a contract or a paper for one
// of their people (or only its date). A plain form posts here (a photo is too big for the usual button channel).
// The database checks again who may add what (add_worker_file).
export async function POST(req: Request) {
  // back to a page of this site by a relative address: the browser stays on the address it used (under `next start`
  // req.url always says localhost, so a phone that opened a local installation by its network address was sent away)
  const home = (path: string) => new Response(null, { status: 303, headers: { Location: path } });
  const s = await getSession();
  if (!s || s.mustChange) return home('/login');
  // only forms of this site: a page on another address cannot make the browser send a file here
  const origin = req.headers.get('origin'), host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origin || new URL(origin).host !== host) return new Response('Forbidden.', { status: 403 });

  const t = texts(s.role === 'worker' ? s.lang : 'en');
  const form = await req.formData().catch(() => null);
  if (!form) return new Response('Bad request.', { status: 400 });
  const kind = String(form.get('kind') ?? '');
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(String(form.get('expires') ?? '')) ? String(form.get('expires')) : null;
  const picked = form.get('file');
  const file = picked instanceof File && picked.size > 0 ? picked : null;
  const forWorker = s.role === 'worker' ? s.workerId : String(form.get('worker') ?? '');
  // back to the page the form was on: the worker's own papers, or the manager's page for that worker
  const back = s.role === 'worker' ? '/papers' : /^[0-9a-f-]{36}$/.test(String(forWorker)) ? `/staff/papers?worker=${forWorker}` : '/staff';
  const done = (msg: string) => home(`${back}${back.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}`);

  if (!forWorker || !/^[0-9a-f-]{36}$/.test(forWorker)) return done('Worker not found.');
  if (s.role === 'worker' && (!file || !expires)) return done(t.paperNeedsBoth);
  if (file && file.size > MAX_FILE_BYTES) return done(t.tooBig);
  // a phone sometimes sends a photo without naming its type: go by the file's ending then
  const ending = file?.name.toLowerCase().split('.').pop() ?? '';
  const mime = file ? (FILE_TYPES.includes(file.type) ? file.type
    : ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' } as Record<string, string>)[ending] ?? file.type) : null;
  try {
    const content = file ? Buffer.from(await file.arrayBuffer()) : null;
    await asUser(s.userId, (q) => q('select add_worker_file($1, $2, $3, $4, $5, $6)', [forWorker, kind, file?.name ?? null, mime, content, expires]));
  } catch (e) {
    return done(t.notSaved((e as Error).message));
  }
  return done(s.role === 'worker' ? t.paperSaved : kind === 'contract' ? 'Contract added. The worker got an Inbox message and is asked to press “I’ve read it”.' : 'Saved.');
}
