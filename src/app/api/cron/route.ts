import { NextResponse } from 'next/server';
import { asUser } from '@/lib/db';
import { SYSTEM_USER } from '@/lib/cover';
import { escalateIfReal, mailIfReal } from '@/lib/ticker';

// The escalation job for hosting without a long-running server (Netlify): a scheduler calls this address every few
// minutes with "Authorization: Bearer <CRON_SECRET>". On an ordinary server (this computer) the timer in
// src/lib/ticker.ts does the same once a minute; in demo mode the clock buttons on the schedule page do.
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'not allowed' }, { status: 401 });
  }
  const done = await asUser(SYSTEM_USER, escalateIfReal);   // null = demo mode: left alone
  const mails = done === null ? null : await asUser(SYSTEM_USER, mailIfReal).catch((e: Error) => [`e-mail step failed: ${e.message}`]);
  return NextResponse.json({ done, mails });
}
