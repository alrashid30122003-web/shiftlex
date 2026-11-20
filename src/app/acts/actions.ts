'use server';
// "Confirm" on an hours act. PostgreSQL decides whether this person may confirm for that restaurant (function
// confirm_act) and keeps the time and the name.
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';

// side: 'from' = the restaurant that lent the people, 'to' = the restaurant that received the hours.
// backTo: the page the button is on (Month end or All branches); the answer is shown there.
export async function confirmAct(actId: string, side: 'from' | 'to', backTo: string) {
  const s = await requireRole('manager', 'gm');
  let msg: string;
  try {
    const [{ now }] = await asUser(s.userId, (q) => q<{ now: string }>('select confirm_act($1, $2) as now', [actId, side]));
    msg = now === 'confirmed by both' ? 'Confirmed. Both restaurants have now confirmed this act.' : `Confirmed. The act is now ${now}.`;
  } catch (e) {
    const err = e as { code?: string; message: string };
    msg = err.code === 'SL001' ? err.message : 'Not confirmed. Please try again.';
  }
  const page = backTo.startsWith('/month') || backTo.startsWith('/branches') ? backTo : '/branches';
  const [path, hash] = page.split('#');
  redirect(`${path}${path.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}${hash ? `#${hash}` : ''}`);
}
