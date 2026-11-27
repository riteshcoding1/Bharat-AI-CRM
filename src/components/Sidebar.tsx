import { useEffect } from 'react';
import { Bell, Clock, Menu, Mic, Settings, Users, X } from 'lucide-react';
import type { NavPage, WorkspaceSettings } from '../types';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  settings: WorkspaceSettings;
  scheduledCount: number;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: typeof Mic }> = [
  { id: 'home', label: 'Home', icon: Mic },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'activity', label: 'Activity', icon: Clock },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#111113]"
      >
        <rect x="2" y="6.5" width="2" height="5" rx="1" fill="currentColor" />
        <rect x="6" y="3.5" width="2" height="11" rx="1" fill="currentColor" />
        <rect x="10" y="5" width="2" height="8" rx="1" fill="#4F46E5" />
        <rect x="14" y="7" width="2" height="4" rx="1" fill="currentColor" />
      </svg>
      <span className="font-display text-[15px] font-semibold tracking-[-0.02em] text-[#111113] whitespace-nowrap">
        Bharat AI CRM
      </span>
    </div>
  );
}

export function Sidebar({
  activePage,
  onNavigate,
  settings,
  scheduledCount,
  mobileOpen,
  onMobileOpenChange,
}: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onMobileOpenChange(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onMobileOpenChange]);

  const initials = settings.senderName
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'BA';

  const handleSelect = (page: NavPage) => {
    onNavigate(page);
    onMobileOpenChange(false);
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#FAFAFA]">
      <div>
        <div className="flex h-14 items-center justify-between px-4 border-b border-[#EFEFF1]">
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className="rounded-md py-1 text-left focus-visible:outline-2"
            aria-label="Bharat AI CRM Home"
          >
            <BrandMark />
          </button>
          <button
            type="button"
            onClick={() => onMobileOpenChange(false)}
            className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md text-[#52525B] hover:bg-[#EFEFF1] hover:text-[#111113]"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <nav aria-label="Main navigation" className="px-2.5 py-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2.5 rounded-md px-3 py-2 text-[13.5px] transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#EFEFF2] text-[#111113] font-medium'
                    : 'text-[#52525B] hover:bg-[#F3F3F5] hover:text-[#111113] font-normal'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-[#4F46E5]' : 'text-[#71717A]'
                    }`}
                    strokeWidth={1.75}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'reminders' && scheduledCount > 0 && (
                  <span className="text-[12px] font-mono tabular-nums text-[#71717A]">
                    {scheduledCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-[#EFEFF1] px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#E4E4E7] bg-white text-[11px] font-medium text-[#3F3F46]"
          >
            {initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-[#111113] leading-tight">
              {settings.senderName}
            </p>
            <p className="truncate text-[12px] text-[#71717A] leading-tight mt-0.5">
              {settings.workspaceName}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar — compact 52px height (< 15% of mobile viewport) */}
      <header className="lg:hidden sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-[#E6E6E8] bg-white px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onMobileOpenChange(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#52525B] hover:bg-[#F5F5F6] hover:text-[#111113]"
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
          >
            <Menu className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <BrandMark />
        </div>
        <span className="text-[12.5px] font-medium text-[#71717A] capitalize">{activePage}</span>
      </header>

      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block lg:w-60 lg:shrink-0 border-r border-[#E6E6E8] bg-[#FAFAFA]">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile slide-over navigation */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <button
            type="button"
            aria-label="Dismiss navigation menu"
            className="fixed inset-0 bg-black/25"
            onClick={() => onMobileOpenChange(false)}
          />
          <div className="relative z-50 w-64 max-w-[82vw] h-full border-r border-[#E6E6E8] bg-[#FAFAFA]">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
