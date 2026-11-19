'use client';
// The form for a new password. `first` = the person logged in with a one-time password and chooses their own now
// (the one-time password is not asked again). A mistake is explained under the fields.
import { useActionState, useState } from 'react';
import { changePassword, type PasswordState } from './actions';

const field = 'mb-4 w-full rounded-lg border border-[#C9D3CE] px-3 py-2.5 text-sm';
const label = 'mb-1.5 block text-sm font-semibold';

export function PasswordForm({ first, email }: { first: boolean; email: string }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, { error: '', done: false });
  const [show, setShow] = useState(false);
  const type = show ? 'text' : 'password';
  if (state.done) {
    return (
      <div role="status" className="rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] p-5 text-sm text-[#0A5449]">
        <p className="font-semibold">Your password is changed.</p>
        <p className="mt-1">On other phones and computers where you were logged in, you have to log in again with the new password.</p>
        <a href="/start" className="mt-3 inline-block rounded-lg bg-[#0B6B5E] px-4 py-2 font-semibold text-white">Back to my page</a>
      </div>
    );
  }
  return (
    <form action={action} className="rounded-xl border border-[#DCE3DF] bg-white p-6">
      {/* tells the browser's password manager whose password this is */}
      <input type="text" name="username" autoComplete="username" defaultValue={email} readOnly hidden />
      {!first && (
        <>
          <label className={label} htmlFor="current">Your password now</label>
          <input id="current" name="current" type={type} autoComplete="current-password" required className={field} />
        </>
      )}
      <label className={label} htmlFor="new">New password</label>
      <input id="new" name="new" type={type} autoComplete="new-password" required minLength={10} maxLength={200} className="mb-1.5 w-full rounded-lg border border-[#C9D3CE] px-3 py-2.5 text-sm" />
      <p className="mb-4 text-xs text-[#4B5A53]">At least 10 characters. A few words in a row are easy to remember and hard to guess.</p>
      <label className={label} htmlFor="again">New password once more</label>
      <input id="again" name="again" type={type} autoComplete="new-password" required minLength={10} maxLength={200} className={field} />
      <label className="mb-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show what I type</label>
      {state.error && <p role="alert" className="mb-3 rounded-lg bg-[#FDECE8] px-3 py-2 text-sm text-[#8F2414]">{state.error}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-[#0B6B5E] py-3 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? 'Saving…' : first ? 'Save my password and go on' : 'Save the new password'}
      </button>
    </form>
  );
}
