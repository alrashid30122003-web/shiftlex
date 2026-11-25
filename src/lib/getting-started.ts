// The "Getting started" checklist on the manager's Schedule page. Nothing is stored about the ticks: each item is
// done when the restaurant's data says so. The list disappears when every item is done, or when the manager presses
// "Hide this list" (profiles.getting_started_hidden).
import type { ScheduleTexts } from './schedule-texts';

export type GsFacts = {
  stations: number; workers: number;
  withoutLogin: number;     // active workers with no login at all (an own one or one of the demonstration)
  patterns: number;         // work patterns of the restaurant: "Make next week" needs one first
  nextWeek: number;         // its week number
  nextPlanned: boolean;     // next week has shifts
  nextSent: boolean;        // next week was sent to workers
  demo: boolean;            // the demonstration group: the sick-report try-out is offered
  sickTried: boolean;       // somebody of this restaurant has been reported sick (a replacement was looked for)
};
export type GsLinks = { stations: string; staff: string; invite: string; patterns: string; week: string; sick: string };
export type GsItem = { key: string; label: string; hint: string; done: boolean; href: string };

export function gettingStarted(f: GsFacts, links: GsLinks, t: ScheduleTexts): GsItem[] {
  const items: GsItem[] = [
    { key: 'stations', label: t.gsItems.stations, hint: t.gsStations(f.stations), done: f.stations > 0, href: links.stations },
    { key: 'staff', label: t.gsItems.staff, hint: t.gsStaff(f.workers), done: f.workers > 0, href: links.staff },
    { key: 'invite', label: t.gsItems.invite, hint: t.gsInvite(f.workers, f.withoutLogin), done: f.workers > 0 && f.withoutLogin === 0, href: links.invite },
    { key: 'week', label: t.gsItems.week, hint: t.gsWeek(f.nextWeek, f.patterns === 0), done: f.nextPlanned, href: f.patterns === 0 ? links.patterns : links.week },
    { key: 'send', label: t.gsItems.send, hint: t.gsSend(f.nextWeek), done: f.nextSent, href: links.week },
  ];
  if (f.demo) items.push({ key: 'sick', label: t.gsItems.sick, hint: t.gsSick, done: f.sickTried, href: links.sick });
  return items;
}
