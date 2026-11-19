export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { Header } from '@/components/Header';
import { Logo } from '@/components/SiteHeader';
import { PasswordForm } from './PasswordForm';

// Everyone: change your own password. After the first login with a one-time password from the manager this is the
// only page a person sees until they have chosen their own password.
export default async function PasswordPage() {
  const s = await getSession();
  if (!s) redirect('/login');
  const firstName = s.fullName.split(' ')[0];
  return (
    <>
      {s.mustChange ? (
        <header className="bg-[#15201B] text-white">
          <div className="mx-auto flex min-h-[60px] max-w-[1440px] items-center gap-2.5 px-4 sm:px-8">
            <Logo size={28} /><span className="flex-1 text-[17px] font-bold tracking-tight">ShiftLex</span>
            <form action="/auth/signout" method="post"><button className="text-xs font-semibold text-[#9FD1C5] hover:text-white">Log out</button></form>
          </div>
        </header>
      ) : <Header session={s} current="/password" />}
      <main className="mx-auto w-full max-w-[480px] px-4 py-8">
        <h1 className="text-2xl font-bold tracking-tight">{s.mustChange ? `Welcome, ${firstName}. Choose your own password` : 'Change your password'}</h1>
        {s.demoLogin ? (
          <p className="mt-4 rounded-xl border border-[#DCE3DF] bg-white p-5 text-sm text-[#4B5A53]">
            <b className="text-[#15201B]">{s.email}</b> is one of the logins of the demonstration. Everybody opens them with the same password,
            so this password stays as it is. People who get their own login from a manager, and restaurants that sign up, choose and change their own password here.
          </p>
        ) : (
          <>
            <p className="mb-5 mt-2 text-sm text-[#4B5A53]">
              {s.mustChange
                ? 'You logged in with the one-time password from your manager. Now choose a password that only you know. From now on you log in with your e-mail address and this password.'
                : <>You log in with <b className="text-[#15201B]">{s.email}</b>. Nobody else can see your password, not even your manager.</>}
            </p>
            <PasswordForm first={s.mustChange} email={s.email} />
            {!s.mustChange && <p className="mt-4 text-xs text-[#4B5A53]">Forgot your password? {s.role === 'gm' ? 'In this version nobody can reset the password of a general manager, so keep it in a safe place.' : 'Ask your manager for a new one-time password.'}</p>}
          </>
        )}
      </main>
    </>
  );
}
