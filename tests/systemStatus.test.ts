const mockCheckCalendarConnection = jest.fn();
jest.mock('@/lib/calendar', () => ({
  checkCalendarConnection: (...args: unknown[]) => mockCheckCalendarConnection(...args),
}));

const mockGetLastProcessedMessageAt = jest.fn();
jest.mock('@/lib/processedMessages', () => ({
  getLastProcessedMessageAt: (...args: unknown[]) => mockGetLastProcessedMessageAt(...args),
}));

import { getSystemStatus } from '@/lib/systemStatus';

describe('getSystemStatus', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('combina i due controlli (calendar, ultimo messaggio) in un unico stato', async () => {
    mockCheckCalendarConnection.mockResolvedValue(false);
    mockGetLastProcessedMessageAt.mockResolvedValue('2026-07-27T10:00:00.000Z');

    const result = await getSystemStatus({} as Parameters<typeof getSystemStatus>[0]);

    expect(result).toEqual({
      calendarConnected: false,
      lastMessageAt: '2026-07-27T10:00:00.000Z',
    });
  });

  it('un controllo di connessione che non risponde in tempo diventa false, non blocca la pagina', async () => {
    jest.useFakeTimers();
    try {
      mockCheckCalendarConnection.mockReturnValue(new Promise(() => {})); // non si risolve mai
      mockGetLastProcessedMessageAt.mockResolvedValue(null);

      const resultPromise = getSystemStatus({} as Parameters<typeof getSystemStatus>[0]);
      await jest.advanceTimersByTimeAsync(5000);
      const result = await resultPromise;

      expect(result.calendarConnected).toBe(false);
      expect(result.lastMessageAt).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});
