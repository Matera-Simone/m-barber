jest.mock('@google/genai', () => {
  const mockSendMessage = jest.fn();
  const mockChatsCreate = jest.fn(() => ({ sendMessage: mockSendMessage }));
  return {
    GoogleGenAI: jest.fn().mockImplementation(() => ({
      chats: { create: mockChatsCreate },
    })),
    __mocks: { mockSendMessage, mockChatsCreate },
  };
});

const mockGetBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
}));

const mockListRecentAppointmentEvents = jest.fn();
jest.mock('@/lib/appointmentEvents', () => ({
  listRecentAppointmentEvents: (...args: unknown[]) => mockListRecentAppointmentEvents(...args),
}));

import { askAdminReport } from '@/lib/adminReport';

const { mockSendMessage, mockChatsCreate } = jest.requireMock('@google/genai').__mocks;

const BUSINESS = { id: 'biz-1', timezone: 'Europe/Rome' };

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBusiness.mockResolvedValue(BUSINESS);
  mockListRecentAppointmentEvents.mockResolvedValue([]);
});

describe('askAdminReport', () => {
  it('risponde onestamente se il salone non e raggiungibile, senza chiamare Gemini', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await askAdminReport([], 'chi ha prenotato oggi?');

    expect(result).toMatch(/non e raggiungibile/i);
    expect(mockChatsCreate).not.toHaveBeenCalled();
  });

  it('include gli eventi recenti (tradotti in etichette leggibili) nel system prompt', async () => {
    mockListRecentAppointmentEvents.mockResolvedValue([
      {
        eventType: 'created',
        actor: 'client_chat',
        phoneNumber: '391234567890',
        clientName: 'Mario Rossi',
        serviceName: 'Taglio',
        startTime: '2026-08-11T09:00:00.000Z',
        previousStartTime: null,
        createdAt: '2026-08-01T10:00:00.000Z',
      },
    ]);
    mockSendMessage.mockResolvedValue({ text: 'Mario Rossi ha prenotato un Taglio.' });

    const result = await askAdminReport([], 'chi ha prenotato un taglio?');

    expect(result).toBe('Mario Rossi ha prenotato un Taglio.');
    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.config.systemInstruction).toContain('Mario Rossi');
    expect(createArgs.config.systemInstruction).toContain('prenotato');
    expect(createArgs.config.systemInstruction).toContain('chat/WhatsApp');
  });

  it('distingue una correzione di bookkeeping dell-admin da una vera cancellazione del cliente', async () => {
    mockListRecentAppointmentEvents.mockResolvedValue([
      {
        eventType: 'cancelled',
        actor: 'admin',
        phoneNumber: '391234567890',
        clientName: 'Mario Rossi',
        serviceName: 'Taglio',
        startTime: '2026-08-11T09:00:00.000Z',
        previousStartTime: null,
        createdAt: '2026-08-01T10:00:00.000Z',
      },
    ]);
    mockSendMessage.mockResolvedValue({ text: 'risposta' });

    await askAdminReport([], 'chi ha cancellato?');

    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.config.systemInstruction).toContain('corretto dal professionista');
  });

  it('include l-orario precedente solo per gli eventi di spostamento', async () => {
    mockListRecentAppointmentEvents.mockResolvedValue([
      {
        eventType: 'rescheduled',
        actor: 'client_account',
        phoneNumber: '391234567890',
        clientName: 'Mario Rossi',
        serviceName: 'Taglio',
        startTime: '2026-08-11T10:00:00.000Z',
        previousStartTime: '2026-08-11T09:00:00.000Z',
        createdAt: '2026-08-01T10:00:00.000Z',
      },
    ]);
    mockSendMessage.mockResolvedValue({ text: 'risposta' });

    await askAdminReport([], 'chi ha spostato un appuntamento?');

    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.config.systemInstruction).toContain('orario_precedente');
    expect(createArgs.config.systemInstruction).toContain('area riservata');
  });

  it('passa la cronologia della conversazione a chats.create, mappata nel formato Content', async () => {
    mockSendMessage.mockResolvedValue({ text: 'risposta' });

    await askAdminReport(
      [
        { role: 'user', text: 'chi ha prenotato ieri?' },
        { role: 'model', text: 'Nessuno ieri.' },
      ],
      'e oggi?'
    );

    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.history).toEqual([
      { role: 'user', parts: [{ text: 'chi ha prenotato ieri?' }] },
      { role: 'model', parts: [{ text: 'Nessuno ieri.' }] },
    ]);
    expect(mockSendMessage).toHaveBeenCalledWith({ message: 'e oggi?' });
  });

  it('non inventa una risposta se Gemini non restituisce testo', async () => {
    mockSendMessage.mockResolvedValue({ text: '' });

    const result = await askAdminReport([], 'chi ha prenotato?');

    expect(result).toMatch(/non sono riuscito/i);
  });
});
