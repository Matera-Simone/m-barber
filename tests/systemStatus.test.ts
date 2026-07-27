const mockCheckWhatsAppConnection = jest.fn();
jest.mock('@/lib/whatsapp', () => ({
  checkWhatsAppConnection: (...args: unknown[]) => mockCheckWhatsAppConnection(...args),
}));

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

  it('combina i tre controlli (whatsapp, calendar, ultimo messaggio) in un unico stato', async () => {
    mockCheckWhatsAppConnection.mockResolvedValue(true);
    mockCheckCalendarConnection.mockResolvedValue(false);
    mockGetLastProcessedMessageAt.mockResolvedValue('2026-07-27T10:00:00.000Z');

    const result = await getSystemStatus();

    expect(result).toEqual({
      whatsappConnected: true,
      calendarConnected: false,
      lastMessageAt: '2026-07-27T10:00:00.000Z',
    });
  });

  it('un controllo di connessione che non risponde in tempo diventa false, non blocca la pagina', async () => {
    jest.useFakeTimers();
    try {
      mockCheckWhatsAppConnection.mockReturnValue(new Promise(() => {})); // non si risolve mai
      mockCheckCalendarConnection.mockResolvedValue(true);
      mockGetLastProcessedMessageAt.mockResolvedValue(null);

      const resultPromise = getSystemStatus();
      await jest.advanceTimersByTimeAsync(5000);
      const result = await resultPromise;

      expect(result.whatsappConnected).toBe(false);
      expect(result.calendarConnected).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
