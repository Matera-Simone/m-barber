import type { ServiceRecord } from './services';

// Logica pura (nessuna chiamata a Supabase qui), testabile in isolamento:
// deduce quali servizi proporre nella sezione "Prenota di nuovo" della
// dashboard cliente a partire dallo storico prenotazioni e dal catalogo
// servizi attuale.

// appointments.service_name e' una FOTOGRAFIA del nome al momento della
// prenotazione (non una foreign key verso services.id): un servizio
// rinominato o rimosso dal catalogo da allora non ha piu' un match qui,
// e viene semplicemente ignorato — mai inventato un prezzo/durata per un
// servizio che non e' (piu') quello configurato (principio 5 di CLAUDE.md).
export function findServiceByName(catalog: ServiceRecord[], name: string): ServiceRecord | null {
  return catalog.find((service) => service.name === name) ?? null;
}

/**
 * Servizi usati piu' di recente (in ordine di recenza, deduplicati),
 * completati con altri servizi del catalogo se lo storico non basta a
 * riempire `max` — cosi' la sezione ha sempre qualcosa da proporre anche
 * a un cliente nuovo, invece di restare vuota.
 */
export function pickRecentServices(
  pastAppointmentServiceNames: string[],
  catalog: ServiceRecord[],
  max: number
): ServiceRecord[] {
  const picked: ServiceRecord[] = [];
  const seenIds = new Set<string>();

  for (const name of pastAppointmentServiceNames) {
    if (picked.length >= max) break;
    const match = findServiceByName(catalog, name);
    if (match && !seenIds.has(match.id)) {
      picked.push(match);
      seenIds.add(match.id);
    }
  }

  for (const service of catalog) {
    if (picked.length >= max) break;
    if (!seenIds.has(service.id)) {
      picked.push(service);
      seenIds.add(service.id);
    }
  }

  return picked;
}
