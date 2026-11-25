// One document laid out for paper: A4, Times New Roman 12 pt, the title centred, tables with borders.
// On the screen it looks like a sheet of paper with a small bar above it (Print / save as PDF, Back); when it is
// printed, the bar, the site's menu and the footer are left out, so the browser's print window gives a clean document.
import { PrintButton } from './PrintButton';

// The rules are plain CSS in a <style> tag of this page only, so they cannot change any other page.
// The empty boxes in the page margins (@top-left …) are there on purpose: with them the browser does not print its own
// date, page address and page number around the document.
const css = (landscape: boolean) => `
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm 14mm;
          @top-left { content: ''; } @top-center { content: ''; } @top-right { content: ''; }
          @bottom-left { content: ''; } @bottom-center { content: ''; } @bottom-right { content: ''; } }
  .sheet { box-sizing: border-box; width: ${landscape ? '297mm' : '210mm'}; max-width: 100%; min-height: ${landscape ? '150mm' : '250mm'}; margin: 0 auto 24px; padding: 12mm 14mm;
           overflow-x: auto; background: #fff; color: #000; border: 1px solid #C9D3CE; box-shadow: 0 1px 4px rgba(0,0,0,.08);
           font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.3; }
  .sheet h1 { margin: 0 0 3pt; text-align: center; font-size: 14pt; font-weight: bold; letter-spacing: .02em; }
  .sheet .sub { margin: 0 0 8pt; text-align: center; }
  .sheet p { margin: 0 0 2pt; }
  .sheet table { width: 100%; margin: 8pt 0; border-collapse: collapse; font-size: 10pt; line-height: 1.2; }
  .sheet th, .sheet td { border: 1px solid #000; padding: 1.5pt 4pt; text-align: left; vertical-align: top; }
  .sheet th { font-weight: bold; }
  .sheet .num { text-align: right; white-space: nowrap; }
  .sheet th.num { white-space: normal; }
  .sheet .nowrap { white-space: nowrap; }
  .sheet tr.total td { font-weight: bold; }
  .sheet tr { break-inside: avoid; }
  .sheet .closing { margin-top: 12pt; break-inside: avoid; }
  .sheet .closing h2 { margin: 0 0 3pt; font-size: 12pt; font-weight: bold; }
  .sheet .signs { display: flex; gap: 16mm; margin-top: 16pt; }
  .sheet .signs p { flex: 1; }
  .sheet .foot { margin-top: 10pt; font-size: 9pt; color: #333; }
  @media print {
    html, body { background: #fff !important; }
    body > footer, header, nav, nextjs-portal, .no-print { display: none !important; }
    main.print-page { padding: 0 !important; }
    .sheet { width: auto; min-height: 0; margin: 0; padding: 0; overflow: visible; border: 0; box-shadow: none; }
  }
`;

export function PrintSheet({ landscape = false, back, children, hint, button }: {
  landscape?: boolean; back: { href: string; label: string }; children: React.ReactNode;
  hint?: string; button?: string;   // the bar above the sheet in another language (the worker's pages)
}) {
  return (
    <main className="print-page w-full px-4 py-6">
      <style>{css(landscape)}</style>
      <div className="no-print mx-auto mb-4 flex flex-wrap items-center justify-between gap-3" style={{ maxWidth: landscape ? '297mm' : '210mm' }}>
        <a href={back.href} className="text-sm font-semibold text-[#0B6B5E] hover:underline">← {back.label}</a>
        <span className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-[#4B5A53]">{hint ?? <>In the print window choose “Save as PDF” to get a file. The paper is A4{landscape ? ', lying on its side' : ''}.</>}</span>
          <PrintButton label={button} />
        </span>
      </div>
      <article className="sheet">{children}</article>
    </main>
  );
}
