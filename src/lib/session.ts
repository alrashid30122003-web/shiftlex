// Who is logged in, and what are they allowed to see. Used by every page.
// The browser holds only a random token in the `sid` cookie; PostgreSQL turns it into a user (user_for_session).
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { asUser } from '@/lib/db';

export type Role = 'worker' | 'manager' | 'gm';
export type Session = {
  userId: string; role: Role; fullName: string;
  branchId: string | null; branchLetter: string | null; workerId: string | null;
  // the restaurant group this person belongs to (the restaurants that signed up together) and its restaurants, A first
  groupId: string; groupName: string; demoGroup: boolean;
  branches: { letter: string; name: string }[];
  // the login itself: its e-mail address, whether the person still has a one-time password and must choose their own,
  // and whether it is one of the shared logins of the demonstration (their password never changes)
  email: string; mustChange: boolean; demoLogin: boolean;
  lang: 'en' | 'lt';   // the language of the worker's pages, remembered with the login (src/lib/worker-texts.ts)
};
export const SESSION_COOKIE = 'sid';

// After a successful log in or sign up: the browser gets the token in a cookie that scripts cannot read.
export async function startSession(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 14 * 24 * 3600,
  });
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [{ id: userId }] = await asUser(null, (q) => q<{ id: string | null }>('select user_for_session($1) as id', [token]));
  if (!userId) return null;
  return asUser(userId, async (q) => {
    const [p] = await q(
      `select p.role, p.full_name, p.branch_id, p.worker_id, p.lang, b.letter, g.id as group_id, g.name as group_name, g.is_demo
       from profiles p left join branches b on b.id = p.branch_id join groups g on g.id = p.group_id where p.user_id = app_user()`);
    if (!p) return null;
    // the database shows only the restaurants of the person's own group (row-level security)
    const branches = await q<{ letter: string; name: string }>('select letter, name from branches order by letter');
    const [login] = await q<{ email: string; must_change: boolean; demo: boolean }>('select email, must_change, demo from my_login()');
    return { userId, role: p.role, fullName: p.full_name, branchId: p.branch_id, branchLetter: p.letter, workerId: p.worker_id,
      groupId: p.group_id, groupName: p.group_name, demoGroup: p.is_demo, branches,
      email: login.email, mustChange: login.must_change, demoLogin: login.demo, lang: p.lang === 'lt' ? 'lt' : 'en' } as Session;
  });
}

// Redirects to /login when not logged in; to the person's own home when the role is not allowed here.
// Somebody who logged in with a one-time password sees nothing else until they have chosen their own password.
export async function requireRole(...allowed: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) redirect('/login');
  if (s.mustChange) redirect('/password');
  if (!allowed.includes(s.role)) redirect(homeFor(s));
  return s;
}

// Where a person lands: worker → My week, manager → Schedule, general manager → All branches
// (with a single restaurant there is nothing to compare, so straight to its schedule).
export const homeFor = (s: Pick<Session, 'role' | 'branches'>) =>
  s.role === 'worker' ? '/me' : s.role === 'manager' || s.branches.length < 2 ? '/schedule' : '/branches';
export const roleLabel = (s: Session) => (s.role === 'gm' ? 'General manager' : s.role === 'manager' ? `Manager ${s.branchLetter}` : 'Worker');
// The restaurant a general manager sees first. In the demonstration group that is B, where the stories happen.
export const defaultLetter = (s: Session) => (s.demoGroup && s.branches.some((b) => b.letter === 'B') ? 'B' : s.branches[0]?.letter ?? 'A');
// Which branch a page or button works on: a manager always their own; the general manager picks with ?branch=
// (a letter that is not one of the group's restaurants falls back to the first one).
export const branchLetterFor = (s: Session, asked?: string | null) =>
  s.role !== 'gm' ? s.branchLetter! : s.branches.some((b) => b.letter === asked) ? asked! : defaultLetter(s);
