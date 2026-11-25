'use server';
// The login buttons on the staff page: make a login for a worker or a manager, give a new one-time password,
// change the e-mail address, switch a login off or on. PostgreSQL decides who may do it (functions create_login, create_manager_login,
// reset_login, change_login_email, set_login_active) and the website never sees a stored password.
import { refresh } from 'next/cache';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { staffTexts } from '@/lib/staff-texts';

// What the manager sees once, to pass on to the person: the address, the one-time password and until when it works.
export type LoginSecret = { name: string; email: string; password: string; until: string };
export type LoginState = { error?: string; note?: string; secret?: LoginSecret };
type Card = { o_name: string; o_email: string; o_password: string; o_until: Date };

const day = (t: Date, lang: string) => new Date(t).toLocaleDateString(lang === 'lt' ? 'lt-LT' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Vilnius' });

export async function loginAction(_before: LoginState, form: FormData): Promise<LoginState> {
  const s = await requireRole('manager', 'gm');
  const t = staffTexts(s.lang);
  const text = (k: string) => String(form.get(k) ?? '').trim();
  const op = text('op');
  let state: LoginState;
  try {
    state = await asUser(s.userId, async (q) => {
      const secret = ([c]: Card[]): LoginState => ({ secret: { name: c.o_name, email: c.o_email, password: c.o_password, until: day(c.o_until, s.lang) } });
      if (op === 'create') return secret(await q<Card>('select * from create_login($1, $2)', [text('worker'), text('email')]));
      if (op === 'reset') return secret(await q<Card>('select * from reset_login($1)', [text('user')]));
      if (op === 'email') return secret(await q<Card>('select * from change_login_email($1, $2)', [text('user'), text('email')]));
      if (op === 'manager') {
        // the database shows only the restaurants of the person's own group, so a foreign letter finds nothing
        const [branch] = await q<{ id: string }>('select id from branches where letter = $1', [text('branch')]);
        if (!branch) return { error: t.branchNotFound };
        return secret(await q<Card>('select * from create_manager_login($1, $2, $3)', [branch.id, text('name'), text('email')]));
      }
      if (op === 'off' || op === 'on') {
        await q('select set_login_active($1, $2)', [text('user'), op === 'on']);
        return { note: op === 'on' ? t.switchedOn : t.switchedOff };
      }
      return { error: t.unknownButton };
    });
  } catch (e) {
    // SL001 = a sentence for the manager; an id that is not an id (22P02) can only come from a changed page
    const err = e as { code?: string; message: string };
    state = { error: err.code === 'SL001' ? err.message : t.notSaved };
  }
  refresh();   // the list behind the box shows the new state
  return state;
}
