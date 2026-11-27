import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ActivityCategory, ActivityItem } from '../types';
import { formatTimestamp } from '../lib/voiceAgent';

interface ActivityViewProps {
  activity: ActivityItem[];
}

const CATEGORY_LABELS: Record<ActivityCategory, string> = {
  voice: 'Voice run',
  reminder: 'Reminder',
  customer: 'Customer',
  settings: 'Settings',
};

export function ActivityView({ activity }: ActivityViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ActivityCategory>('all');

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return activity.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!query) return true;
      return (
        item.title.toLowerCase().includes(query) ||
        item.detail.toLowerCase().includes(query) ||
        item.actor.toLowerCase().includes(query)
      );
    });
  }, [activity, search, categoryFilter]);

  return (
    <div className="w-full max-w-[1060px] mx-auto px-5 sm:px-8 py-8">
      <div className="pb-6 border-b border-[#EFEFF1]">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#111113]">
          Activity
        </h1>
        <p className="mt-1 text-[13.5px] text-[#71717A]">
          Chronological record of voice commands, scheduled reminders, and directory changes.
        </p>
      </div>

      <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A1A1AA]"
            strokeWidth={1.75}
          />
          <label htmlFor="activity-search" className="sr-only">
            Search activity
          </label>
          <input
            id="activity-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter activity log…"
            className="w-full rounded-md border border-[#E4E4E7] bg-white pl-8.5 pr-3 py-1.5 text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#4F46E5] focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Filter activity by category"
          className="inline-flex items-center rounded-md border border-[#E6E6E8] bg-[#FAFAFA] p-0.5 self-start sm:self-auto"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'voice', label: 'Voice runs' },
              { id: 'reminder', label: 'Reminders' },
              { id: 'customer', label: 'Customers' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              aria-pressed={categoryFilter === tab.id}
              className={`rounded px-2.5 py-1 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                categoryFilter === tab.id
                  ? 'bg-white text-[#111113] border border-[#E4E4E7]'
                  : 'text-[#52525B] hover:text-[#111113] border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 rounded-lg border border-[#E6E6E8] bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[14px] font-medium text-[#111113]">No activity entries</p>
            <p className="mt-1 text-[13px] text-[#71717A]">
              Actions taken across Bharat AI CRM will appear here automatically.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#F0F0F2]">
            {filtered.map((item) => (
              <li
                key={item.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-[13.5px] font-medium text-[#111113]">{item.title}</span>
                    <span aria-hidden="true" className="text-[#D4D4D8]">
                      ·
                    </span>
                    <span className="text-[12.5px] text-[#71717A]">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[13px] text-[#52525B] break-words">{item.detail}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0 text-[12px] text-[#71717A]">
                  <span>{item.actor}</span>
                  <span aria-hidden="true">·</span>
                  <time
                    dateTime={item.timestamp}
                    className="font-mono tabular-nums whitespace-nowrap"
                  >
                    {formatTimestamp(item.timestamp)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
