import { redirect } from 'next/navigation';

// Holiday is part of the worker's "Requests" tab now. This address stays because Inbox messages written earlier
// ("Holiday approved …") link here.
export default async function Holiday({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  redirect(`/requests${msg ? `?msg=${encodeURIComponent(msg)}` : ''}#holiday`);
}
