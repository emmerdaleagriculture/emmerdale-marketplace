import { describe, expect, it } from 'vitest';
import { ownNameAcross, ownNameIn, ownNameRefusal } from './ownName';

describe('ownNameIn', () => {
  it('finds a business name in a sign-off (21 Dec 2026)', () => {
    const body =
      'Good morning, Where would you like the cuttings tipped? Many thanks, Jo (Hollowfield Country Services)';
    expect(ownNameIn(body, { businessName: 'Hollowfield Country Services', contactName: 'Jo Pennick' })).toBe(
      'Hollowfield Country Services',
    );
  });

  it('ignores case, punctuation, Ltd and "& Sons"', () => {
    const who = { businessName: 'QX AGRICULTURAL & GROUNDWORK SERVICES LTD', contactName: null };
    expect(ownNameIn('Thanks, QX Agricultural and groundwork services', who)).toBeTruthy();
    expect(ownNameIn('A M Pellow here', { businessName: 'A M Pellow & Sons Ltd' })).toBeTruthy();
  });

  it('finds the first two words of a longer name, written as a name', () => {
    const who = { businessName: 'Brackley Agri Contracts', contactName: 'Sam Brackley' };
    expect(ownNameIn('Many thanks.\nBrackley Agri Contarcts.', who)).toBe('Brackley Agri');
    const little = { businessName: 'Little Tractor Paddock Care' };
    expect(ownNameIn('I only need a little tractor for this', little)).toBeNull();
    expect(ownNameIn('Thanks, Little Tractor', little)).toBe('Little Tractor');
  });

  it('finds a full contact name, or a signed surname', () => {
    expect(ownNameIn('Thanks\ndan halloway', { contactName: 'Dan Halloway' })).toBe('Dan Halloway');
    expect(ownNameIn('Regards, Rob Treverton', { businessName: 'R&J Treverton Ltd', contactName: 'R Treverton' })).toBe(
      'Rob Treverton',
    );
    expect(ownNameIn('Thanks, J. Vane-Tempest', { contactName: 'Jo Vane-tempest' })).toBeTruthy();
  });

  it('does not take an ordinary word that happens to be a surname', () => {
    const who = { businessName: 'Mark Clear', contactName: 'Mark Clear' };
    expect(ownNameIn('We can clear the paddock next week. Thanks, Mark', who)).toBeNull();
    expect(ownNameIn('Happy to help. Mark Clear', who)).toBeTruthy();
  });

  it('passes a message with no name in it, or a first name alone', () => {
    const who = { businessName: 'Hollowfield Country Services', contactName: 'Jo Pennick' };
    expect(ownNameIn('Is the gate wide enough for a tractor? Thanks, Jo', who)).toBeNull();
    expect(ownNameIn('anything', { businessName: null, contactName: null })).toBeNull();
    expect(ownNameIn('B', { businessName: 'B' })).toBeNull();
  });

  it('needs the first letter of the contact’s first name before a surname, and no sentence break', () => {
    const who = { contactName: 'Mark Clear' };
    expect(ownNameIn('Fine. Clear access is needed for the tractor', who)).toBeNull();
    expect(ownNameIn('Thanks, M. Clear', who)).toBe('M. Clear');
    expect(ownNameIn('Many thanks, Robbie Ashcombe', { contactName: 'Robert Ashcombe' })).toBe('Robbie Ashcombe');
  });

  it('leaves a business name made only of trade words, and a one-word name not written as a name', () => {
    expect(ownNameIn('How tall are the hedges?', { businessName: 'Hedges Ltd' })).toBeNull();
    expect(ownNameIn('Price includes paddock care', { businessName: 'Paddock Care Ltd' })).toBeNull();
    expect(ownNameIn('Mowing is best done dry', { businessName: 'Mowing Ltd' })).toBeNull();
    expect(ownNameIn('a zento job', { businessName: 'Zento' })).toBeNull();
    expect(ownNameIn('Thanks, Zento', { businessName: 'Zento' })).toBe('Zento');
    expect(ownNameIn('Thanks, Bryn', { businessName: 'Bryn', contactName: 'Bryn Tallow' })).toBeNull();
  });

  it('finds a name sent in two messages, but not one that was only in an older message', () => {
    const who = { businessName: 'Hollowfield Country Services', contactName: 'Jo Pennick' };
    expect(ownNameAcross('Country Services)', ['Many thanks, Jo (Hollowfield'], who)).toBeTruthy();
    expect(ownNameAcross('What time suits?', ['Thanks, Hollowfield Country Services'], who)).toBeNull();
  });

  it('names the words it found', () => {
    expect(ownNameRefusal('Hollowfield Country Services')).toMatch(/“Hollowfield Country Services”/);
  });
});
