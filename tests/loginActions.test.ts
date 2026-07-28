// jest.mock viene "hoistato" sopra qualunque const dichiarata prima di lui:
// i mock vanno quindi referenziati dentro un wrapper (chiusura), non
// passati direttamente, altrimenti e' un ReferenceError da temporal dead
// zone (stessa nota gia' in tests/ai.test.ts).
const mockSignInWithPassword = jest.fn();
const mockSignOut = jest.fn();
const mockCreateSupabaseServerClient = jest.fn();
mockCreateSupabaseServerClient.mockReturnValue({
  auth: { signInWithPassword: mockSignInWithPassword, signOut: mockSignOut },
});
jest.mock('@/lib/supabaseAuth', () => ({
  createSupabaseServerClient: (...args: unknown[]) => mockCreateSupabaseServerClient(...args),
}));

// redirect() in Next.js lancia un errore speciale per interrompere il
// rendering: lo riproduciamo cosi' il test verifica sia che venga chiamato
// con il percorso giusto, sia che il codice successivo non venga eseguito.
// Nessun tipo esplicito sull'implementazione (jest.fn() semplice, non
// jest.fn((path: string) => ...)): altrimenti TS inferisce una firma
// precisa e lo spread di args: unknown[] nel wrapper sopra non tipizza.
const mockRedirect = jest.fn();
mockRedirect.mockImplementation((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

import { signInAction, signOutAction } from '@/app/login/actions';

describe('signInAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rifiuta input non validi senza chiamare Supabase', async () => {
    const result = await signInAction({ email: 'non-email', password: '' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });

  it('bug corretto: su credenziali valide restituisce success:true invece di chiamare redirect() (che il chiamante imperativo non riceve in modo affidabile)', async () => {
    mockSignInWithPassword.mockResolvedValue({ error: null });

    const result = await signInAction({ email: 'mario@esempio.it', password: 'segreta123' });

    expect(result).toEqual({ success: true });
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: 'mario@esempio.it',
      password: 'segreta123',
    });
  });

  it('su credenziali sbagliate risponde con un messaggio generico, senza redirigere', async () => {
    mockSignInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });

    const result = await signInAction({ email: 'mario@esempio.it', password: 'sbagliata' });

    expect(result).toEqual({ success: false, error: 'Email o password non corretti.' });
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});

describe('signOutAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('esegue il signOut e redirige al login', async () => {
    mockSignOut.mockResolvedValue({ error: null });

    await expect(signOutAction()).rejects.toThrow('NEXT_REDIRECT:/login');

    expect(mockSignOut).toHaveBeenCalled();
  });
});
