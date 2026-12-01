'use client';

import { useEffect, useState } from 'react';
import { appPlatform, isNativeApp } from '@/lib/app/isApp';
import { appVersionFromUserAgent, isOlderVersion } from '@/lib/appMode';
import { pushPermission, pushSupported, pushTurnedOff, registerPush } from '@/lib/app/push';
import { PUSH_ASKED_COOKIE, PUSH_OFFERED_KEY, rememberAsked } from '@/lib/app/onboardingCookies';
import { ANDROID_APP_URL, IOS_APP_URL, LATEST_APP_VERSION } from '@/lib/site';
import ui from '@/app/(frontend)/app/app-ui.module.css';
import s from './appNudge.module.css';

/**
 * One card above the tab bar when the app opens, at most one of:
 *
 *   update   This frame is older than the store's (LATEST_APP_VERSION), or
 *            has no push plugin at all (1.0.0). "Later" hides it for three
 *            days, then it comes back until they update.
 *   push     The frame can send notifications and this phone has never been
 *            asked: everyone who updated from 1.0.0, where the onboarding
 *            "Turn on" could do nothing. Asked once per device; the system
 *            prompt only shows from "Turn on".
 *
 * Signed-in tab screens only (AppShell): never over onboarding, sign-in or
 * the job flow.
 */
type Nudge = { kind: 'update'; store: string; url: string } | { kind: 'push' };

const UPDATE_LATER_KEY = 'ea_update_later';
const LATER_MS = 3 * 24 * 60 * 60 * 1000;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

/** "Later" on the update card counts for this version only, for three days. */
function updateSnoozed(latest: string): boolean {
  const [version, at] = (read(UPDATE_LATER_KEY) ?? '').split('@');
  return version === latest && Date.now() - Number(at) < LATER_MS;
}

/**
 * Once per app session: AppShell remounts this whenever someone comes back
 * to the tabs (from the job flow, say), and the update card is a reminder,
 * not something to meet on every hop.
 */
const SESSION_KEY = 'ea_update_shown';
function shownThisSession(): boolean {
  try {
    if (sessionStorage.getItem(SESSION_KEY) === '1') return true;
    sessionStorage.setItem(SESSION_KEY, '1');
  } catch {}
  return false;
}

async function decide(): Promise<Nudge | null> {
  if (!isNativeApp()) return null;
  const platform = appPlatform();
  if (platform !== 'ios' && platform !== 'android') return null;
  const latest = LATEST_APP_VERSION[platform];
  const version = appVersionFromUserAgent(navigator.userAgent);
  const outdated = isOlderVersion(version, latest) || !pushSupported();
  if (outdated) {
    if (updateSnoozed(latest) || shownThisSession()) return null;
    return platform === 'ios'
      ? { kind: 'update', store: 'the App Store', url: IOS_APP_URL }
      : { kind: 'update', store: 'Google Play', url: ANDROID_APP_URL };
  }
  if (read(PUSH_OFFERED_KEY) === '1' || pushTurnedOff()) return null;
  // Granted already registers on every open; denied is the phone's Settings.
  return (await pushPermission()) === 'prompt' ? { kind: 'push' } : null;
}

export function AppNudge() {
  const [nudge, setNudge] = useState<Nudge | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    // A beat after the screen settles, so it arrives rather than flashes.
    const t = setTimeout(() => {
      decide()
        .then((n) => live && setNudge(n))
        .catch(() => {});
    }, 1200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, []);

  if (!nudge) return null;

  if (nudge.kind === 'update') {
    const later = () => {
      write(UPDATE_LATER_KEY, `${LATEST_APP_VERSION[appPlatform() as 'ios' | 'android']}@${Date.now()}`);
      setNudge(null);
    };
    return (
      <aside className={s.nudge} role="dialog" aria-labelledby="nudge-title">
        <p id="nudge-title" className={s.title}>
          A new version of the app is out
        </p>
        <p className={ui.cardSub}>
          Update from {nudge.store} to get notifications the moment a job, a price or a message comes in.
        </p>
        <div className={s.buttons}>
          {/* Not one of the frame's allowNavigation hosts, so Capacitor hands
              it to the system, which opens the store app. No target: a new
              window is not something the frame does. */}
          <a className={`${ui.btn} ${ui.btnPrimary}`} href={nudge.url} onClick={later}>
            Update
          </a>
          <button type="button" className={`${ui.btn} ${ui.btnText}`} onClick={later}>
            Later
          </button>
        </div>
      </aside>
    );
  }

  const done = () => {
    write(PUSH_OFFERED_KEY, '1');
    rememberAsked(PUSH_ASKED_COOKIE);
    setNudge(null);
  };
  const turnOn = async () => {
    setBusy(true);
    try {
      await registerPush({ ask: true });
    } finally {
      done();
    }
  };
  return (
    <aside className={s.nudge} role="dialog" aria-labelledby="nudge-title">
      <p id="nudge-title" className={s.title}>
        The app can send notifications now
      </p>
      <p className={ui.cardSub}>
        Hear the moment a job, a price or a message comes in. You can turn them off any time in Account.
      </p>
      <div className={s.buttons}>
        <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={turnOn} disabled={busy}>
          {busy ? 'One moment…' : 'Turn on notifications'}
        </button>
        <button type="button" className={`${ui.btn} ${ui.btnText}`} onClick={done} disabled={busy}>
          Not now
        </button>
      </div>
    </aside>
  );
}
