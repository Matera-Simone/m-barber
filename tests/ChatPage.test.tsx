/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChatPage from '@/app/chat/page';

const PHONE = '391234567890';

function mockFetchResponses(responses: unknown[]) {
  let call = 0;
  global.fetch = jest.fn(() => {
    const body = responses[Math.min(call, responses.length - 1)];
    call += 1;
    return Promise.resolve({ ok: true, json: async () => body } as Response);
  });
}

describe('ChatPage', () => {
  beforeEach(() => {
    // jsdom non implementa scrollIntoView (bug noto, non specifico di
    // questo componente): senza questo polyfill, l'effetto di autoscroll
    // della chat lancerebbe un TypeError e smonterebbe l'intero albero.
    Element.prototype.scrollIntoView = jest.fn();
    localStorage.setItem('webchat-phone', PHONE);
    // Nessuna cronologia salvata: la chat parte vuota, il test scrive i
    // messaggi da zero. Ogni test sovrascrive fetch per il proprio POST.
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: async () => ({ messages: [] }) } as Response));
  });

  afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it('mostra le pillole di conferma sotto l-ultimo messaggio quando awaitingConfirmation e true', async () => {
    const user = userEvent.setup();
    render(<ChatPage />);

    mockFetchResponses([
      { reply: 'Libero alle 10, ti va bene?', awaitingConfirmation: true, bookingConfirmed: null },
    ]);

    await user.type(screen.getByPlaceholderText('Scrivi un messaggio…'), 'Sei libero alle 10?');
    await user.click(screen.getByLabelText('Invia'));

    expect(await screen.findByText('Sì, confermo')).toBeInTheDocument();
    expect(screen.getByText('No, altro orario')).toBeInTheDocument();
  });

  it('al tocco della pillola invia il testo esatto come un messaggio scritto a mano', async () => {
    const user = userEvent.setup();
    render(<ChatPage />);

    mockFetchResponses([
      { reply: 'Libero alle 10, ti va bene?', awaitingConfirmation: true, bookingConfirmed: null },
      { reply: 'Prenotato!', awaitingConfirmation: false, bookingConfirmed: null },
    ]);

    await user.type(screen.getByPlaceholderText('Scrivi un messaggio…'), 'Sei libero alle 10?');
    await user.click(screen.getByLabelText('Invia'));
    await screen.findByText('Sì, confermo');

    await user.click(screen.getByText('Sì, confermo'));

    await waitFor(() => {
      const lastCall = (global.fetch as jest.Mock).mock.calls.at(-1);
      expect(JSON.parse(lastCall[1].body)).toEqual({ phone: PHONE, message: 'Sì, confermo' });
    });
  });

  it('le pillole spariscono non appena arriva un nuovo messaggio, senza ricomparire su quello precedente', async () => {
    const user = userEvent.setup();
    render(<ChatPage />);

    mockFetchResponses([
      { reply: 'Libero alle 10, ti va bene?', awaitingConfirmation: true, bookingConfirmed: null },
      { reply: 'Prenotato!', awaitingConfirmation: false, bookingConfirmed: null },
    ]);

    await user.type(screen.getByPlaceholderText('Scrivi un messaggio…'), 'Sei libero alle 10?');
    await user.click(screen.getByLabelText('Invia'));
    await screen.findByText('Sì, confermo');

    await user.click(screen.getByText('Sì, confermo'));

    await waitFor(() => {
      // queryByText troverebbe anche il fumetto del cliente con lo stesso
      // testo (l'eco del messaggio appena inviato): la pillola e' un
      // <button>, il fumetto e' un <div>, il ruolo le distingue.
      expect(screen.queryByRole('button', { name: 'Sì, confermo' })).not.toBeInTheDocument();
    });
  });

  it('renderizza una card invece di un fumetto quando bookingConfirmed e presente', async () => {
    const user = userEvent.setup();
    render(<ChatPage />);

    mockFetchResponses([
      {
        reply: 'Prenotato!',
        awaitingConfirmation: false,
        bookingConfirmed: { service: 'Taglio', dateTime: '01/08/2026, 10:00', action: 'created' },
      },
    ]);

    await user.type(screen.getByPlaceholderText('Scrivi un messaggio…'), 'Si, confermo');
    await user.click(screen.getByLabelText('Invia'));

    expect(await screen.findByText('Taglio')).toBeInTheDocument();
    expect(screen.getByText('01/08/2026, 10:00')).toBeInTheDocument();
    // Il testo grezzo della risposta ("Prenotato!") non va mostrato in piu':
    // la card sostituisce il fumetto, non si aggiunge.
    expect(screen.queryByText('Prenotato!')).not.toBeInTheDocument();
  });

  it('mostra l-avatar solo sui messaggi assistant, non su quelli del cliente', async () => {
    const user = userEvent.setup();
    render(<ChatPage />);

    mockFetchResponses([
      { reply: 'Ciao!', awaitingConfirmation: false, bookingConfirmed: null },
    ]);

    await user.type(screen.getByPlaceholderText('Scrivi un messaggio…'), 'Ciao');
    await user.click(screen.getByLabelText('Invia'));

    await screen.findByText('Ciao!');
    const avatars = screen.getAllByRole('presentation', { hidden: true });
    // Un solo avatar: quello del messaggio assistant appena arrivato, non
    // uno anche per il messaggio "Ciao" del cliente.
    expect(avatars.length).toBe(1);
  });
});
