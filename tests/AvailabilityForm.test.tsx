/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AvailabilityForm from '@/app/components/AvailabilityForm';
import type { BusinessRecord } from '@/lib/businesses';

const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

const mockUpdateAvailabilityAction = jest.fn();
jest.mock('@/app/actions', () => ({
  updateAvailabilityAction: (...args: unknown[]) => mockUpdateAvailabilityAction(...args),
}));

const BUSINESS: BusinessRecord = {
  id: 'biz-1',
  name: 'Barbiere di prova',
  opensAt: '09:00:00',
  closesAt: '19:00:00',
  breakStart: null,
  breakEnd: null,
  closedWeekdays: [1, 7],
  timezone: 'Europe/Rome',
  slotGranularityMinutes: 30,
  ownerPhoneNumber: '+390000000000',
  minNoticeHours: 5,
  googleAccessToken: null,
  googleAccessTokenExpiresAt: null,
};

describe('AvailabilityForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('precompila i campi con i valori attuali del business', () => {
    render(<AvailabilityForm business={BUSINESS} />);

    expect(screen.getByLabelText('Apertura')).toHaveValue('09:00');
    expect(screen.getByLabelText('Chiusura')).toHaveValue('19:00');
    expect(screen.getByLabelText('Pausa pranzo (inizio)')).toHaveValue('');
    expect(screen.getByLabelText('Pausa pranzo (fine)')).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'Lun' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Dom' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Mar' })).not.toBeChecked();
  });

  it('precompila la pausa pranzo quando gia configurata', () => {
    render(
      <AvailabilityForm business={{ ...BUSINESS, breakStart: '13:00:00', breakEnd: '15:00:00' }} />
    );

    expect(screen.getByLabelText('Pausa pranzo (inizio)')).toHaveValue('13:00');
    expect(screen.getByLabelText('Pausa pranzo (fine)')).toHaveValue('15:00');
  });

  it('invia i dati validati al salvataggio e mostra la conferma', async () => {
    mockUpdateAvailabilityAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    render(<AvailabilityForm business={BUSINESS} />);

    const closesAt = screen.getByLabelText('Chiusura');
    await user.clear(closesAt);
    await user.type(closesAt, '20:00');
    await user.click(screen.getByRole('button', { name: /salva/i }));

    await waitFor(() => {
      expect(mockUpdateAvailabilityAction).toHaveBeenCalledWith(
        expect.objectContaining({ closesAt: '20:00' })
      );
    });
    expect(await screen.findByText('Salvato.')).toBeInTheDocument();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('mostra un errore di validazione senza chiamare la Server Action se la chiusura precede l-apertura', async () => {
    const user = userEvent.setup();

    render(<AvailabilityForm business={BUSINESS} />);

    const closesAt = screen.getByLabelText('Chiusura');
    await user.clear(closesAt);
    await user.type(closesAt, '08:00');
    await user.click(screen.getByRole('button', { name: /salva/i }));

    expect(
      await screen.findByText("L'orario di apertura deve precedere quello di chiusura")
    ).toBeInTheDocument();
    expect(mockUpdateAvailabilityAction).not.toHaveBeenCalled();
  });

  it('mostra un errore di validazione se solo uno tra inizio e fine pausa e compilato', async () => {
    const user = userEvent.setup();

    render(<AvailabilityForm business={BUSINESS} />);

    await user.type(screen.getByLabelText('Pausa pranzo (inizio)'), '13:00');
    await user.click(screen.getByRole('button', { name: /salva/i }));

    expect(
      await screen.findByText('Indica sia inizio che fine della pausa, oppure lasciali entrambi vuoti')
    ).toBeInTheDocument();
    expect(mockUpdateAvailabilityAction).not.toHaveBeenCalled();
  });

  it('invia la pausa pranzo quando entrambi i campi sono compilati', async () => {
    mockUpdateAvailabilityAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    render(<AvailabilityForm business={BUSINESS} />);

    await user.type(screen.getByLabelText('Pausa pranzo (inizio)'), '13:00');
    await user.type(screen.getByLabelText('Pausa pranzo (fine)'), '15:00');
    await user.click(screen.getByRole('button', { name: /salva/i }));

    await waitFor(() => {
      expect(mockUpdateAvailabilityAction).toHaveBeenCalledWith(
        expect.objectContaining({ breakStart: '13:00', breakEnd: '15:00' })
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
