/** Per-device memories of the one-time onboarding screens (a year each). */
export const PUSH_ASKED_COOKIE = 'ea_push_asked';
export const SITE_ASKED_COOKIE = 'ea_site_asked';
/**
 * localStorage: this device has been offered notifications by an app that
 * can send them. Separate from PUSH_ASKED_COOKIE, which 1.0.0 also set
 * when its "Turn on" could do nothing (AppNudge asks those again).
 */
export const PUSH_OFFERED_KEY = 'ea_push_offered';

export function rememberAsked(name: string) {
  try {
    document.cookie = `${name}=1; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  } catch {}
}
