const mockParseIncomingMessage = jest.fn();
const mockSendWhatsAppMessage = jest.fn();
jest.mock('@/lib/whatsapp', () => ({
  parseIncomingMessage: (...args: unknown[]) => mockParseIncomingMessage(...args),
  sendWhatsAppMessage: (...args: unknown[]) => mockSendWhatsAppMessage(...args),
}));

const mockAskReceptionist = jest.fn();
jest.mock('@/lib/ai', () => ({
  askReceptionist: (...args: unknown[]) => mockAskReceptionist(...args),
}));

const mockClaimMessage = jest.fn();
jest.mock('@/lib/processedMessages', () => ({
  claimMessage: (...args: unknown[]) => mockClaimMessage(...args),
}));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/whatsapp/webhook/route';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/whatsapp/webhook', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

describe('POST /api/whatsapp/webhook', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('ignora un payload che non e un messaggio (es. stato di consegna), senza controllare duplicati', async () => {
    mockParseIncomingMessage.mockReturnValue(null);

    const res = await POST(makeRequest({}));

    expect(await res.json()).toEqual({ status: 'ignored' });
    expect(mockClaimMessage).not.toHaveBeenCalled();
    expect(mockAskReceptionist).not.toHaveBeenCalled();
  });

  it('bug riprodotto: un retry di Meta dello stesso messaggio viene ignorato silenziosamente, senza rieseguire askReceptionist', async () => {
    mockParseIncomingMessage.mockReturnValue({
      from: '391234567890',
      text: 'Si, confermo',
      id: 'wamid.retry',
    });
    mockClaimMessage.mockResolvedValue('duplicate');

    const res = await POST(makeRequest({}));

    expect(mockClaimMessage).toHaveBeenCalledWith('wamid.retry');
    expect(mockAskReceptionist).not.toHaveBeenCalled();
    expect(mockSendWhatsAppMessage).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ status: 'duplicate' });
  });

  it('un messaggio mai visto prima procede normalmente e invia la risposta', async () => {
    mockParseIncomingMessage.mockReturnValue({
      from: '391234567890',
      text: 'Ciao',
      id: 'wamid.nuovo',
    });
    mockClaimMessage.mockResolvedValue('new');
    mockAskReceptionist.mockResolvedValue({
      reply: 'Ciao! Come posso aiutarti?',
      awaitingConfirmation: false,
      bookingConfirmed: null,
    });

    const res = await POST(makeRequest({}));

    expect(mockAskReceptionist).toHaveBeenCalledWith({
      from: '391234567890',
      text: 'Ciao',
      id: 'wamid.nuovo',
    });
    expect(mockSendWhatsAppMessage).toHaveBeenCalledWith('391234567890', 'Ciao! Come posso aiutarti?');
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('un errore tecnico nel controllo di deduplicazione non blocca il messaggio (fail open)', async () => {
    mockParseIncomingMessage.mockReturnValue({
      from: '391234567890',
      text: 'Ciao',
      id: 'wamid.errore-dedup',
    });
    mockClaimMessage.mockResolvedValue('error');
    mockAskReceptionist.mockResolvedValue({
      reply: 'Ciao!',
      awaitingConfirmation: false,
      bookingConfirmed: null,
    });

    const res = await POST(makeRequest({}));

    expect(mockAskReceptionist).toHaveBeenCalled();
    expect(mockSendWhatsAppMessage).toHaveBeenCalled();
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('risponde comunque 200 se qualcosa esplode, per non far ritentare Meta all-infinito', async () => {
    mockParseIncomingMessage.mockImplementation(() => {
      throw new Error('boom');
    });

    const res = await POST(makeRequest({}));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'error' });
  });
});
