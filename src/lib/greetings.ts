export type TimePeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface DynamicGreeting {
  id: string;
  period: TimePeriod;
  prefix: string;
  highlightName: string;
  suffix: string;
  subtitle: string;
  contextLine: string;
}

interface GreetingTemplate {
  id: string;
  prefix: string;
  suffix?: string;
  subtitle: string;
}

const TEMPLATES_BY_PERIOD: Record<TimePeriod, GreetingTemplate[]> = {
  morning: [
    {
      id: 'morning-1',
      prefix: 'Good morning, ',
      subtitle: 'Ready to line up today’s customer follow-ups?',
    },
    {
      id: 'morning-2',
      prefix: 'A calm start, ',
      subtitle: 'Speak a reminder and we’ll prepare the message in seconds.',
    },
    {
      id: 'morning-3',
      prefix: 'Ready for the day, ',
      suffix: '?',
      subtitle: 'Who should we check in with first this morning?',
    },
    {
      id: 'morning-4',
      prefix: 'Good to see you, ',
      subtitle: 'Turn a quick voice note into a scheduled customer follow-up.',
    },
  ],
  afternoon: [
    {
      id: 'afternoon-1',
      prefix: 'Good afternoon, ',
      subtitle: 'Who’s next on your customer follow-up list?',
    },
    {
      id: 'afternoon-2',
      prefix: 'Right on cue, ',
      subtitle: 'Speak or type to draft and schedule your next reminder.',
    },
    {
      id: 'afternoon-3',
      prefix: 'Welcome back, ',
      subtitle: 'Keep every customer conversation moving effortlessly.',
    },
    {
      id: 'afternoon-4',
      prefix: 'What’s next, ',
      suffix: '?',
      subtitle: 'Say who to follow up with and we’ll prepare the draft.',
    },
  ],
  evening: [
    {
      id: 'evening-1',
      prefix: 'Good evening, ',
      subtitle: 'Wrap up loose ends with a quick voice reminder.',
    },
    {
      id: 'evening-2',
      prefix: 'Wrapping up, ',
      suffix: '?',
      subtitle: 'Schedule tomorrow’s follow-ups before you sign off.',
    },
    {
      id: 'evening-3',
      prefix: 'Still in flow, ',
      subtitle: 'Queue up a customer reminder for tomorrow morning.',
    },
    {
      id: 'evening-4',
      prefix: 'Clear the desk, ',
      subtitle: 'Speak a quick note now so nothing slips tomorrow.',
    },
  ],
  night: [
    {
      id: 'night-1',
      prefix: 'Working late, ',
      suffix: '?',
      subtitle: 'Draft a reminder now and schedule it for morning.',
    },
    {
      id: 'night-2',
      prefix: 'Quiet hours, ',
      subtitle: 'Speak a quick note—we’ll hold delivery until morning.',
    },
    {
      id: 'night-3',
      prefix: 'Good to see you, ',
      subtitle: 'Capture a customer follow-up while it’s fresh on your mind.',
    },
  ],
};

export function getTimePeriod(now: Date = new Date()): TimePeriod {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

export function getGreetingVariantCount(now: Date = new Date()): number {
  return TEMPLATES_BY_PERIOD[getTimePeriod(now)].length;
}

export function formatHeroContextLine(
  now: Date,
  followupCount: number,
  scheduledCount: number
): string {
  const datePart = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const parts: string[] = [datePart];
  if (followupCount > 0) {
    parts.push(`${followupCount} follow-up${followupCount === 1 ? '' : 's'} pending`);
  }
  if (scheduledCount > 0) {
    parts.push(`${scheduledCount} scheduled`);
  }
  return parts.join(' · ');
}

export function getDynamicGreeting(params: {
  senderName: string;
  followupCount?: number;
  scheduledCount?: number;
  variantIndex?: number;
  now?: Date;
}): DynamicGreeting {
  const now = params.now ?? new Date();
  const period = getTimePeriod(now);
  const templates = TEMPLATES_BY_PERIOD[period];
  const rawIndex = params.variantIndex ?? 0;
  const normalizedIndex = ((rawIndex % templates.length) + templates.length) % templates.length;
  const chosen = templates[normalizedIndex];
  const cleanName = params.senderName.trim() || 'there';

  return {
    id: chosen.id,
    period,
    prefix: chosen.prefix,
    highlightName: cleanName,
    suffix: chosen.suffix ?? '',
    subtitle: chosen.subtitle,
    contextLine: formatHeroContextLine(
      now,
      params.followupCount ?? 0,
      params.scheduledCount ?? 0
    ),
  };
}
