import { todayRangeIso } from '@/lib/recentAppointments';

describe('todayRangeIso', () => {
  it('restituisce un range di 24 ore, dove la fine coincide con l-inizio del giorno dopo', () => {
    const { startIso, endIso } = todayRangeIso('Europe/Rome');

    const diffMs = new Date(endIso).getTime() - new Date(startIso).getTime();
    // 23h-25h, non esattamente 24h: un giorno di calendario a cavallo del
    // cambio dell'ora legale non dura sempre 24 ore reali.
    expect(diffMs).toBeGreaterThanOrEqual(23 * 60 * 60_000);
    expect(diffMs).toBeLessThanOrEqual(25 * 60 * 60_000);
  });

  it('l-inizio del range e nel passato o adesso, non nel futuro (e sempre a mezzanotte nel fuso indicato)', () => {
    const { startIso } = todayRangeIso('Europe/Rome');

    expect(new Date(startIso).getTime()).toBeLessThanOrEqual(Date.now());

    const localMidnight = new Date(startIso).toLocaleTimeString('it-IT', {
      timeZone: 'Europe/Rome',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    expect(localMidnight).toBe('00:00');
  });

  it('bug da prevenire: due fusi orari diversi producono range diversi per lo stesso istante', () => {
    const rome = todayRangeIso('Europe/Rome');
    const tokyo = todayRangeIso('Asia/Tokyo');

    expect(rome.startIso).not.toBe(tokyo.startIso);
  });
});
