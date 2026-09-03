/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

const mockGetBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
}));

const mockListServices = jest.fn();
jest.mock('@/lib/services', () => ({
  listServices: (...args: unknown[]) => mockListServices(...args),
}));

// Stesso motivo di HomePage.test.tsx: qui basta un doppio passthrough,
// non serve un router reale per usePathname (AdminSidebar).
jest.mock('@/app/components/AdminShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// I tre form/sezioni hanno i loro test dedicati (AvailabilityForm.test.tsx,
// ServicesSection.test.tsx, AssistantSettingsForm.test.tsx): qui bastano
// dei doppi, cosi' questi test restano concentrati sulla struttura della
// pagina (header, eyebrow/heading di ogni sezione).
jest.mock('@/app/components/AvailabilityForm', () => ({
  __esModule: true,
  default: () => <div data-testid="availability-form" />,
}));
jest.mock('@/app/components/ServicesSection', () => ({
  __esModule: true,
  default: ({ services }: { services: unknown[] }) => (
    <div data-testid="services-section" data-services-count={services.length} />
  ),
}));
jest.mock('@/app/components/AssistantSettingsForm', () => ({
  __esModule: true,
  default: () => <div data-testid="assistant-settings-form" />,
}));

import Impostazioni from '@/app/impostazioni/page';

const BUSINESS = {
  id: 'biz-1',
  name: 'M-Barber',
  weeklyHours: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] },
  timezone: 'Europe/Rome',
  slotGranularityMinutes: 30,
  ownerPhoneNumber: null,
  minNoticeHours: 5,
  googleAccessToken: null,
  googleAccessTokenExpiresAt: null,
};

describe('Impostazioni (redesign mobile-first)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetBusiness.mockResolvedValue(BUSINESS);
    mockListServices.mockResolvedValue([{ id: 'svc-1', name: 'Taglio', durationMinutes: 30, priceEuros: 13 }]);
  });

  it('bug che deve restare corretto: mostra un errore onesto se il business non si carica', async () => {
    mockGetBusiness.mockResolvedValue(null);

    render(await Impostazioni());

    expect(mockListServices).not.toHaveBeenCalled();
    expect(screen.getByText(/Non riesco a caricare/)).toBeInTheDocument();
  });

  it('il titolo e- "Impostazioni", con una descrizione breve (non piu- il testo tecnico lungo)', async () => {
    render(await Impostazioni());

    expect(screen.getByRole('heading', { name: 'Impostazioni', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Gestisci orari, servizi e assistente WhatsApp.')).toBeInTheDocument();
    expect(screen.queryByText('Configurazione del salone')).not.toBeInTheDocument();
    expect(screen.queryByText(/guidano l.assistente virtuale/)).not.toBeInTheDocument();
  });

  it('sezione Orari: eyebrow e titolo invariati, passa i dati reali del business', async () => {
    render(await Impostazioni());

    expect(screen.getByText('Orari')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Quando sono disponibile' })).toBeInTheDocument();
    expect(screen.getByTestId('availability-form')).toBeInTheDocument();
  });

  it('sezione Servizi: nuova copy, passa il catalogo reale', async () => {
    render(await Impostazioni());

    expect(screen.getByText('Servizi')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'I servizi che offri ai clienti.' })).toBeInTheDocument();
    expect(screen.getByTestId('services-section')).toHaveAttribute('data-services-count', '1');
  });

  it('sezione Assistente WhatsApp: nuova copy, nessun claim "attivo"', async () => {
    render(await Impostazioni());

    expect(screen.getByText('Assistente WhatsApp')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Configura come deve gestire le richieste dei tuoi clienti.' })
    ).toBeInTheDocument();
    expect(screen.queryByText(/attivo/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('assistant-settings-form')).toBeInTheDocument();
  });

  it('bug reale prevenuto: id "assistant-heading" invariato (il link dalla dashboard punta li-)', async () => {
    render(await Impostazioni());

    expect(document.getElementById('assistant-heading')).toBeInTheDocument();
  });
});
