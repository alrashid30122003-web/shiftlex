export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getSession, homeFor } from '@/lib/session';

// After logging in or signing up: send everyone to their own page (worker → My week, manager → Schedule,
// general manager → All branches, or the schedule when the group has one restaurant).
export default async function Start() {
  const s = await getSession();
  redirect(s ? homeFor(s) : '/login');
}
