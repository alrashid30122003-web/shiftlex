export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession, homeFor } from '@/lib/session';
import { Logo } from '@/components/SiteHeader';
import { SignupForm } from './SignupForm';

// Sign-up for the owner of a restaurant. It makes the restaurant and the owner's login; stations, work patterns and
// workers are added afterwards on the ordinary pages (the schedule shows the four first steps).
export default async function SignupPage() {
  const s = await getSession();
  if (s) redirect(homeFor(s));
  return (
    <main className="mx-auto w-full max-w-[440px] px-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <Logo size={40} />
        <div><h1 className="text-2xl font-bold">Sign up your restaurant</h1><p className="text-sm text-[#4B5A53]">It takes a minute. No payment, no card.</p></div>
        <Link href="/" className="ml-auto text-sm font-semibold text-[#0B6B5E] hover:underline">← Home</Link>
      </div>
      <SignupForm />
      <ul className="mt-5 space-y-1.5 text-sm text-[#4B5A53]">
        <li><b className="text-[#15201B]">What happens next:</b> you add your stations, choose a work pattern, add your workers and fill the first week. ShiftLex shows the four steps.</li>
        <li><b className="text-[#15201B]">Who can see your data:</b> only the people of your own restaurant. Other restaurants that use ShiftLex cannot see anything of yours.</li>
        <li><b className="text-[#15201B]">More than one restaurant?</b> Sign up the first one here and add the others afterwards.</li>
      </ul>
      <p className="mt-6 text-sm">Already have an account? <Link href="/login" className="font-semibold text-[#0B6B5E] hover:underline">Log in</Link></p>
    </main>
  );
}
