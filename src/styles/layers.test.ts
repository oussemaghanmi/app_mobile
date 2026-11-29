import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');

/** Corps du premier bloc `@layer components { … }` (accolades équilibrées). */
function componentsLayer(source: string): string {
  const start = source.indexOf('@layer components');
  if (start === -1) return '';
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i);
  }
  return '';
}

const layer = componentsLayer(css);
const outside = css.replace(layer, '');

describe('couches Tailwind (#172)', () => {
  it.each(['.btn', '.btn-danger', '.card', '.input'])(
    '%s est dans @layer components : une classe utilitaire (bg-…, p-…) peut la surcharger',
    (selector) => {
      const declaration = new RegExp(`(^|\\s)\\${selector}\\s*\\{`, 'm');
      expect(layer).toMatch(declaration);
      expect(outside).not.toMatch(declaration);
    },
  );
});
