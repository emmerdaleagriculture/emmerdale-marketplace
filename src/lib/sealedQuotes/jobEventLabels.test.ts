import { describe, expect, it } from 'vitest';
import { jobEventLabel, jobEventReason } from './jobEventLabels';

describe('job event labels', () => {
  it('never shows the internal tier names', () => {
    expect(jobEventLabel('premium_invited')).toBe('pro_invited');
    expect(jobEventReason('open_first_timeout')).toBe('Premium members’ first look ran out');
    expect(jobEventReason('premium member did not tap the text within 2h')).toBe(
      'member did not tap the text within 2h',
    );
  });

  it('leaves everything else alone', () => {
    expect(jobEventLabel('market_opened')).toBe('market_opened');
    expect(jobEventReason('Premium: 3%, card costs paid by us')).toBe('Premium: 3%, card costs paid by us');
    expect(jobEventReason(null)).toBe('—');
  });
});
