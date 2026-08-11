import { parseReportMarkdown } from '@/lib/reportMarkdown';

describe('parseReportMarkdown', () => {
  it('riconosce un-intestazione seguita da una tabella GFM', () => {
    const text = `### Domani, 12-08-2026

| Cliente | Numero | Servizio | Orario |
| --- | --- | --- | --- |
| Mario Rossi | +391234567890 | Taglio | 11:00 |`;

    const blocks = parseReportMarkdown(text);

    expect(blocks).toEqual([
      { type: 'heading', level: 3, text: 'Domani, 12-08-2026' },
      {
        type: 'table',
        headers: ['Cliente', 'Numero', 'Servizio', 'Orario'],
        rows: [['Mario Rossi', '+391234567890', 'Taglio', '11:00']],
      },
    ]);
  });

  it('raccoglie tutte le righe della tabella finche non trova una riga vuota o senza pipe', () => {
    const text = `| Cliente | Servizio |
| --- | --- |
| Mario Rossi | Taglio |
| Luca Bianchi | Barba |

Altro testo dopo.`;

    const blocks = parseReportMarkdown(text);

    expect(blocks).toEqual([
      {
        type: 'table',
        headers: ['Cliente', 'Servizio'],
        rows: [
          ['Mario Rossi', 'Taglio'],
          ['Luca Bianchi', 'Barba'],
        ],
      },
      { type: 'paragraph', text: 'Altro testo dopo.' },
    ]);
  });

  it('non scambia una riga qualunque con un pipe per una tabella senza la riga di separazione', () => {
    const text = 'Il cliente ha scritto "prezzo | costo?" ma non è una tabella.';

    const blocks = parseReportMarkdown(text);

    expect(blocks).toEqual([{ type: 'paragraph', text }]);
  });

  it('testo semplice senza intestazioni o tabelle resta un unico paragrafo', () => {
    const blocks = parseReportMarkdown('Non ci sono prenotazioni per domani.');

    expect(blocks).toEqual([{ type: 'paragraph', text: 'Non ci sono prenotazioni per domani.' }]);
  });

  it('righe consecutive senza riga vuota restano un solo paragrafo, unite con uno spazio', () => {
    const blocks = parseReportMarkdown('Prima riga\nSeconda riga');

    expect(blocks).toEqual([{ type: 'paragraph', text: 'Prima riga Seconda riga' }]);
  });

  it('una riga vuota separa due paragrafi distinti', () => {
    const blocks = parseReportMarkdown('Primo paragrafo.\n\nSecondo paragrafo.');

    expect(blocks).toEqual([
      { type: 'paragraph', text: 'Primo paragrafo.' },
      { type: 'paragraph', text: 'Secondo paragrafo.' },
    ]);
  });

  it('riconosce intestazioni di livello 1 e 2', () => {
    const blocks = parseReportMarkdown('# Titolo\n## Sottotitolo');

    expect(blocks).toEqual([
      { type: 'heading', level: 1, text: 'Titolo' },
      { type: 'heading', level: 2, text: 'Sottotitolo' },
    ]);
  });
});
