import { describe, expect, it } from 'vitest';
import { parseSalaries, type ImportElement } from './importer.ts';

const elements: ImportElement[] = [
  { id: 'max_verstappen', kind: 'driver', code: 'VER', name: 'Max Verstappen' },
  { id: 'alonso', kind: 'driver', code: 'ALO', name: 'Fernando Alonso' },
  { id: 'perez', kind: 'driver', code: 'PER', name: 'Sergio Pérez' },
  { id: 'red_bull', kind: 'constructor', name: 'Red Bull' },
  { id: 'rb', kind: 'constructor', name: 'RB F1 Team' },
  { id: 'aston_martin', kind: 'constructor', name: 'Aston Martin' },
];

describe('parseSalaries', () => {
  it('reads one element per line in common formats', () => {
    const text = 'Max Verstappen  Red Bull Racing  £28.4M\nALO 9.6\nPerez £7,2m\nRacing Bulls 12.0M\nAston Martin – 6.4';
    expect(parseSalaries(text, elements)).toEqual({
      salaries: { max_verstappen: 28.4, alonso: 9.6, perez: 7.2, rb: 12, aston_martin: 6.4 },
      unmatched: [],
    });
  });

  it('pairs a name with a salary on a following line (card layouts)', () => {
    const text = 'Verstappen\nRed Bull Racing\n£28.4M\nPts 154\nFernando Alonso\nAston Martin\n£9.6M';
    // The team line under a driver is skipped; the next £ amount belongs to the driver.
    expect(parseSalaries(text, elements)).toEqual({ salaries: { max_verstappen: 28.4, alonso: 9.6 }, unmatched: [] });
  });

  it('still reads a constructor list', () =>
    expect(parseSalaries('Red Bull\n£28.0M\nAston Martin\n£6.4M', elements).salaries).toEqual({ red_bull: 28, aston_martin: 6.4 }));

  it('ignores accents and case for names, and points totals without £/M', () => {
    const out = parseSalaries('sergio pérez  154 pts  £7.2M\nalso ran 12', elements);
    expect(out.salaries).toEqual({ perez: 7.2 });
  });

  it('reports salaries it cannot place', () => {
    expect(parseSalaries('Mystery Driver £5.0M', elements)).toEqual({ salaries: {}, unmatched: ['Mystery Driver £5.0M'] });
  });
});
