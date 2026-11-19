// The first things a new restaurant does, shown on the schedule until they are done.
// (A restaurant that has stations, a work pattern and workers never sees this box.)
import Link from 'next/link';

export function FirstSteps({ letter, stations, patterns, workers, planned }: { letter: string; stations: number; patterns: number; workers: number; planned: boolean }) {
  if (stations > 0 && patterns > 0 && workers > 0) return null;
  const steps = [
    { done: stations > 0, title: 'Add your stations', text: 'A station is a place that needs a person, for example Grill, Bar or Cash desk.', href: `/staff?branch=${letter}`, go: 'Open Staff' },
    { done: patterns > 0, title: 'Choose a work pattern', text: 'A pattern says on which days people work, for example 4 days on and 3 days off. Copy an example or draw your own.', href: `/patterns?branch=${letter}`, go: 'Open Patterns' },
    { done: workers > 0, title: 'Add your workers', text: 'Give each person a station and a work pattern. With “Create login” they can see their own week on their phone.', href: `/staff?branch=${letter}`, go: 'Open Staff' },
    { done: planned, title: 'Fill the first week', text: 'Press “Generate” on this page. ShiftLex fills the week from the patterns and checks it against the Labour Code.', href: null, go: '' },
  ];
  const next = steps.findIndex((x) => !x.done);
  return (
    <section aria-label="First steps" className="mb-6 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-5">
      <h2 className="text-base font-bold">Welcome. Four steps and your first week is planned</h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((x, i) => (
          <li key={x.title} className={`rounded-lg p-3 text-sm ${i === next ? 'bg-[#E2F2EE]' : 'bg-[#F4F6F5]'}`}>
            <div className="text-xs font-bold text-[#0A5449]">{x.done ? '✓ Done' : `Step ${i + 1} of 4`}</div>
            <div className="mt-0.5 font-semibold">{x.title}</div>
            <p className="mt-1 text-[#4B5A53]">{x.text}</p>
            {i === next && x.href && <Link href={x.href} className="mt-2 inline-block rounded-md bg-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0A5449]">{x.go}</Link>}
          </li>
        ))}
      </ol>
    </section>
  );
}
