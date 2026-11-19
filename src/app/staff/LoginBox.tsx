'use client';
// The "Login" cell of a person on the staff page, and the form for a new manager. After a login is made (or a new
// one-time password is asked for, or the e-mail address is changed) a box shows the one-time password ONCE, for the
// manager to pass on in person.
import { useActionState, useState } from 'react';
import { loginAction, type LoginSecret, type LoginState } from './logins';

export type LoginInfo = { userId: string; email: string; state: 'demo' | 'off' | 'expired' | 'new' | 'active'; until: string | null };

const small = 'rounded-md border border-[#C9D3CE] px-2 py-1 text-xs';
const go = 'rounded-md bg-[#0B6B5E] px-2 py-1 text-xs font-semibold text-white disabled:opacity-60';
const plainButton = 'rounded-md border border-[#C9D3CE] bg-white px-2 py-1 text-xs font-semibold hover:border-[#0B6B5E] disabled:opacity-60';

// The box with the one-time password. It stays until the manager closes it; afterwards nobody can read the password again.
function Secret({ secret, onClose }: { secret: LoginSecret; onClose: () => void }) {
  const first = secret.name.split(' ')[0];
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 text-left" role="dialog" aria-modal="true" aria-labelledby="secret-title">
      <div className="absolute inset-0 bg-[#15201B]/40" />
      <div className="relative w-full max-w-[460px] rounded-xl border border-[#DCE3DF] bg-white p-5 text-sm font-normal text-[#15201B] shadow-xl">
        <h2 id="secret-title" className="text-lg font-bold">Login for {secret.name}</h2>
        <p className="mt-1 text-[#4B5A53]">Give these two lines to {first} yourself: say them or write them on paper.</p>
        <dl className="mt-3 rounded-lg bg-[#F4F6F5] p-3">
          <dt className="text-xs font-semibold text-[#4B5A53]">E-mail</dt>
          <dd className="mb-2 break-all font-mono text-[15px]">{secret.email}</dd>
          <dt className="text-xs font-semibold text-[#4B5A53]">One-time password</dt>
          <dd className="select-all font-mono text-xl font-bold tracking-wider">{secret.password}</dd>
        </dl>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-[#4B5A53]">
          <li>It works until <b className="text-[#15201B]">{secret.until}</b>.</li>
          <li>At the first login ShiftLex asks {first} to choose their own password. After that the one-time password is worth nothing.</li>
          <li>You see this password <b className="text-[#15201B]">only now</b>. If it gets lost, press “New one-time password”.</li>
        </ul>
        <div className="mt-4 text-right"><button type="button" onClick={onClose} className="rounded-lg bg-[#0B6B5E] px-4 py-2 font-semibold text-white">I have passed it on</button></div>
      </div>
    </div>
  );
}

// shared by both forms: the action, its answer, and the box that is shown once per one-time password
function useLogin() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  const [closed, setClosed] = useState<string | null>(null);
  const box = state.secret && closed !== state.secret.password ? <Secret secret={state.secret} onClose={() => setClosed(state.secret!.password)} /> : null;
  const said = state.error ? <p role="alert" className="mt-1 max-w-[260px] rounded-md bg-[#FDECE8] px-2 py-1 text-xs text-[#8F2414]">{state.error}</p>
    : state.note ? <p role="status" className="mt-1 max-w-[260px] rounded-md bg-[#E2F2EE] px-2 py-1 text-xs text-[#0A5449]">{state.note}</p> : null;
  return { action, pending, box, said };
}

const stateText: Record<LoginInfo['state'], string> = {
  demo: 'Demonstration login', off: 'Switched off', expired: 'One-time password too old', new: 'Has not logged in yet', active: 'Active',
};
const stateColor: Record<LoginInfo['state'], string> = {
  demo: 'bg-[#EEF1EF] text-[#4B5A53]', off: 'bg-[#FDECE8] text-[#8F2414]', expired: 'bg-[#FFF1D6] text-[#7A4B00]', new: 'bg-[#FFF1D6] text-[#7A4B00]', active: 'bg-[#D7EEDF] text-[#1D6B3E]',
};

// name = the person; workerId = set for a worker (a login can be made here), empty for a manager; login = what exists.
export function LoginBox({ name, workerId, login }: { name: string; workerId?: string; login: LoginInfo | null }) {
  const { action, pending, box, said } = useLogin();
  const own = login && login.state !== 'demo';   // a login of the person's own (not a shared one of the demonstration)
  return (
    <div className="text-xs">
      {box}
      {login
        ? <><span className={`rounded-full px-2 py-px text-[11px] font-semibold ${stateColor[login.state]}`}>{stateText[login.state]}</span>
            {own && <span className="mt-0.5 block break-all text-[#4B5A53]">{login.email}{login.state === 'new' && login.until ? ` · one-time password works until ${login.until}` : ''}</span>}</>
        : <span className="text-[#6B7872]">No login</span>}
      {(workerId || own) && (
        <details>
          <summary className="cursor-pointer font-semibold text-[#0B6B5E]">{own ? 'Manage' : login ? 'Give an own login' : 'Create login'}</summary>
          {!own && workerId && (
            <form action={action} className="mt-1 flex flex-wrap gap-1.5">
              <input type="hidden" name="op" value="create" /><input type="hidden" name="worker" value={workerId} />
              <input name="email" type="email" required maxLength={254} aria-label={`E-mail address of ${name}`} placeholder="their e-mail address" className={`${small} w-44`} />
              <button disabled={pending} className={go}>Create login</button>
            </form>
          )}
          {own && login.state !== 'off' && (
            <form action={action} className="mt-1 flex flex-wrap gap-1.5">
              <input type="hidden" name="op" value="email" /><input type="hidden" name="user" value={login.userId} />
              <input name="email" type="email" required maxLength={254} aria-label={`New e-mail address of ${name}`} placeholder="new e-mail address" className={`${small} w-44`} />
              <button disabled={pending} className={plainButton} title="For an address that was typed wrong or has changed. The old address stops working and you get a new one-time password to pass on.">Change e-mail</button>
            </form>
          )}
          {own && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {/* a login that is switched off gets no new password and no new address: switch it on first */}
              {login.state !== 'off' && (
                <form action={action}><input type="hidden" name="op" value="reset" /><input type="hidden" name="user" value={login.userId} />
                  <button disabled={pending} className={plainButton} title="For someone who forgot their password. The old password stops working.">New one-time password</button></form>
              )}
              <form action={action}><input type="hidden" name="op" value={login.state === 'off' ? 'on' : 'off'} /><input type="hidden" name="user" value={login.userId} />
                <button disabled={pending} className={plainButton}>{login.state === 'off' ? 'Switch on' : 'Switch off'}</button></form>
            </div>
          )}
        </details>
      )}
      {said}
    </div>
  );
}

// General manager: a login for the manager of this restaurant.
export function AddManagerForm({ branch }: { branch: string }) {
  const { action, pending, box, said } = useLogin();
  const input = 'w-full rounded-lg border border-[#C9D3CE] px-3 py-2 text-sm';
  return (
    <form action={action} className="mt-3">
      {box}
      <input type="hidden" name="op" value="manager" /><input type="hidden" name="branch" value={branch} />
      <label htmlFor="manager_name" className="mb-1 block text-xs font-semibold">Name of the manager</label>
      <input id="manager_name" name="name" required minLength={2} maxLength={80} className={`${input} mb-2`} />
      <label htmlFor="manager_email" className="mb-1 block text-xs font-semibold">Their e-mail address</label>
      <input id="manager_email" name="email" type="email" required maxLength={254} className={`${input} mb-3`} />
      <button disabled={pending} className="w-full rounded-lg border border-[#0B6B5E] py-2 text-sm font-semibold text-[#0B6B5E] disabled:opacity-60">Add manager</button>
      {said}
    </form>
  );
}
