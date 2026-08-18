/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AssistantSettingsForm from '@/app/components/AssistantSettingsForm';
import type { BusinessRecord } from '@/lib/businesses';

const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

const mockUpdateAssistantSettingsAction = jest.fn();
jest.mock('@/app/actions', () => ({
  updateAssistantSettingsAction: (...args: unknown[]) => mockUpdateAssistantSettingsAction(...args),
}));

const BUSINESS: BusinessRecord = {
  id: 'biz-1',
  name: 'Barbiere di prova',
  weeklyHours: {
    1: [], 2: [{ start: '09:00', end: '19:00' }], 3: [{ start: '09:00', end: '19:00' }],
    4: [{ start: '09:00', end: '19:00' }], 5: [{ start: '09:00', end: '19:00' }],
    6: [{ start: '09:00', end: '19:00' }], 7: [],
  },
  timezone: 'Europe/Rome',
  slotGranularityMinutes: 30,
  ownerPhoneNumber: '+390000000000',
  minNoticeHours: 5,
  googleAccessToken: null,
  googleAccessTokenExpiresAt: null,
};

describe('AssistantSettingsForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mostra in vista preavviso e telefono, con la spiegazione della conseguenza del preavviso', () => {
    render(<AssistantSettingsForm business={BUSINESS} />);

    expect(screen.getByLabelText('Preavviso minimo (ore)')).toHaveValue(5);
    expect(screen.getByLabelText('Numero del professionista')).toHaveValue('+390000000000');
    expect(
      screen.getByText(/sotto questa soglia, l.assistente non decide da solo/i)
    ).toBeInTheDocument();
  });

  it('tiene nome, durata slot e fuso orario dentro le impostazioni avanzate, collassate di default', () => {
    render(<AssistantSettingsForm business={BUSINESS} />);

    const details = screen.getByText('Impostazioni avanzate').closest('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(screen.getByLabelText('Nome')).toHaveValue('Barbiere di prova');
    expect(screen.getByLabelText('Durata slot (minuti)')).toHaveValue(30);
    expect(screen.getByLabelText('Fuso orario')).toHaveValue('Europe/Rome');
  });

  it('invia i dati validati al salvataggio e mostra la conferma', async () => {
    mockUpdateAssistantSettingsAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    render(<AssistantSettingsForm business={BUSINESS} />);

    const minNotice = screen.getByLabelText('Preavviso minimo (ore)');
    await user.clear(minNotice);
    await user.type(minNotice, '3');
    await user.click(screen.getByRole('button', { name: /salva/i }));

    await waitFor(() => {
      expect(mockUpdateAssistantSettingsAction).toHaveBeenCalledWith(
        expect.objectContaining({ minNoticeHours: 3 })
      );
    });
    expect(await screen.findByText('Salvato.')).toBeInTheDocument();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('converte un numero del professionista vuoto correttamente nel payload inviato', async () => {
    mockUpdateAssistantSettingsAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    render(<AssistantSettingsForm business={BUSINESS} />);

    const ownerPhone = screen.getByLabelText('Numero del professionista');
    await user.clear(ownerPhone);
    await user.click(screen.getByRole('button', { name: /salva/i }));

    await waitFor(() => {
      expect(mockUpdateAssistantSettingsAction).toHaveBeenCalledWith(
        expect.objectContaining({ ownerPhoneNumber: '' })
      );
    });
  });

  it('mostra l-errore restituito dalla Server Action se il salvataggio fallisce lato server', async () => {
    mockUpdateAssistantSettingsAction.mockResolvedValue({
      success: false,
      error: 'Errore nel salvare le impostazioni. Riprova.',
    });
    const user = userEvent.setup();

    render(<AssistantSettingsForm business={BUSINESS} />);

    await user.click(screen.getByRole('button', { name: /salva/i }));

    expect(
      await screen.findByText('Errore nel salvare le impostazioni. Riprova.')
    ).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
