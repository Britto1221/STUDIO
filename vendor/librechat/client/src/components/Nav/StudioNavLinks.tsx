import { Link, useLocation } from 'react-router-dom';
import { MessageSquare, Search, Settings } from 'lucide-react';
import { cn } from '~/utils';

const NAV_ITEMS = [
  {
    label: 'Chat',
    to: '/c/new',
    icon: MessageSquare,
    match: (p: string) => p === '/c/new' || /^\/c\/[0-9a-f-]{36}$/i.test(p),
  },
  {
    label: 'Search',
    to: '/search',
    icon: Search,
    match: (p: string) => p.startsWith('/search'),
  },
  {
    label: 'Settings',
    to: '/c/settings',
    icon: Settings,
    match: (p: string) => p.startsWith('/c/settings'),
  },
];

export function StudioNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation();

  return (
    <div
      className="my-2 space-y-0.5 border-b border-[rgba(39,53,45,0.12)] pb-2.5"
      data-testid="studio-sidebar-nav"
    >
      <div className="mb-1.5 flex items-center gap-2 px-2.5 py-1">
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#27352D] text-xs font-semibold text-[#F7F6F0]">
          S
        </span>
        <span className="studio-serif text-sm font-medium tracking-tight text-[#1E2621] dark:text-[#F7F6F0]">
          Studio
        </span>
      </div>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.match(pathname);
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
              active
                ? 'bg-[#27352D] text-[#F7F6F0]'
                : 'text-[#27352D] hover:bg-[#E8E5DA] dark:text-[#E5E7EB] dark:hover:bg-white/10',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
