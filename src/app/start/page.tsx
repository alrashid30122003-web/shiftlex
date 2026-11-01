export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getSession, homeFor } from '@/lib/session';

// After logging in: send everyone to their own page (worker → My week, manager → Schedule, GM → All branches).
export default async function Start() {
  const s = await getSession();
  redirect(s ? homeFor(s.role) : '/login');
}
