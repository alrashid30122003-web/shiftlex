'use client';
// The sign-up form. A mistake is explained under the fields, and what was typed stays (except the password).
import { useActionState } from 'react';
import { signUp, type SignupState } from './actions';

const empty: SignupState = { error: '', restaurant: '', company: '', name: '', email: '' };
const field = 'mb-4 w-full rounded-lg border border-[#C9D3CE] px-3 py-2.5 text-sm';
const label = 'mb-1.5 block text-sm font-semibold';

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, empty);
  return (
    <form action={action} className="rounded-xl border border-[#DCE3DF] bg-white p-6">
      <label className={label} htmlFor="restaurant">Name of your restaurant</label>
      <input id="restaurant" name="restaurant" required minLength={2} maxLength={80} defaultValue={state.restaurant} className={field} />

      <label className={label} htmlFor="company">Company <span className="font-normal text-[#4B5A53]">(if you want, for example UAB Skanu)</span></label>
      <input id="company" name="company" maxLength={120} defaultValue={state.company} className={field} />

      <label className={label} htmlFor="name">Your name</label>
      <input id="name" name="name" autoComplete="name" required minLength={2} maxLength={80} defaultValue={state.name} className={field} />

      <label className={label} htmlFor="email">E-mail</label>
      <input id="email" name="email" type="email" autoComplete="username" required maxLength={254} defaultValue={state.email} className={field} />

      <label className={label} htmlFor="pw">Password</label>
      <input id="pw" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={200} className="mb-1.5 w-full rounded-lg border border-[#C9D3CE] px-3 py-2.5 text-sm" />
      <p className="mb-4 text-xs text-[#4B5A53]">At least 10 characters. A few words in a row are easy to remember and hard to guess.</p>

      {/* a field people never see; a program that fills in every field gives itself away */}
      <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      {state.error && <p role="alert" className="mb-3 rounded-lg bg-[#FDECE8] px-3 py-2 text-sm text-[#8F2414]">{state.error}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-[#0B6B5E] py-3 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? 'Creating your restaurant…' : 'Create my restaurant'}
      </button>
    </form>
  );
}
