const mockCheckCalendarConnection = jest.fn();
jest.mock('@/lib/calendar', () => ({
  checkCalendarConnection: (...args: unknown[]) => mockCheckCalendarConnection(...args),
}));

import { getSystemStatus } from '@/lib/systemStatus';

describe('getSystemStatus', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('riflette lo stato del controllo Calendar', async () => {
    mockCheckCalendarConnection.mockResolvedValue(false);

    const result = await getSystemStatus({} as Parameters<typeof getSystemStatus>[0]);

    expect(result).toEqual({ calendarConnected: false });
  });

  it('un controllo di connessione che non risponde in tempo diventa false, non blocca la pagina', async () => {
    jest.useFakeTimers();
    try {
      mockCheckCalendarConnection.mockReturnValue(new Promise(() => {})); // non si risolve mai

      const resultPromise = getSystemStatus({} as Parameters<typeof getSystemStatus>[0]);
      await jest.advanceTimersByTimeAsync(5000);
      const result = await resultPromise;

      expect(result.calendarConnected).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});
