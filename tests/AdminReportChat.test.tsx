/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminReportChat from '@/app/components/AdminReportChat';

function mockFetchOnce(body: unknown, ok = true) {
  global.fetch = jest.fn(() => Promise.resolve({ ok, json: async () => body } as Response));
}

beforeEach(() => {
  // jsdom non implementa scrollIntoView: senza questo polyfill,
  // l'autoscroll del componente farebbe esplodere il test.
  Element.prototype.scrollIntoView = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('AdminReportChat', () => {
  it('mostra un suggerimento quando non ci sono ancora messaggi', () => {
    render(<AdminReportChat />);

    expect(screen.getByText(/chi ha cancellato ieri/i)).toBeInTheDocument();
  });

  it('invia il messaggio, mostra la risposta e la cronologia vuota al primo turno', async () => {
    mockFetchOnce({ reply: 'Mario Rossi ha prenotato un Taglio ieri.' });
    const user = userEvent.setup();
    render(<AdminReportChat />);

    await user.type(screen.getByPlaceholderText(/fai una domanda/i), 'chi ha prenotato ieri?');
    await user.click(screen.getByLabelText('Invia'));

    expect(await screen.findByText('Mario Rossi ha prenotato un Taglio ieri.')).toBeInTheDocument();
    const [, options] = (global.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(options.body)).toEqual({ message: 'chi ha prenotato ieri?', history: [] });
  });

  it('renderizza una risposta in formato tabella come una vera tabella HTML, non testo grezzo con pipe', async () => {
    mockFetchOnce({
      reply:
        '### Domani, 12-08-2026\n\n| Cliente | Numero | Servizio | Orario |\n| --- | --- | --- | --- |\n| Mario Rossi | +391234567890 | Taglio | 11:00 |',
    });
    const user = userEvent.setup();
    render(<AdminReportChat />);

    await user.type(screen.getByPlaceholderText(/fai una domanda/i), 'che prenotazione ho per domani?');
    await user.click(screen.getByLabelText('Invia'));

    expect(await screen.findByText('Domani, 12-08-2026')).toBeInTheDocument();
    const table = document.querySelector('table');
    expect(table).not.toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Cliente' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Mario Rossi' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '+391234567890' })).toBeInTheDocument();
    // Il markdown grezzo (pipe, dashes della riga di separazione) non deve
    // mai comparire alla lettera: e' il bug che questo fix corregge.
    expect(screen.queryByText(/\| Cliente \|/)).not.toBeInTheDocument();
  });

  it('al turno successivo manda la cronologia accumulata', async () => {
    mockFetchOnce({ reply: 'Nessuno.' });
    const user = userEvent.setup();
    render(<AdminReportChat />);

    await user.type(screen.getByPlaceholderText(/fai una domanda/i), 'chi ha prenotato ieri?');
    await user.click(screen.getByLabelText('Invia'));
    await screen.findByText('Nessuno.');

    mockFetchOnce({ reply: 'Anche oggi nessuno.' });
    await user.type(screen.getByPlaceholderText(/fai una domanda/i), 'e oggi?');
    await user.click(screen.getByLabelText('Invia'));

    await screen.findByText('Anche oggi nessuno.');
    const [, options] = (global.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(options.body)).toEqual({
      message: 'e oggi?',
      history: [
        { role: 'user', text: 'chi ha prenotato ieri?' },
        { role: 'model', text: 'Nessuno.' },
      ],
    });
  });

  it('bug da prevenire: se il server risponde con un errore, lo mostra invece di dire comunque qualcosa', async () => {
    mockFetchOnce({ error: 'Si e verificato un problema, riprova.' }, false);
    const user = userEvent.setup();
    render(<AdminReportChat />);

    await user.type(screen.getByPlaceholderText(/fai una domanda/i), 'chi ha prenotato?');
    await user.click(screen.getByLabelText('Invia'));

    expect(await screen.findByText('Si e verificato un problema, riprova.')).toBeInTheDocument();
  });

  it('mostra un errore se la richiesta fallisce a livello di rete', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    const user = userEvent.setup();
    render(<AdminReportChat />);

    await user.type(screen.getByPlaceholderText(/fai una domanda/i), 'chi ha prenotato?');
    await user.click(screen.getByLabelText('Invia'));

    expect(await screen.findByText(/connessione persa/i)).toBeInTheDocument();
  });

  it('il bottone invio resta disabilitato a campo vuoto', () => {
    render(<AdminReportChat />);

    expect(screen.getByLabelText('Invia')).toBeDisabled();
  });

  it('disabilita il bottone invio mentre una richiesta e in corso, cosi non parte un secondo invio', async () => {
    let resolveFetch: (value: Response) => void = () => {};
    global.fetch = jest.fn(
      () => new Promise<Response>((resolve) => { resolveFetch = resolve; })
    );
    const user = userEvent.setup();
    render(<AdminReportChat />);

    await user.type(screen.getByPlaceholderText(/fai una domanda/i), 'chi ha prenotato?');
    await user.click(screen.getByLabelText('Invia'));

    await waitFor(() => expect(screen.getByLabelText('Invia')).toBeDisabled());
    expect(global.fetch).toHaveBeenCalledTimes(1);

    resolveFetch({ ok: true, json: async () => ({ reply: 'risposta' }) } as Response);
    await screen.findByText('risposta');
  });
});
