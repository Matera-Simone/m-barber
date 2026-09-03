/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import type { RecentAppointmentItem } from '@/lib/recentAppointments';
import type { ServiceRecord } from '@/lib/services';

const TIMEZONE = 'Europe/Rome';
const BUSINESS_ID = 'biz-1';
const CALENDAR_URL = 'https://calendar.google.com/calendar/u/0/r';
// 09:00 ora di Roma (+02:00 in agosto/settembre): ancora nel mezzo di una
// giornata tipo, cosi' i test possono avere sia appuntamenti passati che
// futuri rispetto a "adesso".
const NOW_MS = new Date('2026-09-03T07:00:00Z').getTime();

// RecentAppointments monta AdminMarkCancelledButton, che importa
// @/app/actions (Server Action) — quel modulo transita per lib/supabase
// (service role key), che esplode in ambiente jsdom senza le env vars
// reali. Mock minimale, non ci interessa qui cosa fa l'azione davvero.
jest.mock('@/app/actions', () => ({
  markAppointmentCancelledAction: jest.fn(() => Promise.resolve({ success: true })),
}));

import RecentAppointments from '@/app/components/RecentAppointments';

function item(overrides: Partial<RecentAppointmentItem>): RecentAppointmentItem {
  const now = new Date().toISOString();
  return {
    id: 'appt-1',
    serviceName: 'Taglio',
    phoneNumber: '391234567890',
    clientName: 'Maria Rossi',
    // Prima di NOW_MS (07:00 UTC) di proposito: cosi' i test che non
    // riguardano "Prossimo appuntamento" non vedono comparire la stessa
    // riga duplicata anche nella card hero.
    startTime: '2026-09-03T06:00:00Z',
    endTime: '2026-09-03T06:30:00Z',
    createdAt: now,
    updatedAt: now,
    status: 'confirmed',
    ...overrides,
  };
}

function service(overrides: Partial<ServiceRecord> = {}): ServiceRecord {
  return { id: 'svc-taglio', name: 'Taglio', durationMinutes: 30, priceEuros: 13, ...overrides };
}

const SERVICES: ServiceRecord[] = [service()];

// realtime-js espone .channel().on(evento, config, callback).subscribe():
// il mock cattura il callback passato a .on() cosi' il test puo' invocarlo
// a mano per simulare un evento Realtime in arrivo, invece di aprire un
// vero websocket.
type RealtimePayload = { eventType: string; old?: { id: string } };
let capturedCallback: ((payload: RealtimePayload) => void) | null = null;
const mockRemoveChannel = jest.fn();
// .subscribe() nel vero realtime-js restituisce il canale stesso (per
// concatenare chiamate): il mock deve restituire qualcosa di verita', o
// `channel` nel componente resterebbe undefined e removeChannel non
// scatterebbe mai allo smontaggio.
const mockSubscribe = jest.fn(() => ({}));
const mockOn = jest.fn((_event, _config, callback) => {
  capturedCallback = callback;
  return { subscribe: mockSubscribe };
});
const mockChannel = jest.fn(() => ({ on: mockOn }));

let queryResult: { data: unknown[] | null; error: { message: string } | null } = {
  data: [],
  error: null,
};
const mockOrder = jest.fn(() => Promise.resolve(queryResult));
const mockLt = jest.fn(() => ({ order: mockOrder }));
const mockGte = jest.fn(() => ({ lt: mockLt }));
const mockEqBusiness = jest.fn(() => ({ gte: mockGte }));
const mockSelect = jest.fn(() => ({ eq: mockEqBusiness }));
const mockFrom = jest.fn(() => ({ select: mockSelect }));

const mockGetSession = jest.fn(() =>
  Promise.resolve({ data: { session: { access_token: 'fake-token' } }, error: null })
);
const mockSetAuth = jest.fn();

jest.mock('@/lib/supabaseBrowser', () => ({
  getSupabaseBrowserClient: () => ({
    channel: mockChannel,
    removeChannel: mockRemoveChannel,
    from: mockFrom,
    auth: { getSession: mockGetSession },
    realtime: { setAuth: mockSetAuth },
  }),
}));

function supabaseRow(overrides: Partial<RecentAppointmentItem> = {}) {
  const built = item(overrides);
  return {
    id: built.id,
    service_name: built.serviceName,
    phone_number: built.phoneNumber,
    client_name: built.clientName,
    start_time: built.startTime,
    end_time: built.endTime,
    created_at: built.createdAt,
    updated_at: built.updatedAt,
    status: built.status,
  };
}

function renderAgenda(props: { initialItems: RecentAppointmentItem[]; businessId?: string; services?: ServiceRecord[] }) {
  return render(
    <RecentAppointments
      initialItems={props.initialItems}
      timezone={TIMEZONE}
      businessId={props.businessId ?? BUSINESS_ID}
      services={props.services ?? SERVICES}
      calendarUrl={CALENDAR_URL}
      initialNowMs={NOW_MS}
    />
  );
}

// subscribe() e' async (aspetta getSession() prima di chiamare .channel()),
// quindi .on()/.channel() non sono ancora stati chiamati subito dopo
// render(): i test che dipendono dal canale gia' pronto devono aspettare
// che i microtask in sospeso si risolvano.
async function renderAndFlush(props: { initialItems: RecentAppointmentItem[]; businessId: string }) {
  const result = renderAgenda(props);
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return result;
}

describe('RecentAppointments', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedCallback = null;
    queryResult = { data: [], error: null };
  });

  it('mostra le righe iniziali passate dal server, senza aspettare nessun evento', () => {
    renderAgenda({ initialItems: [item({ id: 'appt-1' })] });

    expect(screen.getByText('Maria Rossi')).toBeInTheDocument();
  });

  it('imposta il token della sessione sul client Realtime prima di sottoscrivere il canale, filtrato per business_id', async () => {
    await renderAndFlush({ initialItems: [], businessId: BUSINESS_ID });

    expect(mockGetSession).toHaveBeenCalled();
    expect(mockSetAuth).toHaveBeenCalledWith('fake-token');
    expect(mockChannel).toHaveBeenCalledWith(`appointments-changes-${BUSINESS_ID}`);
    expect(mockOn).toHaveBeenCalledWith(
      'postgres_changes',
      expect.objectContaining({
        event: '*',
        table: 'appointments',
        filter: `business_id=eq.${BUSINESS_ID}`,
      }),
      expect.any(Function)
    );
  });

  it('quando arriva un evento Realtime, ricarica la lista e mostra la riga davvero nuova con l-animazione di ingresso', async () => {
    await renderAndFlush({ initialItems: [item({ id: 'appt-1' })], businessId: BUSINESS_ID });

    queryResult = {
      data: [supabaseRow({ id: 'appt-1' }), supabaseRow({ id: 'appt-2', clientName: 'Luca Bianchi' })],
      error: null,
    };

    await act(async () => {
      capturedCallback?.({ eventType: 'INSERT' });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockEqBusiness).toHaveBeenCalledWith('business_id', BUSINESS_ID);
    expect(mockGte).toHaveBeenCalledWith('start_time', expect.any(String));
    expect(mockLt).toHaveBeenCalledWith('start_time', expect.any(String));
    expect(mockOrder).toHaveBeenCalledWith('start_time', { ascending: true });

    const newRow = screen.getByText('Luca Bianchi').closest('li');
    const oldRow = screen.getByText('Maria Rossi').closest('li');
    expect(newRow).toHaveClass('animate-row-enter');
    expect(oldRow).not.toHaveClass('animate-row-enter');
  });

  it('un refetch fallito non rompe la UI: restano le righe precedenti', async () => {
    await renderAndFlush({ initialItems: [item({ id: 'appt-1' })], businessId: BUSINESS_ID });

    queryResult = { data: null, error: { message: 'connessione persa' } };

    await act(async () => {
      capturedCallback?.({ eventType: 'UPDATE' });
      await Promise.resolve();
    });

    expect(screen.getByText('Maria Rossi')).toBeInTheDocument();
  });

  it('quando arriva una DELETE, anima l-uscita della riga prima di rimuoverla davvero', async () => {
    await renderAndFlush({ initialItems: [item({ id: 'appt-1' })], businessId: BUSINESS_ID });

    queryResult = { data: [], error: null };

    await act(async () => {
      capturedCallback?.({ eventType: 'DELETE', old: { id: 'appt-1' } });
    });

    // Subito dopo l'evento la riga e' ancora nel DOM, marcata "in uscita":
    // il refetch autoritativo non e' ancora scattato.
    expect(screen.getByText('Maria Rossi').closest('li')).toHaveClass('animate-row-exit');
    expect(mockOrder).not.toHaveBeenCalled();

    // Timer reale, non finto: questo file non usa jest.useFakeTimers()
    // altrove (subscribe() e' async e si intreccia con microtask/act in un
    // modo gia' delicato), niente motivo di introdurli solo per questo
    // test — costa 1.8s in piu' sulla suite, non un problema di affidabilita'.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_800));
    });

    expect(mockOrder).toHaveBeenCalledWith('start_time', { ascending: true });
    expect(screen.queryByText('Maria Rossi')).not.toBeInTheDocument();
  });

  it('si disiscrive dal canale quando il componente viene smontato', async () => {
    const { unmount } = await renderAndFlush({ initialItems: [], businessId: BUSINESS_ID });

    unmount();

    expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
  });

  it('mostra il contatore "nuove" per righe create nelle ultime 12 ore', () => {
    renderAgenda({ initialItems: [item({ id: 'appt-1' })] });

    expect(screen.getByText('1 nuova')).toBeInTheDocument();
  });

  it('non mostra il contatore "nuove" quando nessuna riga e nelle ultime 12 ore', () => {
    const old = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    renderAgenda({ initialItems: [item({ id: 'appt-1', createdAt: old, updatedAt: old })] });

    expect(screen.queryByText(/nuov/)).not.toBeInTheDocument();
  });

  it('mostra una riga cancellata con trattamento visivo distinto e senza il menu admin', () => {
    renderAgenda({ initialItems: [item({ id: 'appt-1', status: 'cancelled' })] });

    expect(screen.getByText('Cancellato')).toBeInTheDocument();
    expect(screen.getByText('Maria Rossi')).toHaveClass('line-through');
    expect(screen.queryByLabelText('Segna come cancellata')).not.toBeInTheDocument();
  });

  it('mostra il menu admin ("...") solo sulle righe ancora confermate', () => {
    renderAgenda({ initialItems: [item({ id: 'appt-1', status: 'confirmed' })] });

    expect(screen.getByLabelText('Segna come cancellata')).toBeInTheDocument();
    expect(screen.queryByText('Cancellato')).not.toBeInTheDocument();
  });

  it('riga a timeline: mostra orario, durata e prezzo dal catalogo', () => {
    renderAgenda({
      initialItems: [item({ id: 'appt-1', startTime: '2026-09-03T04:00:00Z', endTime: '2026-09-03T04:45:00Z' })],
    });

    expect(screen.getByText('06:00')).toBeInTheDocument();
    expect(screen.getByText('Taglio · 45 min · €13')).toBeInTheDocument();
  });

  it('bug reale prevenuto: un servizio rinominato/rimosso dal catalogo non mostra un prezzo inventato', () => {
    renderAgenda({ initialItems: [item({ id: 'appt-1', serviceName: 'Servizio sparito' })] });

    expect(screen.getByText('Servizio sparito · 30 min')).toBeInTheDocument();
  });

  it('una riga cancellata non mostra il prezzo (irrilevante, gia barrata)', () => {
    renderAgenda({ initialItems: [item({ id: 'appt-1', status: 'cancelled' })] });

    expect(screen.getByText('Taglio · 30 min')).toBeInTheDocument();
  });

  it('la barra di un appuntamento prenotato e verde', () => {
    renderAgenda({ initialItems: [item({ id: 'appt-1', status: 'confirmed' })] });

    const bar = document.querySelector('[aria-hidden="true"].w-\\[3px\\]');
    expect(bar).toHaveClass('bg-moss');
  });

  it('la barra di un appuntamento cancellato e rossa attenuata, non verde', () => {
    renderAgenda({ initialItems: [item({ id: 'appt-1', status: 'cancelled' })] });

    const bar = document.querySelector('[aria-hidden="true"].w-\\[3px\\]');
    expect(bar).toHaveClass('bg-brick/60');
  });

  it('separatore sottile tra le righe (divide-y sul contenitore), non un bordo per singola riga', () => {
    renderAgenda({
      initialItems: [item({ id: 'appt-1' }), item({ id: 'appt-2', clientName: 'Luca Bianchi' })],
    });

    const list = screen.getByText('Maria Rossi').closest('ul');
    expect(list).toHaveClass('divide-y');
    expect(screen.getByText('Maria Rossi').closest('li')).not.toHaveClass('border');
  });

  describe('Prossimo appuntamento', () => {
    it('mostra il primo appuntamento confermato ancora nel futuro, con il countdown', () => {
      renderAgenda({
        initialItems: [
          item({ id: 'passato', startTime: '2026-09-03T08:00:00Z', clientName: 'Gia passato' }),
          item({ id: 'prossimo', startTime: '2026-09-03T07:23:00Z', clientName: 'Giuseppe Vinci' }),
        ],
      });

      const heading = screen.getByText('Prossimo appuntamento').closest('section');
      expect(heading).not.toBeNull();
      expect(heading!.textContent).toContain('Giuseppe Vinci');
      expect(heading!.textContent).toContain('Tra 23 minuti');
    });

    it('nessun appuntamento futuro oggi: messaggio esplicito, non una sezione vuota', () => {
      renderAgenda({
        initialItems: [item({ id: 'passato', startTime: '2026-09-03T06:00:00Z' })],
      });

      expect(screen.getByText('Non hai altri appuntamenti oggi.')).toBeInTheDocument();
    });

    it('un appuntamento cancellato nel futuro non conta come "prossimo"', () => {
      renderAgenda({
        initialItems: [item({ id: 'cancellato', status: 'cancelled', startTime: '2026-09-03T08:00:00Z' })],
      });

      expect(screen.getByText('Non hai altri appuntamenti oggi.')).toBeInTheDocument();
    });
  });

  describe('KPI della giornata', () => {
    it('conta solo i confermati, somma prezzo e durata dal catalogo', () => {
      renderAgenda({
        initialItems: [
          item({ id: 'a', startTime: '2026-09-03T08:00:00Z', endTime: '2026-09-03T08:30:00Z' }),
          item({ id: 'b', startTime: '2026-09-03T09:00:00Z', endTime: '2026-09-03T09:30:00Z' }),
          item({ id: 'c', status: 'cancelled' }),
        ],
      });

      const kpiSection = screen.getByLabelText('Riepilogo della giornata');
      expect(kpiSection.textContent).toContain('2');
      expect(kpiSection.textContent).toContain('Appuntamenti');
      expect(kpiSection.textContent).toContain('€26');
      expect(kpiSection.textContent).toContain('Incasso previsto');
      expect(kpiSection.textContent).toContain('1h');
      expect(kpiSection.textContent).toContain('Tempo di lavoro');
    });
  });

  describe('Indicatore "adesso"', () => {
    it('inserisce la riga ADESSO nella posizione corretta tra gli appuntamenti', () => {
      renderAgenda({
        initialItems: [
          item({ id: 'passato', startTime: '2026-09-03T06:00:00Z', clientName: 'Passato' }),
          item({ id: 'futuro', startTime: '2026-09-03T08:00:00Z', clientName: 'Futuro' }),
        ],
      });

      const rows = Array.from(document.querySelectorAll('ul li'));
      const labels = rows.map((row) => row.textContent ?? '');
      const nowIdx = labels.findIndex((text) => text.includes('Adesso'));
      const pastIdx = labels.findIndex((text) => text.includes('Passato'));
      const futureIdx = labels.findIndex((text) => text.includes('Futuro'));

      expect(nowIdx).toBeGreaterThan(pastIdx);
      expect(nowIdx).toBeLessThan(futureIdx);
    });
  });

  describe('Empty state', () => {
    it('nessun appuntamento oggi: messaggio elegante e CTA verso Google Calendar', () => {
      renderAgenda({ initialItems: [] });

      expect(screen.getByText('Nessun appuntamento oggi')).toBeInTheDocument();
      expect(screen.getByText('Goditi la giornata libera.')).toBeInTheDocument();
      const cta = screen.getByRole('link', { name: /Nuovo appuntamento/ });
      expect(cta).toHaveAttribute('href', CALENDAR_URL);
    });
  });
});
