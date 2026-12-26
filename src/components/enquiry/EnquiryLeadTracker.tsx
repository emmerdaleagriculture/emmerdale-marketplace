'use client';

import { useEffect } from 'react';
import type { EnquiryCategory } from '@/lib/enquiryCategories';

/**
 * Counts a saved hay or tractor-hire enquiry as a lead in GA4: the same
 * `generate_lead` the /start thank-you page sends (CompleteTracker), which is
 * what the Backlinks tab reads as a page's lead rate. Without it those pages
 * looked as if they earned nothing.
 *
 * GA4 only, on purpose. The Meta pixel's Lead and the Ads conversion steer ad
 * spend, and widening what they count is a decision about the ads.
 *
 * gtag loads lazily, so retry briefly until it exists.
 */
export function EnquiryLeadTracker({ category }: { category: EnquiryCategory }) {
  useEffect(() => {
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'generate_lead', { event_category: `enquiry_${category}` });
      } else if (tries++ < 40) {
        timer = setTimeout(tick, 500);
      }
    };
    // Deferred, so React's development double-mount cancels the first run
    // rather than counting the enquiry twice.
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, [category]);
  return null;
}
