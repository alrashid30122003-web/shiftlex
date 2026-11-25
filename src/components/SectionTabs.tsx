// Tabs inside one item of the top menu: Staff & stations | Work patterns, and Inbox | Sent messages.
// Plain links: each tab is its own page, the menu item above stays marked on both.
export function SectionTabs({ tabs, current }: { tabs: { key: string; href: string; label: string }[]; current: string }) {
  return (
    <nav aria-label="Section" className="mb-4 flex gap-1 border-b border-[#DCE3DF]">
      {tabs.map((x) => (
        <a key={x.key} href={x.href} aria-current={x.key === current ? 'page' : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${x.key === current ? 'border-[#0B6B5E] text-[#0B6B5E]' : 'border-transparent text-[#4B5A53] hover:text-[#15201B]'}`}>
          {x.label}
        </a>
      ))}
    </nav>
  );
}
