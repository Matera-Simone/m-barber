/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockGetDayAvailabilityAction = jest.fn();
const mockConfirmBookingAction = jest.fn();
jest.mock('@/app/account/prenota/actions', () => ({
  getDayAvailabilityAction: (...args: unknown[]) => mockGetDayAvailabilityAction(...args),
  confirmBookingAction: (...args: unknown[]) => mockConfirmBookingAction(...args),
}));

import BookingFlow from '@/app/account/prenota/BookingFlow';

const SERVICES = [
  { id: 'svc-taglio', name: 'Taglio', durationMinutes: 30, priceEuros: 13 },
  { id: 'svc-barba', name: 'Barba', durationMinutes: 20, priceEuros: null },
];

const DEFAULT_PROPS = {
  services: SERVICES,
  timezone: 'Europe/Rome',
  closedWeekdays: [1, 7],
  initialDayKey: '2026-08-13',
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetDayAvailabilityAction.mockResolvedValue({
    success: true,
    hasAvailability: true,
    freeSlots: ['2026-08-13T09:00:00.000Z', '2026-08-13T09:30:00.000Z'],
  });
  mockConfirmBookingAction.mockResolvedValue({
    success: true,
    service: 'Taglio',
    dateTime: '13/08/2026, 11:00',
  });
});

describe('BookingFlow — schermata 1 (scelta servizio)', () => {
  it('tiene "Avanti" disabilitato finche nessun servizio e selezionato', async () => {
    render(<BookingFlow {...DEFAULT_PROPS} />);

    expect(screen.getByRole('button', { name: 'Avanti →' })).toBeDisabled();
  });

  it('un tap su un servizio lo seleziona e abilita "Avanti", mostrando il check di conferma', async () => {
    const user = userEvent.setup();
    render(<BookingFlow {...DEFAULT_PROPS} />);

    const card = screen.getByText('Taglio').closest('button');
    expect(card).not.toBeNull();
    await user.click(card!);

    expect(screen.getByRole('button', { name: 'Avanti →' })).toBeEnabled();
    expect(card).toHaveAttribute('aria-pressed', 'true');
  });

  it('mostra un messaggio onesto se non e configurato nessun servizio', () => {
    render(<BookingFlow {...DEFAULT_PROPS} services={[]} />);

    expect(screen.getByText(/nessun servizio configurato/i)).toBeInTheDocument();
  });

  it('mostra il prezzo sulla card se configurato, senza inventarlo per un servizio senza prezzo', () => {
    render(<BookingFlow {...DEFAULT_PROPS} />);

    expect(screen.getByText(/13 €/)).toBeInTheDocument();
    expect(screen.getAllByText(/€/)).toHaveLength(1);
  });
});

describe('BookingFlow — initialServiceId (da "Prenota di nuovo" sulla home)', () => {
  it('senza initialServiceId parte dalla schermata di scelta servizio, come prima', () => {
    render(<BookingFlow {...DEFAULT_PROPS} />);

    expect(screen.getByRole('button', { name: 'Avanti →' })).toBeInTheDocument();
    expect(mockGetDayAvailabilityAction).not.toHaveBeenCalled();
  });

  it('con initialServiceId salta la scelta servizio e apre direttamente l-agenda del giorno', async () => {
    render(<BookingFlow {...DEFAULT_PROPS} initialServiceId="svc-taglio" />);

    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-08-13')
    );
    expect(screen.queryByRole('button', { name: 'Avanti →' })).not.toBeInTheDocument();
    expect(screen.getByText(/Taglio · 30 min/)).toBeInTheDocument();
  });
});

describe('BookingFlow — schermata 2 (agenda del giorno)', () => {
  async function goToDayScreen(user: ReturnType<typeof userEvent.setup>) {
    render(<BookingFlow {...DEFAULT_PROPS} />);
    await user.click(screen.getByText('Taglio'));
    await user.click(screen.getByRole('button', { name: 'Avanti →' }));
  }

  it('chiama getDayAvailabilityAction con il servizio scelto e il giorno iniziale', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);

    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-08-13')
    );
  });

  it('mostra il servizio scelto nel sottotitolo, con durata e prezzo reali', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);

    expect(screen.getByText('Taglio · 30 min · 13 €')).toBeInTheDocument();
  });

  it('mostra solo gli orari realmente liberi restituiti, nessuno slot disabilitato o barrato', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);

    expect(await screen.findByText('11:00')).toBeInTheDocument();
    expect(screen.getByText('11:30')).toBeInTheDocument();
    // Solo i due slot restituiti: nessun altro orario della giornata compare.
    expect(screen.queryByText('12:00')).not.toBeInTheDocument();
  });

  it('raggruppa gli orari in Mattina/Pomeriggio (soglia 14:00 nel fuso del salone)', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: true,
      // 09:00 e 15:00 locali (Europe/Rome, CEST +2): un orario per gruppo.
      freeSlots: ['2026-08-13T07:00:00.000Z', '2026-08-13T13:00:00.000Z'],
    });
    const user = userEvent.setup();
    await goToDayScreen(user);

    await screen.findByText('09:00');
    expect(screen.getByText('Mattina')).toBeInTheDocument();
    expect(screen.getByText('Pomeriggio')).toBeInTheDocument();
    expect(screen.getByText('15:00')).toBeInTheDocument();
  });

  it('omette l-intestazione "Pomeriggio" se non ci sono slot dopo le 14:00', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: true,
      freeSlots: ['2026-08-13T07:00:00.000Z'], // 09:00 locale
    });
    const user = userEvent.setup();
    await goToDayScreen(user);

    await screen.findByText('Mattina');
    expect(screen.queryByText('Pomeriggio')).not.toBeInTheDocument();
  });

  it('omette l-intestazione "Mattina" se non ci sono slot prima delle 14:00', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: true,
      freeSlots: ['2026-08-13T13:00:00.000Z'], // 15:00 locale
    });
    const user = userEvent.setup();
    await goToDayScreen(user);

    await screen.findByText('Pomeriggio');
    expect(screen.queryByText('Mattina')).not.toBeInTheDocument();
  });

  it('mostra un messaggio onesto quando il giorno non ha nessuno slot libero', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: false,
      freeSlots: [],
    });
    const user = userEvent.setup();
    await goToDayScreen(user);

    expect(await screen.findByText(/nessun orario libero/i)).toBeInTheDocument();
  });

  it('mostra l-errore se il caricamento degli slot fallisce', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: false,
      error: 'Configurazione del salone non disponibile al momento.',
    });
    const user = userEvent.setup();
    await goToDayScreen(user);

    expect(await screen.findByText('Configurazione del salone non disponibile al momento.')).toBeInTheDocument();
  });

  it('il tasto "giorno precedente" e disabilitato sul giorno iniziale', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    expect(screen.getByLabelText('Giorno precedente')).toBeDisabled();
  });

  it('la striscia dei giorni permette di selezionare direttamente un giorno diverso, senza usare le frecce', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    // 2026-08-13 e' il giorno iniziale: "14" e' il chip del giorno
    // successivo nella striscia (nessun giorno chiuso in mezzo, closedWeekdays=[1,7]).
    await user.click(screen.getByText('14'));

    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-08-14')
    );
  });

  it('bug da prevenire: la navigazione "giorno successivo" salta i giorni di chiusura fissa del salone', async () => {
    // 2026-08-13 e' un giovedi; closedWeekdays=[2] chiude il martedi
    // (2026-08-11 nel giro successivo) — qui verifichiamo lo stesso
    // meccanismo partendo da un lunedi (2026-08-10) con il martedi
    // (2026-08-11) chiuso: avanti deve saltare direttamente al mercoledi
    // (2026-08-12), non fermarsi sul giorno chiuso.
    const user = userEvent.setup();
    render(<BookingFlow {...DEFAULT_PROPS} initialDayKey="2026-08-10" closedWeekdays={[2]} />);
    await user.click(screen.getByText('Taglio'));
    await user.click(screen.getByRole('button', { name: 'Avanti →' }));
    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-08-10')
    );

    await user.click(screen.getByLabelText('Giorno successivo'));

    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-08-12')
    );
  });
});

describe('BookingFlow — schermata 3 (conferma) e successo', () => {
  async function goToConfirmScreen(user: ReturnType<typeof userEvent.setup>) {
    render(<BookingFlow {...DEFAULT_PROPS} />);
    await user.click(screen.getByText('Taglio'));
    await user.click(screen.getByRole('button', { name: 'Avanti →' }));
    await user.click(await screen.findByText('11:00'));
  }

  it('un tap su uno slot mostra il riepilogo servizio/giorno/ora', async () => {
    const user = userEvent.setup();
    await goToConfirmScreen(user);

    expect(screen.getByText('Taglio')).toBeInTheDocument();
    expect(screen.getByText('11:00')).toBeInTheDocument();
    expect(screen.getByText(/30 min · 13 €/)).toBeInTheDocument();
  });

  it('la conferma chiama confirmBookingAction con il servizio e lo slot scelti, e mostra la schermata di successo', async () => {
    const user = userEvent.setup();
    await goToConfirmScreen(user);

    await user.click(screen.getByRole('button', { name: /conferma prenotazione/i }));

    expect(mockConfirmBookingAction).toHaveBeenCalledWith('svc-taglio', '2026-08-13T09:00:00.000Z');
    expect(await screen.findByText('Prenotazione confermata')).toBeInTheDocument();
    expect(screen.getByText('Taglio')).toBeInTheDocument();
    expect(screen.getByText('13/08/2026, 11:00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Torna alla Home' })).toHaveAttribute('href', '/account');
  });

  it('un fallimento (es. slot appena occupato) mostra l-errore e resta sulla schermata di conferma', async () => {
    mockConfirmBookingAction.mockResolvedValue({
      success: false,
      error: 'Questo orario e stato appena occupato, scegline un altro.',
    });
    const user = userEvent.setup();
    await goToConfirmScreen(user);

    await user.click(screen.getByRole('button', { name: /conferma prenotazione/i }));

    expect(await screen.findByText('Questo orario e stato appena occupato, scegline un altro.')).toBeInTheDocument();
    expect(screen.queryByText('Prenotazione confermata')).not.toBeInTheDocument();
  });
});
