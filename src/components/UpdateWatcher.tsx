'use client';

// Keeps a phone on the newest version without a manual refresh. When the tab comes back to the
// front (or every 10 minutes while open) it asks /api/version which code is live. If that is not the
// code this page was built with, it reloads once. It never reloads while the tab is hidden or while
// you are typing in a field.
import { useEffect } from 'react';

const BUILT_WITH = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev';

export function UpdateWatcher() {
  useEffect(() => {
    if (BUILT_WITH === 'dev') return;
    let busy = false;
    async function check() {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) return;
        const { id } = (await res.json()) as { id?: string };
        const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
        if (id && id !== BUILT_WITH && !typing) window.location.reload();
      } catch {
        // offline or a blip: try again at the next check
      } finally {
        busy = false;
      }
    }
    const onVisible = () => void check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    const timer = window.setInterval(() => void check(), 10 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
      window.clearInterval(timer);
    };
  }, []);
  return null;
}
