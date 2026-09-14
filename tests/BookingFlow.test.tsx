/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockGetDayAvailabilityAction = jest.fn();
const mockGetMonthAvailabilityAction = jest.fn();
const mockConfirmBookingAction = jest.fn();
const mockJoinWaitlistAction = jest.fn();
jest.mock('@/app/account/prenota/actions', () => ({
  getDayAvailabilityAction: (...args: unknown[]) => mockGetDayAvailabilityAction(...args),
  getMonthAvailabilityAction: (...args: unknown[]) => mockGetMonthAvailabilityAction(...args),
  confirmBookingAction: (...args: unknown[]) => mockConfirmBookingAction(...args),
  joinWaitlistAction: (...args: unknown[]) => mockJoinWaitlistAction(...args),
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
    slots: [
      { time: '2026-08-13T09:00:00.000Z', available: true },
      { time: '2026-08-13T09:30:00.000Z', available: true },
    ],
  });
  // Default: nessun dato di disponibilita' mensile ancora arrivato — la
  // griglia ricade sulla sola stima client-side (passato/chiusura fissa),
  // esattamente il comportamento gia' testato altrove in questo file. I
  // test dedicati al pre-caricamento del mese sovrascrivono questo mock.
  mockGetMonthAvailabilityAction.mockResolvedValue({ success: false, error: 'irrilevante nei test di default' });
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

  it('mostra la copy aggiornata dell-intestazione', () => {
    render(<BookingFlow {...DEFAULT_PROPS} />);

    expect(screen.getByRole('heading', { name: 'Cosa vuoi fare oggi?' })).toBeInTheDocument();
    expect(screen.getByText('Scegli il servizio.')).toBeInTheDocument();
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
      slots: [
        { time: '2026-08-13T07:00:00.000Z', available: true },
        { time: '2026-08-13T13:00:00.000Z', available: true },
      ],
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
      slots: [{ time: '2026-08-13T07:00:00.000Z', available: true }], // 09:00 locale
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
      slots: [{ time: '2026-08-13T13:00:00.000Z', available: true }], // 15:00 locale
    });
    const user = userEvent.setup();
    await goToDayScreen(user);

    await screen.findByText('Pomeriggio');
    expect(screen.queryByText('Mattina')).not.toBeInTheDocument();
  });

  it('mostra un messaggio onesto quando il salone e chiuso questo giorno', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: false,
      slots: [],
    });
    const user = userEvent.setup();
    await goToDayScreen(user);

    expect(await screen.findByText(/il salone è chiuso questo giorno/i)).toBeInTheDocument();
  });

  it('un giorno aperto ma completamente occupato mostra l-intera griglia con "Avvisami", non un messaggio di rinuncia', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: false,
      slots: [
        { time: '2026-08-13T09:00:00.000Z', available: false },
        { time: '2026-08-13T09:30:00.000Z', available: false },
      ],
    });
    const user = userEvent.setup();
    await goToDayScreen(user);

    expect(await screen.findByText('11:00')).toBeInTheDocument();
    expect(screen.getByText('11:30')).toBeInTheDocument();
    expect(screen.getAllByText('Avvisami')).toHaveLength(2);
    expect(screen.queryByText(/il salone è chiuso/i)).not.toBeInTheDocument();
  });

  it('un giorno scoperto senza slot liberi resta cliccabile (per la lista d-attesa), solo distinto visivamente', async () => {
    mockGetDayAvailabilityAction.mockResolvedValueOnce({
      success: true,
      hasAvailability: false,
      slots: [{ time: '2026-08-13T09:00:00.000Z', available: false }],
    });
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('Avvisami');

    // Un giorno pieno non e' un vicolo cieco da quando esiste la lista
    // d'attesa: resta cliccabile, solo con un anello invece del
    // riempimento pieno di un giorno selezionato con disponibilita' vera.
    const dayButton = screen.getByRole('button', { name: 'Giovedì 13 agosto — nessun orario libero' });
    expect(dayButton).toBeEnabled();
    expect(dayButton.className).toContain('border-2');

    // Ritoccare lo stesso giorno gia' selezionato non fa una nuova
    // richiesta (lo stato non cambia, nessun nuovo effetto).
    await user.click(dayButton);
    expect(mockGetDayAvailabilityAction).toHaveBeenCalledTimes(1);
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

  it('mostra il giorno selezionato come titolo, con "Disponibilita" come eyebrow separata', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    expect(screen.getByText('Giovedì 13 agosto')).toBeInTheDocument();
    expect(screen.getByText('Disponibilità')).toBeInTheDocument();
  });

  it('mostra il calendario mensile del giorno iniziale, con il giorno selezionato evidenziato', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    expect(screen.getByText('Agosto 2026')).toBeInTheDocument();
    // 2026-08-13 (giorno iniziale) e' selezionato: aria-pressed true.
    const selectedDay = screen.getByRole('button', { name: 'Giovedì 13 agosto' });
    expect(selectedDay).toHaveAttribute('aria-pressed', 'true');
  });

  it('il tasto "mese precedente" e disabilitato quando il calendario mostra il mese corrente', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    expect(screen.getByLabelText('Mese precedente')).toBeDisabled();
  });

  it('chiama getMonthAvailabilityAction col servizio, il mese mostrato e il giorno iniziale', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    await waitFor(() =>
      expect(mockGetMonthAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-08', '2026-08-13')
    );
  });

  it('un giorno non passato/non chiuso e gia cliccabile prima ancora che arrivi la disponibilita mensile (nessun blocco in attesa della rete)', async () => {
    mockGetMonthAvailabilityAction.mockReturnValue(new Promise(() => {})); // mai risolta in questo test
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    // 2026-08-15 non e' ne passato ne di chiusura fissa (closedWeekdays=[1,7],
    // sabato e' aperto): disabilitare in attesa della disponibilita' aveva
    // senso solo quando un giorno pieno era un vicolo cieco — da quando
    // esiste la lista d'attesa non lo e' piu', quindi non c'e' piu' nulla
    // da aspettare per renderlo cliccabile.
    expect(screen.getByRole('button', { name: 'Sabato 15 agosto' })).toBeEnabled();
  });

  it('un giorno assente dalla disponibilita mensile resta cliccabile, solo segnalato come pieno', async () => {
    mockGetMonthAvailabilityAction.mockResolvedValue({
      success: true,
      // 2026-08-14 non e' nell-elenco: nessuno slot libero quel giorno.
      availableDayKeys: ['2026-08-13', '2026-08-15'],
    });
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    const emptyDay = await screen.findByRole('button', { name: 'Venerdì 14 agosto — nessun orario libero' });
    expect(emptyDay).toBeEnabled();

    await user.click(emptyDay);

    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-08-14')
    );
  });

  it('un giorno presente nella disponibilita mensile resta cliccabile', async () => {
    mockGetMonthAvailabilityAction.mockResolvedValue({
      success: true,
      availableDayKeys: ['2026-08-13', '2026-08-15'],
    });
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    const availableDay = await screen.findByRole('button', { name: 'Sabato 15 agosto' });
    expect(availableDay).toBeEnabled();
  });

  it('cambiare mese richiama getMonthAvailabilityAction per il nuovo mese', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    await user.click(screen.getByLabelText('Mese successivo'));

    await waitFor(() =>
      expect(mockGetMonthAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-09', '2026-08-13')
    );
  });

  it('un tap su un giorno diverso del calendario aggiorna gli orari mostrati, senza usare le frecce di navigazione', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    await user.click(screen.getByRole('button', { name: 'Venerdì 14 agosto' }));

    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-08-14')
    );
  });

  it('un giorno di chiusura fissa del salone e disabilitato e non cliccabile nel calendario', async () => {
    // closedWeekdays=[1,7]: 2026-08-17 e' un lunedi, quindi chiuso.
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    expect(screen.getByRole('button', { name: 'Lunedì 17 agosto' })).toBeDisabled();
  });

  it('un giorno passato e disabilitato e non cliccabile nel calendario', async () => {
    // 2026-08-01 e' prima del giorno iniziale (2026-08-13), quindi passato.
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    expect(screen.getByRole('button', { name: 'Sabato 1 agosto' })).toBeDisabled();
  });

  it('cambiare mese non modifica il giorno gia selezionato ne gli orari mostrati', async () => {
    const user = userEvent.setup();
    await goToDayScreen(user);
    await screen.findByText('11:00');

    await user.click(screen.getByLabelText('Mese successivo'));

    expect(screen.getByText('Settembre 2026')).toBeInTheDocument();
    // Nessuna nuova chiamata: il giorno selezionato (e i suoi orari) resta 2026-08-13.
    expect(mockGetDayAvailabilityAction).toHaveBeenCalledTimes(1);
    expect(screen.getByText('11:00')).toBeInTheDocument();
  });

  it('caso esplicito richiesto: si puo raggiungere il 20 dicembre navigando direttamente al mese, senza scorrere giorno per giorno', async () => {
    const user = userEvent.setup();
    render(<BookingFlow {...DEFAULT_PROPS} closedWeekdays={[]} />);
    await user.click(screen.getByText('Taglio'));
    await user.click(screen.getByRole('button', { name: 'Avanti →' }));
    await screen.findByText('11:00');

    // Agosto -> Settembre -> Ottobre -> Novembre -> Dicembre: solo 4 tap
    // sulla freccia mese, mai uno scorrimento giorno per giorno.
    const nextMonth = screen.getByLabelText('Mese successivo');
    for (let i = 0; i < 4; i += 1) {
      await user.click(nextMonth);
    }
    expect(screen.getByText('Dicembre 2026')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Domenica 20 dicembre' }));

    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', '2026-12-20')
    );
  });
});

describe('BookingFlow — lista d-attesa su uno slot occupato', () => {
  async function goToDayScreenWithOccupiedSlot(user: ReturnType<typeof userEvent.setup>) {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: true,
      slots: [
        { time: '2026-08-13T09:00:00.000Z', available: true },
        { time: '2026-08-13T09:30:00.000Z', available: false },
      ],
    });
    render(<BookingFlow {...DEFAULT_PROPS} />);
    await user.click(screen.getByText('Taglio'));
    await user.click(screen.getByRole('button', { name: 'Avanti →' }));
    await screen.findByText('Avvisami');
  }

  it('un tap su "Avvisami" chiama joinWaitlistAction con il servizio e lo slot occupato', async () => {
    mockJoinWaitlistAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    await goToDayScreenWithOccupiedSlot(user);

    await user.click(screen.getByText('Avvisami'));

    expect(mockJoinWaitlistAction).toHaveBeenCalledWith('svc-taglio', '2026-08-13T09:30:00.000Z');
  });

  it('su successo mostra una conferma inline al posto del bottone, senza cambiare schermata', async () => {
    mockJoinWaitlistAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    await goToDayScreenWithOccupiedSlot(user);

    await user.click(screen.getByText('Avvisami'));

    expect(await screen.findByText('Ti avviseremo')).toBeInTheDocument();
    expect(screen.queryByText('Avvisami')).not.toBeInTheDocument();
    // Lo slot libero (11:00) resta prenotabile normalmente, invariato.
    expect(screen.getByText('11:00')).toBeInTheDocument();
  });

  it('su fallimento mostra l-errore reale e lascia il bottone "Avvisami" di nuovo tappabile', async () => {
    mockJoinWaitlistAction.mockResolvedValue({
      success: false,
      error: 'Questo orario si è appena liberato: prenotalo direttamente invece di metterti in coda.',
    });
    const user = userEvent.setup();
    await goToDayScreenWithOccupiedSlot(user);

    await user.click(screen.getByText('Avvisami'));

    expect(
      await screen.findByText('Questo orario si è appena liberato: prenotalo direttamente invece di metterti in coda.')
    ).toBeInTheDocument();
    expect(screen.getByText('Avvisami')).toBeInTheDocument();
  });
});

describe('BookingFlow — deep link da notifica "si e liberato un posto" (initialTargetDayKey/initialTargetTime)', () => {
  const TARGET_DAY_KEY = '2026-08-20';
  const TARGET_TIME = '2026-08-20T09:00:00.000Z'; // 11:00 locale (Europe/Rome, CEST +2)

  it('apre direttamente sul giorno indicato dal link, non su initialDayKey ("oggi")', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: true,
      slots: [{ time: TARGET_TIME, available: false }],
    });

    render(
      <BookingFlow
        {...DEFAULT_PROPS}
        initialServiceId="svc-taglio"
        initialTargetDayKey={TARGET_DAY_KEY}
        initialTargetTime={TARGET_TIME}
      />
    );

    await waitFor(() =>
      expect(mockGetDayAvailabilityAction).toHaveBeenCalledWith('svc-taglio', TARGET_DAY_KEY)
    );
    expect(screen.getByText('Giovedì 20 agosto')).toBeInTheDocument();
  });

  it('se lo slot richiesto e ancora libero, salta automaticamente alla schermata di conferma', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: true,
      slots: [{ time: TARGET_TIME, available: true }],
    });

    render(
      <BookingFlow
        {...DEFAULT_PROPS}
        initialServiceId="svc-taglio"
        initialTargetDayKey={TARGET_DAY_KEY}
        initialTargetTime={TARGET_TIME}
      />
    );

    expect(await screen.findByRole('heading', { name: 'Conferma appuntamento' })).toBeInTheDocument();
    expect(screen.getByText('11:00')).toBeInTheDocument();
  });

  it('se lo slot richiesto non e piu libero, resta sulla schermata del giorno con la griglia vera (nessun salto)', async () => {
    mockGetDayAvailabilityAction.mockResolvedValue({
      success: true,
      hasAvailability: false,
      slots: [{ time: TARGET_TIME, available: false }],
    });

    render(
      <BookingFlow
        {...DEFAULT_PROPS}
        initialServiceId="svc-taglio"
        initialTargetDayKey={TARGET_DAY_KEY}
        initialTargetTime={TARGET_TIME}
      />
    );

    await screen.findByText('Avvisami');
    expect(screen.queryByRole('heading', { name: 'Conferma appuntamento' })).not.toBeInTheDocument();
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
