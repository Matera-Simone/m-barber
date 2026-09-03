/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ServiceRecord } from '@/lib/services';

const mockCreateServiceAction = jest.fn();
const mockUpdateServiceAction = jest.fn();
const mockDeleteServiceAction = jest.fn();
jest.mock('@/app/actions', () => ({
  createServiceAction: (...args: unknown[]) => mockCreateServiceAction(...args),
  updateServiceAction: (...args: unknown[]) => mockUpdateServiceAction(...args),
  deleteServiceAction: (...args: unknown[]) => mockDeleteServiceAction(...args),
}));

const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

import ServicesSection from '@/app/components/ServicesSection';

const SERVICES: ServiceRecord[] = [
  { id: 'svc-taglio', name: 'Taglio', durationMinutes: 30, priceEuros: 13 },
  { id: 'svc-barba', name: 'Barba', durationMinutes: 20, priceEuros: null },
];

describe('ServicesSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateServiceAction.mockResolvedValue({ success: true });
    mockUpdateServiceAction.mockResolvedValue({ success: true });
    mockDeleteServiceAction.mockResolvedValue({ success: true });
  });

  it('mostra ogni servizio come riga leggibile (nome, durata, prezzo), non un form sempre aperto', () => {
    render(<ServicesSection services={SERVICES} />);

    expect(screen.getByText('Taglio')).toBeInTheDocument();
    expect(screen.getByText('30 min · €13')).toBeInTheDocument();
    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument();
  });

  it('un servizio senza prezzo configurato non inventa un prezzo', () => {
    render(<ServicesSection services={SERVICES} />);

    expect(screen.getByText('20 min')).toBeInTheDocument();
  });

  it('nessun servizio: messaggio onesto, nessuna riga inventata', () => {
    render(<ServicesSection services={[]} />);

    expect(screen.getByText('Nessun servizio configurato.')).toBeInTheDocument();
  });

  it('il tap sul menu "..." apre la modale di modifica precompilata con i dati del servizio', async () => {
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: 'Modifica Taglio' }));

    expect(screen.getByRole('heading', { name: 'Modifica servizio' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nome')).toHaveValue('Taglio');
    expect(screen.getByLabelText('Durata (min)')).toHaveValue(30);
    expect(screen.getByLabelText('Prezzo (€)')).toHaveValue(13);
    expect(screen.getByRole('button', { name: 'Elimina' })).toBeInTheDocument();
  });

  it('"+ Aggiungi servizio" apre la modale di creazione, campi vuoti, nessun Elimina', async () => {
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: '+ Aggiungi servizio' }));

    expect(screen.getByRole('heading', { name: 'Nuovo servizio' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nome')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Aggiungi servizio' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Elimina' })).not.toBeInTheDocument();
  });

  it('Salva invia i dati alla stessa Server Action di modifica gia esistente, con lo stesso id', async () => {
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: 'Modifica Taglio' }));
    await user.clear(screen.getByLabelText('Prezzo (€)'));
    await user.type(screen.getByLabelText('Prezzo (€)'), '20');
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    await waitFor(() => {
      expect(mockUpdateServiceAction).toHaveBeenCalledWith('svc-taglio', expect.any(FormData));
    });
    const formData = mockUpdateServiceAction.mock.calls[0][1] as FormData;
    expect(formData.get('name')).toBe('Taglio');
    expect(formData.get('priceEuros')).toBe('20');
  });

  it('Elimina invia alla stessa Server Action di cancellazione gia esistente, con lo stesso id', async () => {
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: 'Modifica Taglio' }));
    await user.click(screen.getByRole('button', { name: 'Elimina' }));

    await waitFor(() => {
      expect(mockDeleteServiceAction).toHaveBeenCalledWith('svc-taglio');
    });
    expect(mockUpdateServiceAction).not.toHaveBeenCalled();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('Aggiungi servizio invia alla stessa Server Action di creazione gia esistente', async () => {
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: '+ Aggiungi servizio' }));
    await user.type(screen.getByLabelText('Nome'), 'Shampoo e Taglio');
    await user.type(screen.getByLabelText('Durata (min)'), '45');
    await user.type(screen.getByLabelText('Prezzo (€)'), '14');
    await user.click(screen.getByRole('button', { name: 'Aggiungi servizio' }));

    await waitFor(() => {
      expect(mockCreateServiceAction).toHaveBeenCalledWith(expect.any(FormData));
    });
    const formData = mockCreateServiceAction.mock.calls[0][0] as FormData;
    expect(formData.get('name')).toBe('Shampoo e Taglio');
    expect(formData.get('durationMinutes')).toBe('45');
  });

  it('la modale si chiude al submit (Salva)', async () => {
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: 'Modifica Taglio' }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Modifica servizio' })).not.toBeInTheDocument();
    });
  });

  it('la X di chiusura chiude la modale senza inviare nulla', async () => {
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: 'Modifica Taglio' }));
    await user.click(screen.getByRole('button', { name: 'Chiudi' }));

    expect(screen.queryByRole('heading', { name: 'Modifica servizio' })).not.toBeInTheDocument();
    expect(mockUpdateServiceAction).not.toHaveBeenCalled();
  });

  it('bug reale corretto: se il salvataggio fallisce, mostra l-errore e NON chiude la modale (mai un finto successo)', async () => {
    mockUpdateServiceAction.mockResolvedValue({ success: false, error: 'Errore nel salvare il servizio. Riprova.' });
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: 'Modifica Taglio' }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    expect(await screen.findByText('Errore nel salvare il servizio. Riprova.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Modifica servizio' })).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('bug reale corretto: se l-eliminazione fallisce, mostra l-errore e NON chiude la modale', async () => {
    mockDeleteServiceAction.mockResolvedValue({ success: false, error: "Errore nell'eliminare il servizio. Riprova." });
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: 'Modifica Taglio' }));
    await user.click(screen.getByRole('button', { name: 'Elimina' }));

    expect(await screen.findByText("Errore nell'eliminare il servizio. Riprova.")).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Modifica servizio' })).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('bug reale corretto: se la creazione fallisce, mostra l-errore e la modale "Nuovo servizio" resta aperta', async () => {
    mockCreateServiceAction.mockResolvedValue({ success: false, error: 'Errore nel creare il servizio. Riprova.' });
    const user = userEvent.setup();
    render(<ServicesSection services={SERVICES} />);

    await user.click(screen.getByRole('button', { name: '+ Aggiungi servizio' }));
    await user.type(screen.getByLabelText('Nome'), 'Rasatura');
    await user.type(screen.getByLabelText('Durata (min)'), '20');
    await user.type(screen.getByLabelText('Prezzo (€)'), '10');
    await user.click(screen.getByRole('button', { name: 'Aggiungi servizio' }));

    expect(await screen.findByText('Errore nel creare il servizio. Riprova.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Nuovo servizio' })).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
