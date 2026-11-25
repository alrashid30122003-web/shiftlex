'use client';
// "Print / save as PDF": opens the browser's own print window. There the person chooses a printer, or
// "Save as PDF" (Chrome, Edge) to get a file.
export function PrintButton({ label }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A5449]">
      {label ?? 'Print / save as PDF'}
    </button>
  );
}
