const mockAskAdminReport = jest.fn();
jest.mock('@/lib/adminReport', () => ({
  askAdminReport: (...args: unknown[]) => mockAskAdminReport(...args),
}));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/admin-report/route';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/admin-report', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

describe('POST /api/admin-report', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('inoltra messaggio e cronologia al motore e propaga la risposta', async () => {
    mockAskAdminReport.mockResolvedValue('Mario Rossi ha prenotato un Taglio.');

    const res = await POST(
      makeRequest({
        message: 'chi ha prenotato un taglio?',
        history: [{ role: 'user', text: 'ciao' }],
      })
    );

    expect(mockAskAdminReport).toHaveBeenCalledWith(
      [{ role: 'user', text: 'ciao' }],
      'chi ha prenotato un taglio?'
    );
    expect(await res.json()).toEqual({ reply: 'Mario Rossi ha prenotato un Taglio.' });
  });

  it('usa una cronologia vuota di default se non passata', async () => {
    mockAskAdminReport.mockResolvedValue('risposta');

    await POST(makeRequest({ message: 'chi ha prenotato oggi?' }));

    expect(mockAskAdminReport).toHaveBeenCalledWith([], 'chi ha prenotato oggi?');
  });

  it('risponde 400 senza chiamare il motore se il messaggio e vuoto', async () => {
    const res = await POST(makeRequest({ message: '' }));

    expect(res.status).toBe(400);
    expect(mockAskAdminReport).not.toHaveBeenCalled();
  });

  it('risponde 500 se il motore lancia un errore', async () => {
    mockAskAdminReport.mockRejectedValue(new Error('boom'));

    const res = await POST(makeRequest({ message: 'chi ha prenotato?' }));

    expect(res.status).toBe(500);
  });
});
