'use client';
// The Login tab of the side panel on the staff page (also used for a manager in the general manager's box), and the
// form for a new manager. After a login is made (or a new one-time password is asked for, or the e-mail address is
// changed) a box shows the one-time password ONCE, for the manager to pass on in person.
import { useActionState, useState } from 'react';
import { staffTexts, type StaffTexts } from '@/lib/staff-texts';
import { loginAction, type LoginSecret, type LoginState } from './logins';

export type LoginInfo = { userId: string; email: string; state: 'demo' | 'off' | 'expired' | 'new' | 'active'; until: string | null };

const field = 'min-w-0 flex-1 rounded-lg border border-[#C9D3CE] px-3 py-2 text-sm';
const go = 'rounded-lg bg-[#0B6B5E] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60';
const plainButton = 'rounded-lg border border-[#C9D3CE] bg-white px-3 py-2 text-sm font-semibold hover:border-[#0B6B5E] disabled:opacity-60';

// The box with the one-time password. It stays until the manager closes it; afterwards nobody can read the password again.
function Secret({ secret, onClose, t }: { secret: LoginSecret; onClose: () => void; t: StaffTexts }) {
  const first = secret.name.split(' ')[0];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 text-left" role="dialog" aria-modal="true" aria-labelledby="secret-title">
      <div className="absolute inset-0 bg-[#15201B]/40" />
      <div className="relative w-full max-w-[460px] rounded-xl border border-[#DCE3DF] bg-white p-5 text-sm font-normal text-[#15201B] shadow-xl">
        <h2 id="secret-title" className="text-lg font-bold">{t.secretTitle(secret.name)}</h2>
        <p className="mt-1 text-[#4B5A53]">{t.secretGive(first)}</p>
        <dl className="mt-3 rounded-lg bg-[#F4F6F5] p-3">
          <dt className="text-xs font-semibold text-[#4B5A53]">{t.email}</dt>
          <dd className="mb-2 break-all font-mono text-[15px]">{secret.email}</dd>
          <dt className="text-xs font-semibold text-[#4B5A53]">{t.oneTime}</dt>
          <dd className="select-all font-mono text-xl font-bold tracking-wider">{secret.password}</dd>
        </dl>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-[#4B5A53]">
          <li>{t.secretUntil} <b className="text-[#15201B]">{secret.until}</b>.</li>
          <li>{t.secretFirst(first)}</li>
          <li>{t.secretOnce}</li>
        </ul>
        <div className="mt-4 text-right"><button type="button" onClick={onClose} className="rounded-lg bg-[#0B6B5E] px-4 py-2 font-semibold text-white">{t.passedOn}</button></div>
      </div>
    </div>
  );
}

// shared by both forms: the action, its answer, and the box that is shown once per one-time password
function useLogin(t: StaffTexts) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  const [closed, setClosed] = useState<string | null>(null);
  const box = state.secret && closed !== state.secret.password ? <Secret t={t} secret={state.secret} onClose={() => setClosed(state.secret!.password)} /> : null;
  const said = state.error ? <p role="alert" className="mt-2 rounded-md bg-[#FDECE8] px-3 py-2 text-sm text-[#8F2414]">{state.error}</p>
    : state.note ? <p role="status" className="mt-2 rounded-md bg-[#E2F2EE] px-3 py-2 text-sm text-[#0A5449]">{state.note}</p> : null;
  return { action, pending, box, said };
}

const stateColor: Record<string, string> = {
  demo: 'bg-[#EEF1EF] text-[#4B5A53]', off: 'bg-[#FDECE8] text-[#8F2414]', expired: 'bg-[#FFF1D6] text-[#7A4B00]', new: 'bg-[#FFF1D6] text-[#7A4B00]',
  active: 'bg-[#D7EEDF] text-[#1D6B3E]', none: 'bg-[#EEF1EF] text-[#4B5A53]',
};

// name = the person; workerId = set for a worker (a login can be made here), empty for a manager; login = what exists.
// The buttons shown depend on the state: invite (no own login yet), a new one-time password (invited, not logged in
// yet), reset (logs in already), change the e-mail address, switch off / on.
export function LoginPanel({ lang, name, workerId, login }: { lang: string; name: string; workerId?: string; login: LoginInfo | null }) {
  const t = staffTexts(lang);
  const { action, pending, box, said } = useLogin(t);
  const own = login && login.state !== 'demo' ? login : null;   // a login of the person's own (not a shared one of the demonstration)
  const state = login?.state ?? 'none';
  // a manager's shared demo login has no "give an own login" form here (a new manager is added below instead)
  const explain = !workerId && (!login || state === 'demo') ? null : !login ? t.loginNone : state === 'demo' ? t.loginDemo : state === 'new' ? t.loginNew(login.until)
    : state === 'expired' ? t.loginExpired : state === 'off' ? t.loginOff : t.loginActive;
  const id = workerId ?? login?.userId ?? 'x';   // field ids: unique on a page with several managers
  return (
    <div className="text-sm">
      {box}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${stateColor[state]}`}>{t.loginState[state]}</span>
        {own && <span className="break-all text-[#4B5A53]">{own.email}</span>}
      </div>
      {explain && <p className="mt-2 text-[#4B5A53]">{explain}</p>}

      {!own && workerId && (
        <form action={action} className="mt-3">
          <input type="hidden" name="op" value="create" /><input type="hidden" name="worker" value={workerId} />
          <label htmlFor={`invite-${id}`} className="mb-1 block text-xs font-semibold">{t.email}</label>
          <div className="flex flex-wrap gap-2">
            <input id={`invite-${id}`} name="email" type="email" required maxLength={254} placeholder={t.emailPlaceholder} className={field} />
            <button disabled={pending} className={go}>{t.invite}</button>
          </div>
        </form>
      )}

      {own && own.state !== 'off' && (
        <div className="mt-3 space-y-3">
          <form action={action}>
            <input type="hidden" name="op" value="reset" /><input type="hidden" name="user" value={own.userId} />
            <button disabled={pending} className={own.state === 'active' ? plainButton : go}>{own.state === 'active' ? t.reset : t.resend}</button>
            <p className="mt-1 text-xs text-[#4B5A53]">{own.state === 'active' ? t.resetHint : t.resendHint}</p>
          </form>
          <form action={action}>
            <input type="hidden" name="op" value="email" /><input type="hidden" name="user" value={own.userId} />
            <label htmlFor={`email-${id}`} className="mb-1 block text-xs font-semibold">{t.changeEmail}</label>
            <div className="flex flex-wrap gap-2">
              <input id={`email-${id}`} name="email" type="email" required maxLength={254} placeholder={t.newEmailPlaceholder} className={field} />
              <button disabled={pending} className={plainButton}>{t.changeEmail}</button>
            </div>
            <p className="mt-1 text-xs text-[#4B5A53]">{t.changeEmailHint}</p>
          </form>
        </div>
      )}
      {own && (
        <form action={action} className="mt-3 border-t border-[#EEF1EF] pt-3" aria-label={`${t.switchOff} / ${t.switchOn}: ${name}`}>
          <input type="hidden" name="op" value={own.state === 'off' ? 'on' : 'off'} /><input type="hidden" name="user" value={own.userId} />
          <button disabled={pending} className={plainButton}>{own.state === 'off' ? t.switchOn : t.switchOff}</button>
          {own.state !== 'off' && <p className="mt-1 text-xs text-[#4B5A53]">{t.switchOffHint}</p>}
        </form>
      )}
      {said}
    </div>
  );
}

// General manager: a login for the manager of this restaurant.
export function AddManagerForm({ branch, lang }: { branch: string; lang: string }) {
  const t = staffTexts(lang);
  const { action, pending, box, said } = useLogin(t);
  const input = 'w-full rounded-lg border border-[#C9D3CE] px-3 py-2 text-sm';
  return (
    <form action={action} className="mt-3">
      {box}
      <input type="hidden" name="op" value="manager" /><input type="hidden" name="branch" value={branch} />
      <label htmlFor="manager_name" className="mb-1 block text-xs font-semibold">{t.managerName}</label>
      <input id="manager_name" name="name" required minLength={2} maxLength={80} className={`${input} mb-2`} />
      <label htmlFor="manager_email" className="mb-1 block text-xs font-semibold">{t.managerEmail}</label>
      <input id="manager_email" name="email" type="email" required maxLength={254} className={`${input} mb-3`} />
      <button disabled={pending} className="w-full rounded-lg border border-[#0B6B5E] py-2 text-sm font-semibold text-[#0B6B5E] disabled:opacity-60">{t.addManagerButton}</button>
      {said}
    </form>
  );
}
