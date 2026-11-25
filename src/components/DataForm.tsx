'use client';
// "Certificate or my details" (phone): a work certificate, or a new bank account / phone number / address. Next to
// each change it shows what is on file now. Nothing is changed until the manager confirms.
import { useState } from 'react';
import { texts, type Lang } from '@/lib/worker-texts';
import type { DataKind } from '@/lib/requests';

export function DataForm({ lang, current, action }: {
  lang: Lang; current: { phone: string | null; bank_account: string | null; address: string | null };
  action: (form: FormData) => void | Promise<void>;
}) {
  const t = texts(lang);
  const [kind, setKind] = useState<DataKind>('certificate');
  const [value, setValue] = useState('');
  const kinds: { k: DataKind; label: string; now?: string | null }[] = [
    { k: 'certificate', label: t.dCertificate }, { k: 'bank_account', label: t.dBank, now: current.bank_account },
    { k: 'phone', label: t.dPhone, now: current.phone }, { k: 'address', label: t.dAddress, now: current.address },
  ];
  const input = 'mt-1 block min-h-[48px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 text-base';
  const now = kinds.find((x) => x.k === kind)?.now;
  const ready = kind === 'certificate' || value.trim().length > 0;

  return (
    <form action={action} className="mt-3 grid gap-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] p-3">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-1 text-xs font-semibold">{t.dataWhat}</legend>
        {kinds.map((x) => (
          <label key={x.k} className={`flex min-h-[52px] cursor-pointer items-center gap-2 rounded-xl border bg-white px-3 text-sm ${kind === x.k ? 'border-[1.5px] border-[#0B6B5E] font-semibold' : 'border-[#C9D3CE]'}`}>
            <input type="radio" name="kind" value={x.k} checked={kind === x.k} onChange={() => { setKind(x.k); setValue(''); }} className="h-5 w-5 shrink-0 accent-[#0B6B5E]" />
            {x.label}
          </label>
        ))}
      </fieldset>
      {kind === 'certificate' ? (
        <label className="text-xs font-semibold">{t.dPurpose}
          <input name="note" maxLength={200} className={input} />
        </label>
      ) : (
        <>
          <p className="text-sm text-[#4B5A53]">{now ? t.dNow(now) : t.dNoneYet}</p>
          <label className="text-xs font-semibold">{t.dNew}
            {kind === 'phone' && <input name="value_phone" type="tel" inputMode="tel" autoComplete="tel" required value={value} onChange={(e) => setValue(e.target.value)} className={input} />}
            {kind === 'bank_account' && <input name="value_bank_account" required value={value} onChange={(e) => setValue(e.target.value)} placeholder={t.dBankHint} autoComplete="off" className={`${input} font-mono`} />}
            {kind === 'address' && <input name="value_address" required maxLength={200} autoComplete="street-address" value={value} onChange={(e) => setValue(e.target.value)} className={input} />}
          </label>
          <p className="text-xs text-[#4B5A53]">{t.dSavedWhen}</p>
        </>
      )}
      <button disabled={!ready} className="min-h-[48px] rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white disabled:opacity-40">{t.dSend}</button>
    </form>
  );
}
