/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import type { RecentAppointmentItem } from '@/lib/recentAppointments';

const TIMEZONE = 'Europe/Rome';
const BUSINESS_ID = 'biz-1';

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
    startTime: '2026-08-01T10:00:00+02:00',
    endTime: '2026-08-01T10:30:00+02:00',
    createdAt: now,
    updatedAt: now,
    status: 'confirmed',
    ...overrides,
  };
}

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
const mockLimit = jest.fn(() => Promise.resolve(queryResult));
const mockOrder = jest.fn(() => ({ limit: mockLimit }));
const mockEqBusiness = jest.fn(() => ({ order: mockOrder }));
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

// subscribe() e' async (aspetta getSession() prima di chiamare .channel()),
// quindi .on()/.channel() non sono ancora stati chiamati subito dopo
// render(): i test che dipendono dal canale gia' pronto devono aspettare
// che i microtask in sospeso si risolvano.
async function renderAndFlush(props: {
  initialItems: RecentAppointmentItem[];
  businessId: string;
}) {
  const result = render(
    <RecentAppointments
      initialItems={props.initialItems}
      timezone={TIMEZONE}
      businessId={props.businessId}
    />
  );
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
    render(
      <RecentAppointments
        initialItems={[item({ id: 'appt-1' })]}
        timezone={TIMEZONE}
        businessId={BUSINESS_ID}
      />
    );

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
    expect(mockLimit).toHaveBeenCalledWith(5);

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
    expect(mockLimit).not.toHaveBeenCalled();

    // Timer reale, non finto: questo file non usa jest.useFakeTimers()
    // altrove (subscribe() e' async e si intreccia con microtask/act in un
    // modo gia' delicato), niente motivo di introdurli solo per questo
    // test — costa 1.8s in piu' sulla suite, non un problema di affidabilita'.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_800));
    });

    expect(mockLimit).toHaveBeenCalledWith(5);
    expect(screen.queryByText('Maria Rossi')).not.toBeInTheDocument();
  });

  it('si disiscrive dal canale quando il componente viene smontato', async () => {
    const { unmount } = await renderAndFlush({ initialItems: [], businessId: BUSINESS_ID });

    unmount();

    expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
  });

  it('mostra il contatore "nuove" per righe create nelle ultime 12 ore', () => {
    render(
      <RecentAppointments
        initialItems={[item({ id: 'appt-1' })]}
        timezone={TIMEZONE}
        businessId={BUSINESS_ID}
      />
    );

    expect(screen.getByText('1 nuova')).toBeInTheDocument();
  });

  it('non mostra il contatore "nuove" quando nessuna riga e nelle ultime 12 ore', () => {
    const old = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    render(
      <RecentAppointments
        initialItems={[item({ id: 'appt-1', createdAt: old, updatedAt: old })]}
        timezone={TIMEZONE}
        businessId={BUSINESS_ID}
      />
    );

    expect(screen.queryByText(/nuov/)).not.toBeInTheDocument();
  });

  it('mostra una riga cancellata con trattamento visivo distinto e senza il cestino admin', () => {
    render(
      <RecentAppointments
        initialItems={[item({ id: 'appt-1', status: 'cancelled' })]}
        timezone={TIMEZONE}
        businessId={BUSINESS_ID}
      />
    );

    expect(screen.getByText('Cancellato')).toBeInTheDocument();
    expect(screen.getByText('Maria Rossi')).toHaveClass('line-through');
    expect(screen.queryByLabelText('Segna come cancellata')).not.toBeInTheDocument();
  });

  it('mostra il cestino admin solo sulle righe ancora confermate', () => {
    render(
      <RecentAppointments
        initialItems={[item({ id: 'appt-1', status: 'confirmed' })]}
        timezone={TIMEZONE}
        businessId={BUSINESS_ID}
      />
    );

    expect(screen.getByLabelText('Segna come cancellata')).toBeInTheDocument();
    expect(screen.queryByText('Cancellato')).not.toBeInTheDocument();
  });
});
