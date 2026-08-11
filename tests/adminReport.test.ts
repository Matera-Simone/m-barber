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

const mockListConfirmedAppointments = jest.fn();
jest.mock('@/lib/appointments', () => ({
  listConfirmedAppointments: (...args: unknown[]) => mockListConfirmedAppointments(...args),
}));

import { askAdminReport } from '@/lib/adminReport';

const { mockSendMessage, mockChatsCreate } = jest.requireMock('@google/genai').__mocks;

const BUSINESS = { id: 'biz-1', timezone: 'Europe/Rome' };

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBusiness.mockResolvedValue(BUSINESS);
  mockListRecentAppointmentEvents.mockResolvedValue([]);
  mockListConfirmedAppointments.mockResolvedValue([]);
});

describe('askAdminReport', () => {
  it('risponde onestamente se il salone non e raggiungibile, senza chiamare Gemini', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await askAdminReport([], 'chi ha prenotato oggi?');

    expect(result).toMatch(/non e raggiungibile/i);
    expect(mockChatsCreate).not.toHaveBeenCalled();
  });

  it('bug corretto: il prompt include la data di oggi, senza la quale il modello non distingue passato e futuro', async () => {
    mockSendMessage.mockResolvedValue({ text: 'risposta' });

    await askAdminReport([], 'che prenotazione ho per domani?');

    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.config.systemInstruction).toContain('Oggi e\'');
    expect(createArgs.config.systemInstruction).toContain(BUSINESS.timezone);
  });

  it('il prompt chiede una tabella markdown per gli elenchi di prenotazioni, non prosa con asterischi', async () => {
    mockSendMessage.mockResolvedValue({ text: 'risposta' });

    await askAdminReport([], 'che prenotazione ho per domani?');

    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.config.systemInstruction).toContain('| Cliente | Numero | Servizio | Orario |');
    expect(createArgs.config.systemInstruction).toContain('| --- | --- | --- | --- |');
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

  it('bug corretto: include le prenotazioni attuali nel prompt, non solo lo storico degli eventi', async () => {
    // Bug reale riprodotto: una domanda su una prenotazione esistente ma
    // creata prima che il log eventi esistesse ("c'e' una prenotazione
    // domani?") veniva rifiutata perche' il motore vedeva solo lo storico
    // (vuoto), mai lo stato attuale delle prenotazioni.
    mockListConfirmedAppointments.mockResolvedValue([
      {
        id: 'appt-1',
        serviceName: 'Shampoo e Taglio',
        phoneNumber: '391234567890',
        clientName: 'Mario Rossi',
        startTime: '2026-08-11T10:30:00.000Z',
        endTime: '2026-08-11T11:00:00.000Z',
      },
    ]);
    mockSendMessage.mockResolvedValue({ text: 'Sì, Mario Rossi ha uno Shampoo e Taglio domani.' });

    const result = await askAdminReport([], 'c-e una prenotazione domani?');

    expect(result).toBe('Sì, Mario Rossi ha uno Shampoo e Taglio domani.');
    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.config.systemInstruction).toContain('Mario Rossi');
    expect(createArgs.config.systemInstruction).toContain('Shampoo e Taglio');
    expect(createArgs.config.systemInstruction).toContain('prenotazioni attuali');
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
