// Les noms de médicaments de ces tests sont INVENTÉS (démonstration).
import { describe, expect, it } from 'vitest';
import { nameKey, sqlText, toSql, validateAll, validateEntry } from './glossaire-lib.mjs';

const ok = {
  latin_name: 'Exemplium',
  source: 'Démonstration',
  validated_by: 'Pharmacien·ne de démonstration',
};

describe('nameKey (même clé que la base)', () => {
  it('minuscules, sans accents, espaces réduits', () => {
    expect(nameKey('  Évalène   DÉMO ')).toBe('evalene demo');
    expect(nameKey('ÀÂÄÉÈÊËÎÏÔÖÙÛÜÇÑ')).toBe('aaaeeeeiioouuucn');
  });
  it('laisse l’arabe et les autres lettres telles quelles', () => {
    expect(nameKey('اكسمبليوم X')).toBe('اكسمبليوم x');
  });
});

describe('validateEntry', () => {
  it('accepte une entrée minimale et une entrée complète', () => {
    expect(validateEntry(ok)).toEqual([]);
    expect(
      validateEntry({
        ...ok,
        active_ingredient: 'exemplicine',
        french_name: 'Exemplium',
        arabic_name: 'اكسمبليوم',
        arabic_kind: 'transliteration',
        source_url: 'https://exemple.test/notice',
      }),
    ).toEqual([]);
  });
  it('refuse une entrée sans source ou sans validateur', () => {
    expect(validateEntry({ ...ok, source: '  ' })).toContain('source obligatoire (d’où vient le nom)');
    expect(validateEntry({ ...ok, validated_by: undefined })).toContain(
      'validated_by obligatoire (qui a validé)',
    );
  });
  it('refuse une forme arabe sans son type, et inversement, et un type inconnu', () => {
    expect(validateEntry({ ...ok, arabic_name: 'اسم' }).join()).toMatch(/vont ensemble/);
    expect(validateEntry({ ...ok, arabic_kind: 'transliteration' }).join()).toMatch(/vont ensemble/);
    expect(validateEntry({ ...ok, arabic_name: 'اسم', arabic_kind: 'invente' }).join()).toMatch(
      /arabic_kind/,
    );
  });
  it('refuse un champ inconnu (faute de frappe), un lien non http(s) et un caractère de contrôle', () => {
    expect(validateEntry({ ...ok, latin_nmae: 'x' }).join()).toMatch(/champ inconnu/);
    expect(validateEntry({ ...ok, source_url: 'javascript:alert(1)' }).join()).toMatch(/source_url/);
    expect(validateEntry({ ...ok, source: 'a\u0000b' }).join()).toMatch(/contrôle/);
  });
  it('refuse les textes trop longs', () => {
    expect(validateEntry({ ...ok, latin_name: 'x'.repeat(121) }).join()).toMatch(/120/);
  });
});

describe('validateAll', () => {
  it('signale les doublons de clé (accents et casse ignorés)', () => {
    const { errors } = validateAll([ok, { ...ok, latin_name: 'EXEMPLIUM ' }]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ index: 1 });
    expect(errors[0].messages.join()).toMatch(/doublon/);
  });
  it('un fichier qui n’est pas un tableau est refusé', () => {
    expect(validateAll({}).errors[0].messages[0]).toMatch(/tableau/);
  });
});

describe('toSql', () => {
  it('double les apostrophes et met null pour les valeurs absentes', () => {
    expect(sqlText("l'exemple")).toBe("'l''exemple'");
    expect(sqlText(undefined)).toBe('null');
    const sql = toSql([{ ...ok, source: "Notice de l'exemple" }]);
    expect(sql).toContain("'Notice de l''exemple'");
    expect(sql).toMatch(/^begin;/);
    expect(sql).toMatch(/commit;\n$/);
    expect(sql).toContain("on conflict (name_key) where status = 'validated' do nothing");
    expect(sql).toContain("'validated'");
  });
  it('ne peut pas être détourné par une apostrophe dans une valeur', () => {
    const sql = toSql([{ ...ok, latin_name: "x'); drop table public.profiles; --" }]);
    expect(sql).toContain("'x''); drop table public.profiles; --'");
  });
});
