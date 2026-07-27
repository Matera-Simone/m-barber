import { isAffirmativeConfirmation } from '@/lib/confirmation';

describe('isAffirmativeConfirmation', () => {
  it.each([
    ['Si', true],
    ['sì', true],
    ['Sì!', true],
    ['Ok', true],
    ['Va bene', true],
    ['Confermo', true],
    ['Si, confermo', true],
    ['Perfetto, a domani!', true],
    // "no" e "ma" non devono scattare solo perche' compaiono come
    // sottostringa di un'altra parola ("nome", "mario").
    ['Confermo, il nome e Mario', true],
  ])('accetta "%s" come conferma affermativa', (text, expected) => {
    expect(isAffirmativeConfirmation(text)).toBe(expected);
  });

  it.each([
    // Bug riprodotto in produzione: e' una domanda, non una conferma.
    ['Sei libero domani alle 15 per un taglio?', false],
    // Punto interrogativo + richiesta di un orario diverso: ambiguo, va
    // rifiutato (il modello dovrebbe reagire con un nuovo check_availability,
    // non con una prenotazione).
    ['puoi fare le 16 invece?', false],
    ['No, preferisco un altro giorno', false],
    ['Si ma puoi spostarlo alle 16?', false],
    ['Veramente vorrei cambiare orario', false],
    ['Aspetta, fammi pensare', false],
    // Conferma genuina ma troppo lunga: rifiutata di proposito. E' il
    // bias verso il rifiuto scelto deliberatamente (falso negativo
    // accettabile, mai un falso positivo).
    [
      'Si, va benissimo, confermo pure il taglio e barba per domani alle 15 grazie mille',
      false,
    ],
  ])('rifiuta "%s"', (text, expected) => {
    expect(isAffirmativeConfirmation(text)).toBe(expected);
  });
});
