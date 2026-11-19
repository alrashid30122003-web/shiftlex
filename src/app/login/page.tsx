export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { login } from './actions';

const demo = [
  { email: 'egle@demo.shiftlex.lt', name: 'Eglė S.', role: 'Worker · B-002', cls: 'bg-[#E2F2EE] text-[#0A5449]' },
  { email: 'jovita@demo.shiftlex.lt', name: 'Jovita', role: 'Manager A', cls: 'bg-[#E8EFFC] text-[#1F4489]' },
  { email: 'roberta@demo.shiftlex.lt', name: 'Roberta', role: 'Manager B', cls: 'bg-[#E8EFFC] text-[#1F4489]' },
  { email: 'povilas@demo.shiftlex.lt', name: 'Povilas', role: 'Manager C', cls: 'bg-[#E8EFFC] text-[#1F4489]' },
  { email: 'lina@demo.shiftlex.lt', name: 'Lina', role: 'General manager', cls: 'bg-[#15201B] text-white' },
];
// workers in the step 4 stories; every worker can log in as <code>@demo.shiftlex.lt
const story = [
  { email: 'b-001@demo.shiftlex.lt', name: 'Jonas P.', role: 'B-001 · grill' },
  { email: 'b-004@demo.shiftlex.lt', name: 'Paulius D.', role: 'B-004 · fryer' },
  { email: 'c-003@demo.shiftlex.lt', name: 'Eimantas K.', role: 'C-003 · fryer' },
  { email: 'c-004@demo.shiftlex.lt', name: 'Rita S.', role: 'C-004 · fryer' },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto w-full max-w-[440px] px-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <svg width="40" height="40" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="7" fill="#0B6B5E" /><rect x="7" y="8" width="14" height="3" rx="1.5" fill="#fff" /><rect x="7" y="13" width="9" height="3" rx="1.5" fill="#9FD1C5" /><rect x="7" y="18" width="14" height="3" rx="1.5" fill="#fff" /></svg>
        <div><h1 className="text-2xl font-bold">ShiftLex</h1><p className="text-sm text-[#4B5A53]">One website for everyone in the restaurant.</p></div>
        <Link href="/" className="ml-auto text-sm font-semibold text-[#0B6B5E] hover:underline">← Home</Link>
      </div>
      <form action={login} className="rounded-xl border border-[#DCE3DF] bg-white p-6">
        <label className="mb-1.5 block text-sm font-semibold" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required
          className="mb-4 w-full rounded-lg border border-[#C9D3CE] px-3 py-2.5 text-sm" />
        <label className="mb-1.5 block text-sm font-semibold" htmlFor="pw">Password</label>
        <input id="pw" name="password" type="password" autoComplete="current-password" required
          className="mb-4 w-full rounded-lg border border-[#C9D3CE] px-3 py-2.5 text-sm" />
        {error && <p className="mb-3 rounded-lg bg-[#FDECE8] px-3 py-2 text-sm text-[#8F2414]">{error}</p>}
        <button className="w-full rounded-lg bg-[#0B6B5E] py-3 text-sm font-semibold text-white">Log in</button>
      </form>
      <p className="mt-4 text-sm">New here? <Link href="/signup" className="font-semibold text-[#0B6B5E] hover:underline">Sign up your restaurant</Link></p>
      <h2 className="mt-7 text-xs font-bold uppercase tracking-wide text-[#4B5A53]">Demo accounts · password demo-demo</h2>
      <div className="mt-2.5 flex flex-col gap-2">
        {demo.map((d) => (
          <form key={d.email} action={login}>
            <input type="hidden" name="email" value={d.email} /><input type="hidden" name="password" value="demo-demo" />
            <button className="flex w-full items-center gap-3 rounded-xl border border-[#DCE3DF] bg-white px-3 py-2.5 text-left hover:border-[#0B6B5E]">
              <span className={`inline-flex h-[34px] w-[34px] items-center justify-center rounded-full text-xs font-bold ${d.cls}`}>{d.name.split(' ').map((w) => w[0]).join('')}</span>
              <span className="text-sm"><b>{d.name}</b> · {d.role}<span className="block text-xs text-[#4B5A53]">{d.email}</span></span>
            </button>
          </form>
        ))}
      </div>
      <h2 className="mt-6 text-xs font-bold uppercase tracking-wide text-[#4B5A53]">Workers in the stories · any worker: code@demo.shiftlex.lt</h2>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        {story.map((d) => (
          <form key={d.email} action={login}>
            <input type="hidden" name="email" value={d.email} /><input type="hidden" name="password" value="demo-demo" />
            <button className="w-full rounded-xl border border-[#DCE3DF] bg-white px-3 py-2 text-left text-sm hover:border-[#0B6B5E]"><b>{d.name}</b><span className="block text-xs text-[#4B5A53]">{d.role}</span></button>
          </form>
        ))}
      </div>
    </main>
  );
}
