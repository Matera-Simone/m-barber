const mockAskReceptionist = jest.fn();
jest.mock('@/lib/ai', () => ({
  askReceptionist: (...args: unknown[]) => mockAskReceptionist(...args),
  getVisibleHistory: jest.fn(),
}));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/webchat/route';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/webchat', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

describe('POST /api/webchat', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('propaga reply, awaitingConfirmation e bookingConfirmed dalla risposta del motore', async () => {
    mockAskReceptionist.mockResolvedValue({
      reply: 'Libero alle 10, ti va bene?',
      awaitingConfirmation: true,
      bookingConfirmed: null,
    });

    const res = await POST(makeRequest({ phone: '391234567890', message: 'Sei libero alle 10?' }));

    expect(mockAskReceptionist).toHaveBeenCalledWith({
      from: '391234567890',
      text: 'Sei libero alle 10?',
    });
    expect(await res.json()).toEqual({
      reply: 'Libero alle 10, ti va bene?',
      awaitingConfirmation: true,
      bookingConfirmed: null,
    });
  });

  it('propaga bookingConfirmed quando il turno ha eseguito una scrittura reale', async () => {
    mockAskReceptionist.mockResolvedValue({
      reply: 'Prenotato!',
      awaitingConfirmation: false,
      bookingConfirmed: { service: 'Taglio', dateTime: '01/08/2026, 10:00', action: 'created' },
    });

    const res = await POST(makeRequest({ phone: '391234567890', message: 'Si, confermo' }));

    expect(await res.json()).toEqual({
      reply: 'Prenotato!',
      awaitingConfirmation: false,
      bookingConfirmed: { service: 'Taglio', dateTime: '01/08/2026, 10:00', action: 'created' },
    });
  });

  it('risponde 400 senza chiamare il motore se il payload non e valido', async () => {
    const res = await POST(makeRequest({ phone: '123', message: '' }));

    expect(mockAskReceptionist).not.toHaveBeenCalled();
    expect(res.status).toBe(400);
  });
});
