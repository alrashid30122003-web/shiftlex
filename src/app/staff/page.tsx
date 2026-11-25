export const dynamic = 'force-dynamic';

import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { Help } from '@/components/Help';
import { UndoBar } from '@/components/UndoBar';
import { LangSwitch } from '@/components/LangSwitch';
import { getClock } from '@/lib/clock';
import { isoWeek } from '@/lib/dates';
import { type Pattern } from '@/lib/rotation';
import { plain } from '@/lib/words';
import { daysUntil } from '@/lib/worker';
import { texts as workerTexts } from '@/lib/worker-texts';
import { staffTexts } from '@/lib/staff-texts';
import type { Item } from '@/lib/papers';
import { branchChecklists, CHIPS, groupRows, isFilter, loginKind, matches, missingItems, soonItems, summary, weekFacts, type Filter, type Row } from '@/lib/staff';
import { addStation, addWorker, archiveWorker, changePlace, markSodraSent, saveDetails, setHeadcount, setStaffLang, undoArchive } from './actions';
import { AddManagerForm, LoginPanel, type LoginInfo } from './LoginBox';
import { StaffSearch } from './StaffSearch';
import { SectionTabs } from '@/components/SectionTabs';
import { scheduleTexts } from '@/lib/schedule-texts';

const input = 'w-full rounded-lg border border-[#C9D3CE] bg-white px-3 py-2 text-sm';
const label = 'mb-1 block text-xs font-semibold';
const ID = /^[0-9a-f-]{36}$/;
// the list's columns (also the header's): code · name · week · login · documents · permit
const COLS = 'md:grid md:grid-cols-[64px_minmax(0,1fr)_minmax(0,1.35fr)_150px_150px_minmax(0,1fr)] md:items-center md:gap-3';

type Params = { branch?: string; msg?: string; archive?: string; archived?: string; f?: string; q?: string; worker?: string; tab?: string; add?: string };

// Manager: own branch's people and stations. General manager: ?branch=A|B|C.
// The list is read in 5 seconds: a summary line (each part filters the list), search and filter chips, then one line
// per person, grouped by station in pairs. A click on a person opens the side panel (?worker=…&tab=details|login|papers);
// "+ Add worker" opens the same panel with the form (?add=1).
export default async function StaffPage({ searchParams }: { searchParams: Promise<Params> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  const t = staffTexts(s.lang), w8 = workerTexts(s.lang);
  const data = await asUser(s.userId, async (q) => {
    const [branch] = await q('select id, name from branches where letter = $1', [letter]);
    if (!branch) return null;
    const workers = await q(`select id, code, full_name, station_id, station, zone, pattern_id, pattern, pattern_week, phone, citizenship, permit_expires::text as permit_expires, status, seq
                             from v_workers where branch_id = $1 order by seq`, [branch.id]);
    const today = (await getClock(q)).today;
    return {
      branch, workers, today,
      stations: await q<{ id: string; code: string; name: string; headcount: number }>('select id, code, name, headcount from stations where branch_id = $1 order by sort', [branch.id]),
      patterns: await q<Pattern>('select id, name, weeks, days, anchor::text as anchor from patterns where branch_id = $1 and not archived order by created_at, name', [branch.id]),
      // people who left: their last working day, and the notice Sodra must get (2-SD)
      left: await q<{ id: string; last_day: string | null }>("select id, last_day::text as last_day from workers where branch_id = $1 and status = 'archived'", [branch.id]),
      notices: await q<{ id: string; worker_id: string; due: string; done: boolean }>(
        `select distinct on (worker_id) id, worker_id, due::text as due, done_at is not null as done from deadlines
         where branch_id = $1 and kind = '2-SD' order by worker_id, created_at desc`, [branch.id]),
      // who can log in: the workers' logins, and for the general manager also the managers of this restaurant
      logins: await q<{ user_id: string; worker_id: string | null; role: string; full_name: string; email: string; state: LoginInfo['state']; temp_expires: Date | null }>(
        'select user_id, worker_id, role, full_name, email, state, temp_expires from logins_of($1) order by full_name', [branch.id]),
      // everyone's documents checklist (contract, health check, hygiene, first aid, safety briefing, permit)
      checklists: await branchChecklists(q, workers.filter((w) => w.status !== 'archived').map((w) => w.id), today),
    };
  });
  if (!data) return <p className="p-8">Branch not found.</p>;
  const { branch, stations, workers, patterns, today, left, notices, logins, checklists } = data;

  const until = (x: Date | null) => (x ? new Date(x).toLocaleDateString(s.lang === 'lt' ? 'lt-LT' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Vilnius' }) : null);
  const loginInfo = (l: (typeof logins)[number] | undefined): LoginInfo | null => (l ? { userId: l.user_id, email: l.email, state: l.state, until: until(l.temp_expires) } : null);
  const managers = logins.filter((l) => l.role === 'manager');
  const lastDay = (id: string) => left.find((x) => x.id === id)?.last_day ?? null;
  const maxWeeks = Math.max(1, ...patterns.map((p) => p.weeks));
  const active = workers.filter((w) => w.status !== 'archived');
  const archived = workers.filter((w) => w.status === 'archived');
  // short dates for the narrow badges: 20 Feb 2027 / 2027-02-20 (the usual short form in Lithuanian)
  const day = (iso: string) => (s.lang === 'lt' ? iso.slice(0, 10) : w8.dateYear(iso));

  // one row per active person
  const rows: Row[] = active.map((w) => {
    const items = checklists.get(w.id) ?? [];
    const p = patterns.find((x) => x.id === w.pattern_id);
    return {
      id: w.id, code: w.code, full_name: w.full_name, station_id: w.station_id, station: w.station, zone: w.zone, phone: w.phone,
      citizenship: w.citizenship, pattern_id: w.pattern_id, pattern: w.pattern, pattern_week: w.pattern_week ?? 1, seq: w.seq,
      login: loginKind(logins.find((l) => l.worker_id === w.id)?.state),
      items, permit: w.citizenship === 'EU' ? null : items.find((i) => i.kind === 'permit')?.date ?? w.permit_expires ?? null,
      ...weekFacts(p, w.pattern_week ?? 1, today),
    };
  });
  const filter: Filter = isFilter(params.f) ? params.f : 'all';
  const search = (params.q ?? '').slice(0, 60);
  const shown = rows.filter((r) => matches(r, filter, search, today));
  const groups = groupRows(stations, letter, shown).filter((g) => g.rows.length > 0 || (filter === 'all' && !search && g.station));
  const sum = summary(rows, today);
  const count = (f: Filter) => rows.filter((r) => matches(r, f, '', today)).length;

  // addresses: the list keeps its filter and search while a panel or dialog opens over it
  const href = (x: { f?: Filter; q?: string; worker?: string; tab?: string; add?: boolean; archive?: string } = {}) => {
    const p = new URLSearchParams({ branch: letter });
    const f = x.f ?? filter, qq = x.q ?? search;
    if (f !== 'all') p.set('f', f);
    if (qq) p.set('q', qq);
    if (x.worker) p.set('worker', x.worker);
    if (x.tab) p.set('tab', x.tab);
    if (x.add) p.set('add', '1');
    if (x.archive) p.set('archive', x.archive);
    return `/staff?${p}`;
  };
  // hidden fields of a button inside the panel: where to come back to
  const keep = (tab: string, id: string) => (
    <><input type="hidden" name="branch" value={letter} /><input type="hidden" name="panel" value={id} /><input type="hidden" name="tab" value={tab} />
      <input type="hidden" name="f" value={filter} /><input type="hidden" name="q" value={search} /></>
  );

  const weekLabel = (r: Row) => !r.station_id ? t.reserveWeek : !r.pattern ? t.noPattern
    : r.parity ? t.longWeek(r.parity) : patterns.find((x) => x.id === r.pattern_id)?.weeks === 1 ? t.sameEveryWeek(r.pattern) : t.startsWeek(r.pattern, r.pattern_week);
  // the choices of "place in the pattern": "Long week (odd weeks)" when every pattern in question agrees, else "Week 2"
  const placeOption = (patternId: string | null, week: number) => {
    const all = patternId ? patterns.filter((x) => x.id === patternId) : patterns;
    const names = [...new Set(all.map((x) => { const f = weekFacts(x, week, today); return f.parity ? t.longWeek(f.parity) : `${t.colWeek} ${week}`; }))];
    return names.length === 1 ? names[0] : `${t.colWeek} ${week}`;
  };
  const itemNames = (items: Item[]) => items.map((i) => w8.itemName(i.kind)).join(', ');

  const loginIcon: Record<string, { icon: string; cls: string }> = {
    active: { icon: '●', cls: 'text-[#1D6B3E]' }, waiting: { icon: '○', cls: 'text-[#7A4B00]' }, demo: { icon: '◇', cls: 'text-[#4B5A53]' },
    off: { icon: '⊘', cls: 'text-[#8F2414]' }, none: { icon: '–', cls: 'text-[#6B7872]' },
  };
  const docsCell = (r: Row) => {
    const missing = missingItems(r.items), soon = soonItems(r.items);
    if (!missing.length && !soon.length) return <span className="text-[#1D6B3E]">✔ {t.docsOk}</span>;
    const both = missing.length > 0 && soon.length > 0;   // both on one line: the numbers only (the names are in the tooltip)
    return (
      <span className="flex gap-x-2 whitespace-nowrap">
        {missing.length > 0 && <span className="font-semibold text-[#8F2414]" title={`${t.missingTitle}: ${itemNames(missing)}`}>✘ {both ? missing.length : t.docsMissing(missing.length)}</span>}
        {soon.length > 0 && <span className="font-semibold text-[#7A4B00]" title={`${t.docsSoon(soon.length)}: ${itemNames(soon)}`}>⚠ {both ? soon.length : t.docsSoon(soon.length)}</span>}
      </span>
    );
  };
  const permitBadge = (r: Row) => {
    if (r.citizenship === 'EU') return null;
    if (!r.permit) return <span className="rounded-full bg-[#FDECE8] px-2 py-px text-[11px] font-semibold text-[#8F2414]">{t.permitNone}</span>;
    const days = daysUntil(r.permit, today) ?? 0;
    // the renewal window opens 4 months before the permit runs out; under a month it is urgent
    const cls = days < 31 ? 'bg-[#FDECE8] text-[#8F2414]' : days < 122 ? 'bg-[#FFF1D6] text-[#7A4B00]' : 'bg-[#EEF1EF] text-[#4B5A53]';
    return <span className={`whitespace-nowrap rounded-full px-2 py-px text-[11px] font-semibold ${cls}`}>{days < 0 ? t.permitGone(day(r.permit)) : t.permitUntil(day(r.permit))}</span>;
  };
  const statusText = (i: Item) => {
    const due = i.kind === 'health' || i.kind === 'safety';   // these are due, not expiring
    return i.status === 'missing' ? w8.stMissing
      : i.status === 'expired' ? (due ? w8.stOverdue(-(i.days ?? 0)) : w8.stExpired(-(i.days ?? 0)))
      : i.status === 'soon' ? (due ? w8.stDue(i.days ?? 0) : w8.stSoon(i.days ?? 0)) : w8.stValid(i.date ? day(i.date) : null);
  };
  const statusColor = { missing: 'text-[#8F2414]', expired: 'text-[#8F2414]', soon: 'text-[#7A4B00]', valid: 'text-[#1D6B3E]' };

  // what is open over the list: a person's panel, the add panel, or the archive dialog
  const person = ID.test(params.worker ?? '') ? active.find((w) => w.id === params.worker) : undefined;
  const personRow = person ? rows.find((r) => r.id === person.id) : undefined;
  const tab = ['details', 'login', 'papers'].includes(params.tab ?? '') ? params.tab! : 'details';
  const adding = params.add === '1';
  const archiving = active.find((w) => w.id === params.archive);          // ?archive=<id>: the confirmation dialog
  const justArchived = archived.find((w) => w.id === params.archived);    // ?archived=<id>: the green bar with Undo
  const msgOnPage = params.msg && !person && !adding && !archiving;
  const msgBox = (m: string) => <p role="status" className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(m)}</p>;
  const summaryPart = (f: Filter, text: string, n: number, tone: string) => (
    <a href={href({ f, q: '' })} aria-current={filter === f ? 'true' : undefined}
      className={`rounded-md px-1.5 py-0.5 hover:underline ${filter === f ? 'bg-[#15201B] text-white' : n > 0 ? tone : 'text-[#4B5A53]'}`}>{text}</a>
  );
  const dot = <span aria-hidden="true" className="text-[#9AA8A1]">·</span>;

  return (
    <>
      <Header session={s} current="/staff" />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-8">
        <SectionTabs current="staff" tabs={[{ key: 'staff', href: `/staff?branch=${letter}`, label: scheduleTexts(s.lang).tabStaff }, { key: 'patterns', href: `/patterns?branch=${letter}`, label: scheduleTexts(s.lang).tabPatterns }]} />
        <div className="text-[13px] font-medium text-[#4B5A53]">{t.codesLine(branch.name)}</div>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="flex items-center text-[28px] font-bold leading-tight tracking-tight">{t.title}<Help topic="staff" /></h1>
          <div className="ml-auto flex items-center gap-3">
            <LangSwitch lang={s.lang} back={letter} label={t.langLabel} act={setStaffLang} className="" />
            <a href={href({ add: true })} className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#095A4F]">{t.addWorker}</a>
          </div>
        </div>
        {s.role === 'gm' && s.branches.length > 1 && (
          <div className="mb-4 flex w-fit gap-1.5 rounded-lg bg-[#EEF1EF] p-1">
            {s.branches.map(({ letter: l }) => <a key={l} href={`/staff?branch=${l}`} className={`rounded-md px-4 py-2 text-sm font-semibold ${l === letter ? 'bg-[#15201B] text-white' : ''}`}>{t.branchTab(l)}</a>)}
          </div>
        )}
        {msgOnPage && msgBox(params.msg!)}
        {justArchived && <UndoBar key={justArchived.id} branch={letter} undo={undoArchive.bind(null, justArchived.id)} undoLabel={t.undo} closeLabel={t.closeMessage}
          text={t.archivedBar(justArchived.full_name, lastDay(justArchived.id) ? w8.dayLong(lastDay(justArchived.id)!) : null)} />}

        {/* the summary line: each part filters the list */}
        <p className="mb-3 flex flex-wrap items-center gap-x-1 gap-y-1 text-[15px] font-semibold">
          {summaryPart('all', t.active(sum.active), sum.active, 'text-[#15201B]')}{dot}
          {summaryPart('nologin', t.notLoggedIn(sum.notLoggedIn), sum.notLoggedIn, 'text-[#7A4B00]')}{dot}
          {summaryPart('expiring', t.expiring(sum.expiring), sum.expiring, 'text-[#7A4B00]')}{dot}
          <span title={t.missingTitle}>{summaryPart('missing', t.missing(sum.missing), sum.missing, 'text-[#8F2414]')}</span>
        </p>

        {/* search and filter chips */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <StaffSearch key={`${filter}|${search}`} branch={letter} filter={filter} value={search} label={t.search} hint={t.searchHint} />
          <nav aria-label={t.filters} className="flex flex-wrap gap-1.5">
            {CHIPS.map((f) => (
              <a key={f} href={href({ f })} aria-current={filter === f ? 'true' : undefined}
                className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${filter === f ? 'border-[#15201B] bg-[#15201B] text-white' : 'border-[#C9D3CE] bg-white text-[#15201B] hover:border-[#0B6B5E]'}`}>
                {t.chip[f]}{f !== 'all' && <span className={`ml-1.5 text-xs ${filter === f ? 'text-white/80' : 'text-[#6B7872]'}`}>{count(f)}</span>}
              </a>
            ))}
          </nav>
        </div>
        {(filter !== 'all' || search) && (
          <p className="mb-3 text-sm text-[#4B5A53]">
            {t.showing([filter !== 'all' ? t.chip[filter] : null, search ? `“${search}”` : null].filter(Boolean).join(' · '), shown.length)} · <a href={href({ f: 'all', q: '' })} className="font-semibold text-[#0B6B5E] hover:underline">{t.clear}</a>
          </p>
        )}
        {patterns.some((p) => weekFacts(p, 1, today).parity) && <p className="mb-2 text-xs text-[#4B5A53]">{t.weekNote(isoWeek(today), isoWeek(today) % 2 === 0)}</p>}

        {/* the list: full width, one line per person, grouped by station */}
        <div className="rounded-xl border border-[#DCE3DF] bg-white">
          <div className={`hidden border-b border-[#EEF1EF] px-4 py-2.5 text-xs font-semibold text-[#4B5A53] ${COLS}`} aria-hidden="true">
            <span>{t.colCode}</span><span>{t.colName}</span><span>{t.colWeek}</span><span>{t.colLogin}</span><span>{t.colDocs}</span><span>{t.colPermit}</span>
          </div>
          {groups.map((g) => (
            <section key={g.station?.id ?? 'reserve'} aria-label={g.station?.name ?? t.reserve}>
              <h2 className="flex items-baseline gap-2 border-b border-[#EEF1EF] bg-[#F7F9F8] px-4 py-1.5 text-[13px] font-bold">
                {g.station ? <>{g.station.name} <span className="font-mono text-xs font-medium text-[#4B5A53]">{g.station.zone}</span></> : t.reserve}
                <span className="text-xs font-medium text-[#6B7872]">{t.people(g.rows.length)}</span>
              </h2>
              {g.rows.length === 0 && <p className="border-b border-[#F3F5F4] px-4 py-2 text-sm text-[#6B7872]">{t.emptyStation}</p>}
              <ul>
                {g.rows.map((r) => (
                  <li key={r.id}>
                    <a href={href({ worker: r.id })} aria-label={t.open(r.full_name)}
                      className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#F3F5F4] px-4 py-2 text-sm hover:bg-[#F4F8F6] ${COLS} ${person?.id === r.id ? 'bg-[#E2F2EE]' : ''}`}>
                      <span className="font-mono text-xs font-semibold">{r.code}</span>
                      <span className="truncate font-semibold">{r.full_name}</span>
                      <span className="truncate text-[13px] text-[#4B5A53]" title={weekLabel(r)}>{weekLabel(r)}</span>
                      <span className={`whitespace-nowrap text-[13px] ${loginIcon[r.login].cls}`}>{loginIcon[r.login].icon} {t.login[r.login]}</span>
                      <span className="text-[13px]">{docsCell(r)}</span>
                      <span>{permitBadge(r)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {rows.length === 0 && <p className="px-4 py-6 text-center text-[#4B5A53]">{t.noWorkers}</p>}
          {rows.length > 0 && shown.length === 0 && <p className="px-4 py-6 text-center text-[#4B5A53]">{t.nobodyFound}</p>}

          <details className="group border-t border-[#EEF1EF] px-4 py-3 text-sm">
            <summary className="cursor-pointer list-none font-semibold text-[#0B6B5E] [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">{t.showArchived(archived.length)}</span><span className="hidden group-open:inline">{t.hideArchived(archived.length)}</span>
            </summary>
            {archived.length === 0 && <p className="mt-2 text-[#4B5A53]">{t.noArchived}</p>}
            <ul className="mt-1 divide-y divide-[#EEF1EF]">
              {archived.map((w) => {
                const notice = notices.find((n) => n.worker_id === w.id), last = lastDay(w.id);
                return (
                  <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[#4B5A53]">
                    <span><span className="font-mono text-xs font-semibold">{w.code}</span> <b className="text-[#15201B]">{w.full_name}</b>{last ? <> · {t.lastDay(w8.dayLong(last))}</> : ''}</span>
                    {notice && (notice.done
                      ? <span className="text-xs text-[#1D6B3E]">{t.sodraDone}</span>
                      : <form action={markSodraSent.bind(null, notice.id)} className="flex flex-wrap items-center gap-2 text-xs">
                          <input type="hidden" name="branch" value={letter} />
                          <span className="text-[#7A4B00]">{t.sodraDue(w8.day(notice.due))}</span>
                          <button className="rounded-md border border-[#C9D3CE] bg-white px-2 py-0.5 font-semibold hover:border-[#0B6B5E]">{t.markSent}</button>
                        </form>)}
                  </li>
                );
              })}
            </ul>
          </details>
        </div>

        {/* stations, and for the general manager the manager of this restaurant */}
        <div className={`mt-5 grid gap-5 ${s.role === 'gm' ? 'lg:grid-cols-2' : 'lg:grid-cols-[minmax(0,560px)]'}`}>
          <div id="stations" className="scroll-mt-4 rounded-xl border border-[#DCE3DF] bg-white p-4">
            <h2 className="mb-2 font-bold">{t.stations}</h2>
            <ul className="mb-3 text-sm">
              {stations.map((st) => (
                <li key={st.id} className="flex items-center justify-between gap-2 py-0.5">
                  <span>{st.name} <span className="font-mono text-xs text-[#4B5A53]">{letter}-{st.code}</span></span>
                  <form action={setHeadcount.bind(null, st.id)} className="flex items-center gap-1 text-xs text-[#4B5A53]">
                    <input type="hidden" name="branch" value={letter} />
                    <input name="headcount" type="number" min={1} max={50} defaultValue={st.headcount} aria-label={t.perDay(st.name)} className="w-12 rounded-md border border-[#C9D3CE] px-1 py-0.5 text-right" />
                    <span>{t.aDay}</span>
                    <button className="rounded-md border border-[#C9D3CE] px-1.5 py-0.5 font-semibold hover:border-[#0B6B5E]">{t.save}</button>
                  </form>
                </li>
              ))}
              {stations.length === 0 && <li className="text-[#4B5A53]">{t.noStations}</li>}
            </ul>
            <form action={addStation} className="flex gap-2">
              <input type="hidden" name="branch" value={letter} />
              <input name="code" aria-label={t.stationCode} maxLength={2} required placeholder="PZ" className={`${input} w-16 uppercase`} />
              <input name="name" aria-label={t.stationName} required placeholder={t.stationName} className={input} />
              <button className="rounded-lg border border-[#0B6B5E] px-3 text-sm font-semibold text-[#0B6B5E]">{t.add}</button>
            </form>
          </div>

          {s.role === 'gm' && (
            <div className="rounded-xl border border-[#DCE3DF] bg-white p-4">
              <h2 className="font-bold">{t.managerTitle}</h2>
              <p className="mt-1 text-xs text-[#4B5A53]">{t.managerText}</p>
              <ul className="mt-2 divide-y divide-[#EEF1EF]">
                {managers.map((m) => (
                  <li key={m.user_id} className="py-3"><div className="mb-1 font-semibold">{m.full_name}</div><LoginPanel lang={s.lang} name={m.full_name} login={loginInfo(m)} /></li>
                ))}
                {managers.length === 0 && <li className="py-1 text-sm text-[#4B5A53]">{t.noManager}</li>}
              </ul>
              <details>
                <summary className="cursor-pointer text-sm font-semibold text-[#0B6B5E]">{t.addManager}</summary>
                <AddManagerForm branch={letter} lang={s.lang} />
              </details>
            </div>
          )}
        </div>

        {/* the side panel: one person (Details · Login · Papers, Archive at the bottom) or the form for a new one */}
        {(person || adding) && !archiving && (
          <div className="fixed inset-0 z-30" role="dialog" aria-modal="true" aria-labelledby="panel-title">
            <a href={href()} aria-label={t.close} className="absolute inset-0 bg-[#15201B]/30" />
            <aside className="absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col overflow-y-auto bg-white shadow-xl">
              <div className="flex items-start gap-3 border-b border-[#EEF1EF] px-5 pb-3 pt-4">
                <div className="min-w-0">
                  {person && personRow ? <>
                    <h2 id="panel-title" className="text-xl font-bold leading-tight">{person.full_name} <span className="font-mono text-sm font-medium text-[#4B5A53]">{person.code}</span></h2>
                    <p className="mt-0.5 text-sm text-[#4B5A53]">{person.station ? `${person.station} ${person.zone} · ` : ''}{weekLabel(personRow)}</p>
                  </> : <h2 id="panel-title" className="text-xl font-bold leading-tight">{t.addTitle}</h2>}
                </div>
                <a href={href()} aria-label={t.close} title={t.close} className="ml-auto rounded px-2 text-2xl leading-none text-[#4B5A53] hover:bg-[#EEF1EF]">×</a>
              </div>
              {person && (
                <nav className="flex gap-1 border-b border-[#EEF1EF] px-5" aria-label={person.full_name}>
                  {(['details', 'login', 'papers'] as const).map((x) => (
                    <a key={x} href={href({ worker: person.id, tab: x })} aria-current={tab === x ? 'page' : undefined}
                      className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === x ? 'border-[#0B6B5E] text-[#0B6B5E]' : 'border-transparent text-[#4B5A53] hover:text-[#15201B]'}`}>
                      {t.tabs[x]}
                    </a>
                  ))}
                </nav>
              )}
              <div className="flex-1 px-5 py-4">
                {params.msg && msgBox(params.msg)}

                {person && personRow && tab === 'details' && (
                  <div className="space-y-5 text-sm">
                    <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2">
                      <dt className="text-[#4B5A53]">{t.phone}</dt>
                      <dd>{person.phone
                        ? <a href={`tel:${person.phone.replace(/[^\d+]/g, '')}`} className="font-semibold text-[#0B6B5E] hover:underline" aria-label={t.call(person.phone)}>{person.phone}</a>
                        : <span className="text-[#6B7872]">{t.noPhone}</span>}</dd>
                      <dt className="text-[#4B5A53]">{t.citizenship}</dt>
                      <dd className="flex flex-wrap items-center gap-2">{person.citizenship === 'EU' ? t.eu : t.nonEu} {permitBadge(personRow)}</dd>
                    </dl>
                    <details className="rounded-lg border border-[#EEF1EF] px-3 py-2">
                      <summary className="cursor-pointer font-semibold text-[#0B6B5E]">{t.editDetails}</summary>
                      <form action={saveDetails} className="mt-2">
                        {keep('details', person.id)}<input type="hidden" name="id" value={person.id} />
                        <label htmlFor="d_phone" className={label}>{t.phoneForSms}</label>
                        <input id="d_phone" name="phone" defaultValue={person.phone ?? ''} className={`${input} mb-3`} placeholder="+370 6…" />
                        <label htmlFor="d_citizenship" className={label}>{t.citizenship}</label>
                        <select id="d_citizenship" name="citizenship" defaultValue={person.citizenship === 'EU' ? 'EU' : 'NONEU'} className={`${input} mb-3`}>
                          <option value="EU">{t.eu}</option><option value="NONEU">{t.nonEu}</option>
                        </select>
                        <label htmlFor="d_permit" className={label}>{t.permitNonEuOnly}</label>
                        <input id="d_permit" name="permit_expires" type="date" defaultValue={person.permit_expires ?? ''} className={`${input} mb-3`} />
                        <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{t.save}</button>
                      </form>
                    </details>
                    <form action={changePlace} className="rounded-lg border border-[#EEF1EF] p-3">
                      {keep('details', person.id)}<input type="hidden" name="id" value={person.id} />
                      <h3 className="mb-2 font-semibold">{t.stationPattern}</h3>
                      <label htmlFor="p_station" className={label}>{t.station}</label>
                      <select id="p_station" name="station_id" defaultValue={person.station_id ?? ''} className={`${input} mb-3`}>
                        <option value="">{t.noStation}</option>
                        {stations.map((st) => <option key={st.id} value={st.id}>{st.name} ({letter}-{st.code})</option>)}
                      </select>
                      <label htmlFor="p_pattern" className={label}>{t.pattern}</label>
                      <select id="p_pattern" name="pattern_id" defaultValue={person.pattern_id ?? ''} className={`${input} mb-3`}>
                        <option value="">{t.noPatternOption}</option>
                        {patterns.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                      <label htmlFor="p_week" className={label}>{t.placeInPattern}</label>
                      <select id="p_week" name="pattern_week" defaultValue={person.pattern_week ?? 1} className={`${input} mb-2`}>
                        {Array.from({ length: maxWeeks }, (_, i) => <option key={i} value={i + 1}>{placeOption(person.pattern_id, i + 1)}</option>)}
                      </select>
                      <p className="mb-3 text-xs text-[#4B5A53]">{t.placeHint}</p>
                      <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{t.save}</button>
                    </form>
                    <p className="text-xs text-[#6B7872]">{t.codeNote(person.code)}</p>
                  </div>
                )}

                {person && tab === 'login' && (
                  <LoginPanel key={person.id} lang={s.lang} name={person.full_name} workerId={person.id} login={loginInfo(logins.find((l) => l.worker_id === person.id))} />
                )}

                {person && personRow && tab === 'papers' && (
                  <div className="text-sm">
                    <p className="mb-3 text-[#4B5A53]">{t.papersIntro}</p>
                    <ul className="divide-y divide-[#EEF1EF] rounded-lg border border-[#EEF1EF]">
                      {personRow.items.map((i) => (
                        <li key={i.kind} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2">
                          <span className="font-semibold">{w8.itemName(i.kind)}</span>
                          <span className={`text-[13px] font-semibold ${statusColor[i.status]}`}>{statusText(i)}</span>
                        </li>
                      ))}
                    </ul>
                    <a href={`/staff/papers?worker=${person.id}`} className="mt-4 inline-block rounded-lg border border-[#0B6B5E] px-4 py-2 font-semibold text-[#0B6B5E] hover:bg-[#E2F2EE]">{t.openPapers} →</a>
                  </div>
                )}

                {adding && !person && (
                  <form action={addWorker}>
                    <input type="hidden" name="branch" value={letter} /><input type="hidden" name="f" value={filter} /><input type="hidden" name="q" value={search} />
                    <label htmlFor="full_name" className={label}>{t.fullName}</label>
                    <input id="full_name" name="full_name" required autoFocus className={`${input} mb-3`} placeholder={t.fullNameHint} />
                    <label htmlFor="station_id" className={label}>{t.station}</label>
                    <select id="station_id" name="station_id" className={`${input} mb-3`} defaultValue="">
                      <option value="">{t.noStation}</option>
                      {stations.map((st) => <option key={st.id} value={st.id}>{st.name} ({letter}-{st.code})</option>)}
                    </select>
                    <label htmlFor="pattern_id" className={label}>{t.pattern} (<a href={`/patterns?branch=${letter}`} className="text-[#0B6B5E] underline">{t.drawPattern}</a>)</label>
                    <select id="pattern_id" name="pattern_id" className={`${input} mb-3`} defaultValue={patterns[0]?.id ?? ''}>
                      <option value="">{t.noPatternOption}</option>
                      {patterns.map((p) => <option key={p.id} value={p.id}>{p.name} ({t.weeksShort(p.weeks)})</option>)}
                    </select>
                    <label htmlFor="pattern_week" className={label}>{t.placeInPattern}</label>
                    <select id="pattern_week" name="pattern_week" className={`${input} mb-3`} defaultValue="1">
                      {Array.from({ length: maxWeeks }, (_, i) => <option key={i} value={i + 1}>{placeOption(null, i + 1)}</option>)}
                    </select>
                    <label htmlFor="phone" className={label}>{t.phoneForSms}</label>
                    <input id="phone" name="phone" className={`${input} mb-3`} placeholder="+370 6…" />
                    <label htmlFor="citizenship" className={label}>{t.citizenship}</label>
                    <select id="citizenship" name="citizenship" className={`${input} mb-3`} defaultValue="EU"><option value="EU">{t.eu}</option><option value="NONEU">{t.nonEu}</option></select>
                    <label htmlFor="permit_expires" className={label}>{t.permitNonEuOnly}</label>
                    <input id="permit_expires" name="permit_expires" type="date" className={`${input} mb-4`} />
                    <button className="w-full rounded-lg bg-[#0B6B5E] py-2.5 text-sm font-semibold text-white">{t.addButton}</button>
                  </form>
                )}
              </div>
              {person && (
                <div className="border-t border-[#EEF1EF] px-5 py-4">
                  <a href={href({ archive: person.id })} className="inline-block rounded-lg border border-[#E8B4A8] px-4 py-2 text-sm font-semibold text-[#8F2414] hover:bg-[#FDF3F0]">{t.archive}…</a>
                  <p className="mt-1 text-xs text-[#4B5A53]">{t.archiveHint}</p>
                </div>
              )}
            </aside>
          </div>
        )}

        {/* the archive dialog (from the panel's Archive button); Cancel goes back to the panel */}
        {archiving && (
          <div className="fixed inset-0 z-40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="archive-title">
            <a href={href({ worker: archiving.id })} aria-label={t.cancel} className="absolute inset-0 bg-[#15201B]/40" />
            <form action={archiveWorker} className="relative w-full max-w-[480px] rounded-xl border border-[#DCE3DF] bg-white p-5 shadow-xl">
              <input type="hidden" name="branch" value={letter} /><input type="hidden" name="id" value={archiving.id} />
              <h2 id="archive-title" className="text-lg font-bold">{t.archiveTitle(archiving.full_name)} <span className="font-mono text-sm font-medium text-[#4B5A53]">{archiving.code}</span>?</h2>
              <p className="mt-1 text-sm text-[#4B5A53]">{t.archiveText}</p>
              {params.msg && <p className="mt-3 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] px-3 py-2 text-sm text-[#8F2414]">{plain(params.msg)}</p>}
              <label htmlFor="last_day" className="mb-1 mt-4 block text-xs font-semibold">{t.lastWorkingDay}</label>
              <input id="last_day" name="last_day" type="date" required defaultValue={today} min={today} className={input} />
              <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm">
                <li>{t.archiveShifts(archiving.station)}</li>
                <li>{t.archiveSodra}</li>
                <li>{t.archiveKept(archiving.code)}</li>
              </ul>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <a href={href({ worker: archiving.id })} className="rounded-lg border border-[#C9D3CE] bg-white px-4 py-2 text-sm font-semibold">{t.cancel}</a>
                <button className="rounded-lg bg-[#C2412C] px-4 py-2 text-sm font-semibold text-white">{t.yesArchive(archiving.full_name)}</button>
              </div>
            </form>
          </div>
        )}
      </main>
    </>
  );
}
