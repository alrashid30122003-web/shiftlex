import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = { title: 'ShiftLex', description: 'Restaurant staff work scheduling checked against the Lithuanian Labour Code' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full flex flex-col bg-[#F3F5F4] text-[#15201B] antialiased">
        {children}
        <footer className="mt-auto border-t border-[#DCE3DF]">
          <div className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-2 px-4 py-4 text-xs text-[#6B7872] sm:px-8">
            <span>ShiftLex · bachelor thesis, Vilnius University Kaunas Faculty, 2026 · demo data: branch A first names used with permission, everything else fictional</span>
            <Link href="/rules" className="hover:text-[#0B6B5E]">Labour Code rules</Link>
          </div>
        </footer>
      </body>
    </html>
  );
}
