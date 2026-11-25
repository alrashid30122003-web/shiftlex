'use server';
// The buttons of the Inbox. A worker's message has exactly one action; it is done here, the time is saved
// (act_on_notice) and the message counts as read. Every function finds the person from the login itself.
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { answerOfferFor } from '@/lib/offer-answer';
import { checkSwap } from '@/lib/requests';
import { isLang, texts } from '@/lib/worker-texts';

const at = (id: number, msg?: string) => redirect(`/inbox${msg ? `?msg=${encodeURIComponent(msg)}` : ''}#n-${id}`);

export async function markAllRead() {
  const s = await requireRole('worker', 'manager', 'gm');
  await asUser(s.userId, (q) => q('update notifications set read_at = app_now() where read_at is null and (to_user = app_user() or to_worker = my_worker())'));
  redirect('/inbox');
}

// Acknowledged / See my week / Upload new one / OK.
export async function actOnNotice(id: number, action: 'acknowledged' | 'week' | 'upload' | 'ok') {
  const s = await requireRole('worker', 'manager', 'gm');
  let msg: string | undefined;
  try {
    await asUser(s.userId, (q) => q('select act_on_notice($1, $2)', [id, action]));
  } catch (e) {
    msg = (e as Error).message;
  }
  if (!msg && action === 'week') redirect('/me');
  if (!msg && action === 'upload') redirect('/papers#documents');
  at(id, msg);
}

// Accept / Decline a shift offer right in the message (the same checks as on My week).
export async function answerOfferInInbox(id: number, offerId: string, accept: boolean) {
  const s = await requireRole('worker');
  const { msg, result } = await answerOfferFor(s, offerId, accept);
  if (result === 'accepted' || result === 'declined') await asUser(s.userId, (q) => q('select act_on_notice($1, $2)', [id, result]));
  at(id, msg);
}

// Accept / Decline a colleague's question to swap shifts (then the rules are checked and the manager decides).
export async function answerSwapInInbox(id: number, swapId: string, yes: boolean) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  let msg: string;
  try {
    const [{ r }] = await asUser(s.userId, async (q) => {
      const out = await q<{ r: string }>('select answer_swap_colleague($1, $2) as r', [swapId, yes]);
      await q('select act_on_notice($1, $2)', [id, yes ? 'accepted' : 'declined']);
      return out;
    });
    msg = r === 'declined' ? t.swapDeclined : (await checkSwap(swapId)) === 'waiting' ? t.swapAccepted : t.swapBroken;
  } catch (e) {
    msg = t.notSaved((e as Error).message);
  }
  at(id, msg);
}

// "How we reach you": text messages on/off, e-mail on/off, and the language.
export async function saveReach(form: FormData) {
  const s = await requireRole('worker');
  const lang = String(form.get('lang') ?? '');
  await asUser(s.userId, async (q) => {
    await q('select set_my_reach($1, $2)', [form.get('sms') === 'on', form.get('email') === 'on']);
    if (isLang(lang)) await q('select set_my_lang($1)', [lang]);
  });
  redirect('/inbox/reach?saved=1');
}
