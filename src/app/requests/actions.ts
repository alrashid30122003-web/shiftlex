'use server';
// The worker's buttons on the Requests page for swapping a shift, days I can't work, and a certificate or a change of
// personal data. (Holiday and leave early / come late are in src/app/me/actions.ts.) Every change happens inside the
// database, which checks that the shift, the colleague or the request really belongs to this worker.
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { checkSwap } from '@/lib/requests';
import { requestError, texts } from '@/lib/worker-texts';

const back = (msg: string, hash = '#mine') => redirect(`/requests?msg=${encodeURIComponent(msg)}${hash}`);
const day = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);

// Ask a colleague to swap: my shift for one of theirs. The colleague is asked first.
export async function sendSwap(form: FormData) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  let msg: string;
  try {
    const [{ colleague, manager }] = await asUser(s.userId, (q) => q<{ colleague: string; manager: string }>(
      'select request_swap($1, $2) as colleague, my_manager() as manager', [String(form.get('mine') ?? ''), String(form.get('theirs') ?? '')]));
    msg = t.sentSwap(colleague, manager);
  } catch (e) {
    msg = t.notSent(requestError(t, (e as Error).message));
  }
  back(msg);
}

// The colleague answers a swap. Yes: the work-time rules are checked at once for both, then the manager is asked.
export async function answerIncomingSwap(requestId: string, yes: boolean) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  let msg: string;
  try {
    const [{ r }] = await asUser(s.userId, (q) => q<{ r: string }>('select answer_swap_colleague($1, $2) as r', [requestId, yes]));
    if (r === 'declined') msg = t.swapDeclined;
    else {
      const result = await checkSwap(requestId);
      msg = result === 'waiting' ? t.swapAccepted : t.swapBroken;
    }
  } catch (e) {
    msg = t.notSaved((e as Error).message);
  }
  back(msg);
}

// Days I can't work (and whether I'd like extra shifts on other days).
export async function sendDays(form: FormData) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  let msg: string;
  try {
    const [{ m }] = await asUser(s.userId, (q) => q<{ m: string }>('select request_unavailable($1, $2, $3, $4) as m',
      [day(form.get('from')), day(form.get('to')), String(form.get('reason') ?? ''), form.get('extra') === 'on']));
    msg = t.sentTo(m);
  } catch (e) {
    msg = t.notSent(requestError(t, (e as Error).message));
  }
  back(msg);
}

// A work certificate, or a new phone number / bank account / address (saved when the manager confirms).
export async function sendData(form: FormData) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const kind = String(form.get('kind') ?? '');
  let msg: string;
  try {
    const [{ m }] = await asUser(s.userId, (q) => q<{ m: string }>('select request_data($1, $2, $3) as m',
      [kind, String(form.get(`value_${kind}`) ?? ''), String(form.get('note') ?? '')]));
    msg = t.sentTo(m);
  } catch (e) {
    msg = t.notSent(requestError(t, (e as Error).message));
  }
  back(msg);
}
