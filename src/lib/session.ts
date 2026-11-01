// Who is logged in, and what are they allowed to see. Used by every page.
// The browser holds only a random token in the `sid` cookie; PostgreSQL turns it into a user (user_for_session).
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { asUser } from '@/lib/db';

export type Role = 'worker' | 'manager' | 'gm';
export type Session = {
  userId: string; role: Role; fullName: string;
  branchId: string | null; branchLetter: string | null; workerId: string | null;
};
export const SESSION_COOKIE = 'sid';

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [{ id: userId }] = await asUser(null, (q) => q<{ id: string | null }>('select user_for_session($1) as id', [token]));
  if (!userId) return null;
  const [p] = await asUser(userId, (q) => q(
    `select p.role, p.full_name, p.branch_id, p.worker_id, b.letter
     from profiles p left join branches b on b.id = p.branch_id where p.user_id = app_user()`));
  if (!p) return null;
  return { userId, role: p.role, fullName: p.full_name, branchId: p.branch_id, branchLetter: p.letter, workerId: p.worker_id };
}

// Redirects to /login when not logged in; to the role's home when the role is not allowed here.
export async function requireRole(...allowed: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) redirect('/login');
  if (!allowed.includes(s.role)) redirect(homeFor(s.role));
  return s;
}

export const homeFor = (role: Role) => (role === 'worker' ? '/me' : role === 'manager' ? '/schedule' : '/branches');
export const roleLabel = (s: Session) => (s.role === 'gm' ? 'General manager' : s.role === 'manager' ? `Manager ${s.branchLetter}` : 'Worker');
// Which branch a page or button works on: a manager always their own; the general manager picks with ?branch= (default B).
export const branchLetterFor = (s: Session, asked?: string | null) => (s.role === 'gm' ? (asked || 'B') : s.branchLetter!);
