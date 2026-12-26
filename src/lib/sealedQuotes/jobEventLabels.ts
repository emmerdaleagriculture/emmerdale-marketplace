/**
 * The job event log's membership events, in the names people see. The stored
 * codes predate the renaming (MEMBERSHIP_NAMES): 'premium' in them is any
 * paid member, or Pro where Premium (internal 'open') went first. Mapped on
 * display, so events already logged read right too.
 */
const EVENTS: Record<string, string> = {
  premium_window: 'members_window',
  premium_invited: 'pro_invited',
  premium_untapped: 'member_untapped',
  premium_unanswered: 'member_unanswered',
};

const REASONS: Record<string, string> = {
  open_first_answered: 'Premium members had all priced, passed or not responded',
  open_first_timeout: 'Premium members’ first look ran out',
};

export function jobEventLabel(eventType: string): string {
  return EVENTS[eventType] ?? eventType;
}

export function jobEventReason(reason: string | null): string {
  if (!reason) return '—';
  return REASONS[reason] ?? reason.replace(/^premium member /, 'member ');
}
