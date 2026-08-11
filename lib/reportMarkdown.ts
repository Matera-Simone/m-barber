// Parser minimo, non un motore CommonMark completo: basta a interpretare
// esattamente il formato che il prompt in lib/adminReport.ts chiede al
// modello (intestazioni #/##/### e tabelle in stile GFM), non markdown
// arbitrario. AdminReportChat lo usa per mostrare le prenotazioni come
// una vera tabella invece che come prosa con asterischi alla lettera.
export type ReportBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'paragraph'; text: string };

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));
}

export function parseReportMarkdown(text: string): ReportBlock[] {
  const lines = text.split('\n');
  const blocks: ReportBlock[] = [];
  let paragraphLines: string[] = [];

  function flushParagraph() {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paragraphLines.join(' ').trim() });
      paragraphLines = [];
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);

    if (headingMatch) {
      flushParagraph();
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2].trim(),
      });
      continue;
    }

    // Una tabella e' riconosciuta solo dalla riga di separazione subito
    // dopo (es. "| --- | --- |"): senza questo controllo, qualunque riga
    // con un pipe dentro (anche solo un numero di telefono scritto
    // storto) verrebbe scambiata per l'inizio di una tabella.
    if (line.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      flushParagraph();
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes('|') && lines[j].trim() !== '') {
        rows.push(splitTableRow(lines[j]));
        j += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      i = j - 1;
      continue;
    }

    if (line.trim() === '') {
      flushParagraph();
      continue;
    }

    paragraphLines.push(line.trim());
  }

  flushParagraph();
  return blocks;
}
