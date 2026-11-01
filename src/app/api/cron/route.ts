import { NextResponse } from 'next/server';
import { asUser } from '@/lib/db';
import { SYSTEM_USER, runEscalation } from '@/lib/cover';

// The escalation job for real use: a scheduler (e.g. Vercel Cron, every 5 minutes) calls this address with
// "Authorization: Bearer <CRON_SECRET>". In the demo the clock buttons on the schedule page run the same job.
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'not allowed' }, { status: 401 });
  }
  const done = await asUser(SYSTEM_USER, (q) => runEscalation(q));
  return NextResponse.json({ done });
}
