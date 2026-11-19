'use client';
// "Go to week …": a list of weeks to jump to, so nobody has to press "next" many times to reach a week that is far
// away. Grouped by month; choosing a week opens it. The page gives the weeks (with their links) ready-made.
export type WeekChoice = { monday: string; label: string; month: string; href: string };

export function WeekJump({ current, weeks }: { current: string; weeks: WeekChoice[] }) {
  const months = [...new Set(weeks.map((w) => w.month))];
  return (
    <label className="flex items-center gap-1.5 text-sm font-semibold">
      <span className="sr-only">Go to a week</span>
      <select value={current} aria-label="Go to a week"
        onChange={(e) => { const to = weeks.find((w) => w.monday === e.target.value); if (to) window.location.assign(to.href); }}
        className="max-w-[230px] cursor-pointer rounded-lg border border-[#DCE3DF] bg-white px-3 py-2 text-sm font-semibold hover:border-[#0B6B5E]">
        {months.map((m) => (
          <optgroup key={m} label={m}>
            {weeks.filter((w) => w.month === m).map((w) => <option key={w.monday} value={w.monday}>{w.label}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
