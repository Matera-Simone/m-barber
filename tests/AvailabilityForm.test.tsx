/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AvailabilityForm from '@/app/components/AvailabilityForm';
import type { BusinessRecord } from '@/lib/businesses';
import type { WeeklyHours } from '@/lib/weeklyHours';

const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

const mockUpdateAvailabilityAction = jest.fn();
jest.mock('@/app/actions', () => ({
  updateAvailabilityAction: (...args: unknown[]) => mockUpdateAvailabilityAction(...args),
}));

// Lun e Dom chiusi, Mar-Sab aperti 09:00-19:00 senza pausa: stessa
// configurazione uniforme usata negli altri test di questo ciclo.
const WEEKLY_HOURS: WeeklyHours = {
  1: [],
  2: [{ start: '09:00', end: '19:00' }],
  3: [{ start: '09:00', end: '19:00' }],
  4: [{ start: '09:00', end: '19:00' }],
  5: [{ start: '09:00', end: '19:00' }],
  6: [{ start: '09:00', end: '19:00' }],
  7: [],
};

const BUSINESS: BusinessRecord = {
  id: 'biz-1',
  name: 'Barbiere di prova',
  weeklyHours: WEEKLY_HOURS,
  timezone: 'Europe/Rome',
  slotGranularityMinutes: 30,
  ownerPhoneNumber: '+390000000000',
  minNoticeHours: 5,
  googleAccessToken: null,
  googleAccessTokenExpiresAt: null,
};

async function openDayModal(user: ReturnType<typeof userEvent.setup>, abbr: string) {
  await user.click(screen.getByRole('button', { name: new RegExp(`^${abbr}`) }));
}

describe('AvailabilityForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('la riga compatta di un giorno chiuso mostra "Chiuso", senza aprire nessun campo orario', () => {
    render(<AvailabilityForm business={BUSINESS} />);

    expect(screen.getByRole('button', { name: /^Lun/ })).toHaveTextContent('Chiuso');
    expect(screen.queryByLabelText('Apertura')).not.toBeInTheDocument();
  });

  it('la riga compatta di un giorno aperto riassume gli orari attuali', () => {
    render(<AvailabilityForm business={BUSINESS} />);

    expect(screen.getByRole('button', { name: /^Mar/ })).toHaveTextContent('09:00-19:00');
  });

  it('un tap sulla riga apre la modale con la checkbox e gli orari di quel giorno precompilati', async () => {
    const user = userEvent.setup();
    render(<AvailabilityForm business={BUSINESS} />);

    await openDayModal(user, 'Mar');

    expect(screen.getByRole('heading', { name: 'Martedi' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Giorno chiuso' })).not.toBeChecked();
    expect(screen.getByLabelText('Apertura prima fascia')).toHaveValue('09:00');
    expect(screen.getByLabelText('Chiusura prima fascia')).toHaveValue('19:00');
  });

  it('precompila la seconda fascia (pausa pranzo) quando gia configurata', async () => {
    const withBreak: BusinessRecord = {
      ...BUSINESS,
      weeklyHours: {
        ...WEEKLY_HOURS,
        2: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '20:00' }],
      },
    };
    const user = userEvent.setup();
    render(<AvailabilityForm business={withBreak} />);

    await openDayModal(user, 'Mar');

    expect(screen.getByLabelText('Apertura seconda fascia')).toHaveValue('15:00');
    expect(screen.getByLabelText('Chiusura seconda fascia')).toHaveValue('20:00');
  });

  it('chiudere la modale (Fatto) aggiorna il riassunto nella riga compatta', async () => {
    const user = userEvent.setup();
    render(<AvailabilityForm business={BUSINESS} />);

    await openDayModal(user, 'Sab');
    const chiusura = screen.getByLabelText('Chiusura prima fascia');
    await user.clear(chiusura);
    await user.type(chiusura, '13:30');
    await user.click(screen.getByRole('button', { name: 'Fatto' }));

    expect(screen.getByRole('button', { name: /^Sab/ })).toHaveTextContent('09:00-13:30');
  });

  it('invia gli orari validati al salvataggio e mostra la conferma', async () => {
    mockUpdateAvailabilityAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<AvailabilityForm business={BUSINESS} />);

    await openDayModal(user, 'Sab');
    const chiusura = screen.getByLabelText('Chiusura prima fascia');
    await user.clear(chiusura);
    await user.type(chiusura, '13:30');
    await user.click(screen.getByRole('button', { name: 'Fatto' }));
    await user.click(screen.getByRole('button', { name: /salva/i }));

    await waitFor(() => {
      expect(mockUpdateAvailabilityAction).toHaveBeenCalledWith(
        expect.objectContaining({
          days: expect.arrayContaining([
            expect.objectContaining({ closed: false, window1Start: '09:00', window1End: '13:30' }),
          ]),
        })
      );
    });
    expect(await screen.findByText('Salvato.')).toBeInTheDocument();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('bug che deve restare corretto: un errore di validazione riapre da sola la modale del giorno sbagliato', async () => {
    const user = userEvent.setup();
    render(<AvailabilityForm business={BUSINESS} />);

    await openDayModal(user, 'Mar');
    const chiusura = screen.getByLabelText('Chiusura prima fascia');
    await user.clear(chiusura);
    await user.type(chiusura, '08:00'); // chiusura prima dell'apertura, non valido
    await user.click(screen.getByRole('button', { name: 'Fatto' }));
    await user.click(screen.getByRole('button', { name: /salva/i }));

    expect(
      await screen.findByText("L'orario di apertura deve precedere quello di chiusura")
    ).toBeInTheDocument();
    expect(mockUpdateAvailabilityAction).not.toHaveBeenCalled();
    // Il giorno "in errore" resta segnalato con un-icona sulla riga
    // compatta anche dopo che la modale si e' auto-riaperta e richiusa.
    expect(screen.getByRole('button', { name: /^Mar/ })).toHaveTextContent('⚠');
  });

  it('mostra un errore di validazione se solo uno tra inizio e fine della seconda fascia e compilato', async () => {
    const user = userEvent.setup();
    render(<AvailabilityForm business={BUSINESS} />);

    await openDayModal(user, 'Mar');
    await user.type(screen.getByLabelText('Apertura seconda fascia'), '13:00');
    await user.click(screen.getByRole('button', { name: 'Fatto' }));
    await user.click(screen.getByRole('button', { name: /salva/i }));

    expect(
      await screen.findByText('Indica sia inizio che fine della seconda fascia, oppure lasciali entrambi vuoti')
    ).toBeInTheDocument();
    expect(mockUpdateAvailabilityAction).not.toHaveBeenCalled();
  });

  it('invia la seconda fascia quando entrambi i campi sono compilati', async () => {
    mockUpdateAvailabilityAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<AvailabilityForm business={BUSINESS} />);

    await openDayModal(user, 'Mar');
    const chiusura = screen.getByLabelText('Chiusura prima fascia');
    await user.clear(chiusura);
    await user.type(chiusura, '13:00');
    await user.type(screen.getByLabelText('Apertura seconda fascia'), '15:00');
    await user.type(screen.getByLabelText('Chiusura seconda fascia'), '20:00');
    await user.click(screen.getByRole('button', { name: 'Fatto' }));
    await user.click(screen.getByRole('button', { name: /salva/i }));

    await waitFor(() => {
      expect(mockUpdateAvailabilityAction).toHaveBeenCalledWith(
        expect.objectContaining({
          days: expect.arrayContaining([
            expect.objectContaining({ window2Start: '15:00', window2End: '20:00' }),
          ]),
        })
      );
    });
  });

  it('mostra l-errore restituito dalla Server Action se il salvataggio fallisce lato server', async () => {
    mockUpdateAvailabilityAction.mockResolvedValue({
      success: false,
      error: 'Errore nel salvare gli orari. Riprova.',
    });
    const user = userEvent.setup();
    render(<AvailabilityForm business={BUSINESS} />);

    await user.click(screen.getByRole('button', { name: /salva/i }));

    expect(await screen.findByText('Errore nel salvare gli orari. Riprova.')).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
