import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { medicationKey, parseNotice, samePassages } from './notices-lib.mjs';

const doc = (head, body = '## Rubrique A\nTexte A.\n\n## Rubrique B\nTexte B\nsur deux lignes.\n') =>
  `---\n${head}\n---\n${body}`;
const full = 'medicament: Démonstramol\ntitre: Démo\nsource: Inventé\ndate: 2024-01-01\nvalide_par: Équipe';

describe('notices (#199)', () => {
  it('découpe par rubrique et lit les métadonnées', () => {
    const { notice, errors } = parseNotice(doc(full));
    expect(errors).toEqual([]);
    expect(notice).toMatchObject({ medication: 'Démonstramol', language: 'fr', documentDate: '2024-01-01' });
    expect(notice.passages).toEqual([
      { section: 'Rubrique A', body: 'Texte A.' },
      { section: 'Rubrique B', body: 'Texte B\nsur deux lignes.' },
    ]);
  });

  it('refuse un document sans source, sans date ou sans validateur', () => {
    expect(parseNotice(doc(full.replace('source: Inventé', ''))).errors.join()).toMatch(/source/);
    expect(parseNotice(doc(full.replace('date: 2024-01-01', 'date: hier'))).errors.join()).toMatch(/date/);
    expect(parseNotice(doc(full.replace('valide_par: Équipe', ''))).errors.join()).toMatch(/valide_par/);
    expect(parseNotice('pas d’en-tête').errors.join()).toMatch(/en-tête/);
    expect(parseNotice(doc(full, 'texte sans rubrique')).errors.join()).toMatch(/aucune rubrique/);
    expect(parseNotice(doc(full.replace('date', 'langue: de\ndate'))).errors.join()).toMatch(/langue/);
  });

  it('clé de médicament : casse et espaces seulement, aucune approximation', () => {
    expect(medicationKey('  Démonstramol   500 MG ')).toBe('démonstramol 500 mg');
    expect(medicationKey('Démonstramol')).not.toBe(medicationKey('Demonstramol'));
    expect(medicationKey('  ')).toBeNull();
  });

  it('réingestion : un document identique est reconnu (aucune nouvelle version)', () => {
    const { notice } = parseNotice(doc(full));
    expect(
      samePassages(
        notice.passages,
        notice.passages.map((p) => ({ ...p })),
      ),
    ).toBe(true);
    expect(samePassages(notice.passages, [notice.passages[0]])).toBe(false);
  });

  it('les notices de démonstration du dépôt sont valables et marquées comme telles', () => {
    const text = readFileSync(join(process.cwd(), 'supabase/demo-notices/demonstramol.md'), 'utf8');
    const { notice, errors } = parseNotice(text);
    expect(errors).toEqual([]);
    expect(notice.title).toMatch(/DÉMONSTRATION/);
    expect(notice.passages).toHaveLength(5);
  });
});
