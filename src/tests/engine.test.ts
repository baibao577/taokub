import { describe, expect, it } from 'vitest';
import { evaluateDocument } from '../engine';

function evalLine(expr: string) {
  const res = evaluateDocument(expr);
  return res.lines[0];
}

describe('SheetPad Engine — Arithmetic, Precedence & Floating Point', () => {
  it('handles basic math, commas, shorthand, and natural aliases', () => {
    expect(evalLine('18,500 * 2').formatted).toBe('37,000');
    expect(evalLine('1.5k + 500').formatted).toBe('2,000');
    expect(evalLine('2.4M / 1k').formatted).toBe('2,400');
    expect(evalLine('1B / 1M').formatted).toBe('1,000');
    expect(evalLine('10 plus 5 minus 3').formatted).toBe('12');
    expect(evalLine('6 times 7 divided by 2').formatted).toBe('21');
    expect(evalLine('17 mod 5').formatted).toBe('2');
    expect(evalLine('2 ^ 10').formatted).toBe('1,024');
  });

  it('handles negative numbers and parentheses precedence accurately', () => {
    expect(evalLine('-(10 + 5) * 2').value?.amount).toBe(-30);
    expect(evalLine('-(10 + 5) * 2').formatted).toBe('-30');
    expect(evalLine('(-5) ^ 2').value?.amount).toBe(25);
    expect(evalLine('2 ^ -3').value?.amount).toBe(0.125);
    expect(evalLine('-10 + 25').value?.amount).toBe(15);
  });

  it('maintains floating-point sanity and clean rounding', () => {
    const fp = evalLine('0.1 + 0.2');
    expect(fp.value?.amount).toBe(0.3);
    expect(fp.formatted).toBe('0.3');
    expect(fp.copyValue).toBe('0.3');

    expect(evalLine('round(3.14159, 2)').value?.amount).toBe(3.14);
    expect(evalLine('ceil(2.1)').value?.amount).toBe(3);
    expect(evalLine('floor(2.9)').value?.amount).toBe(2);
    expect(evalLine('abs(-42.5)').value?.amount).toBe(42.5);
    expect(evalLine('sqrt(144)').value?.amount).toBe(12);
  });
});

describe('SheetPad Engine — Business Percentages', () => {
  it('evaluates add/subtract, chained percentages, reverse VAT, and margin', () => {
    expect(evalLine('1,000 THB + 7%').formatted).toBe('1,070 THB');
    expect(evalLine('1,000 THB - 15%').formatted).toBe('850 THB');
    expect(evalLine('1000 - 10% + 7%').value?.amount).toBe(963);
    expect(evalLine('1070 ex 7%').value?.amount).toBe(1000);
    expect(evalLine('1,070 THB without 7%').formatted).toBe('1,000 THB');
    expect(evalLine('20% of 500 THB').formatted).toBe('100 THB');
    expect(evalLine('20% off 500 THB').formatted).toBe('400 THB');
    expect(evalLine('7% on 1,000 THB').formatted).toBe('1,070 THB');
    expect(evalLine('55,500 THB as % of 120,000 THB').formatted).toBe('46.25%');
    expect(evalLine('700 THB at 30% margin').formatted).toBe('1,000 THB');
  });
});

describe('SheetPad Engine — Currencies & FX Overrides', () => {
  it('converts currencies using bundled rates and document FX overrides', () => {
    expect(evalLine('100 USD in THB').formatted).toBe('3,420 THB');
    expect(evalLine('$20 in THB').formatted).toBe('684 THB');

    const doc = evaluateDocument([
      'jpy = 0.23 thb',
      'Hotel: 32,000 JPY * 3 in THB',
      'Back: 230 THB in JPY',
    ].join('\n'));
    expect(doc.fxOverrides['JPY']).toEqual({ target: 'THB', rate: 0.23, lineIndex: 0 });
    expect(doc.lines[0].role).toBe('meta');
    expect(doc.lines[1].formatted).toBe('22,080 THB');
    expect(doc.lines[2].formatted).toBe('1,000 JPY');
  });

  it('supports `1 jpy = 0.23 thb` syntax and mixed-currency block sums', () => {
    const doc = evaluateDocument([
      '1 jpy = 0.23 thb',
      'Item A: 100 USD',
      'Item B: 3,420 THB',
      'Total: sum',
    ].join('\n'));

    expect(doc.lines[3].formatted).toBe('$200');
    expect(doc.lines[3].value?.amount).toBeCloseTo(200, 6);
  });
});

describe('SheetPad Engine — Effort & Compound Rates', () => {
  it('converts effort units and cancels rates on multiply and divide', () => {
    expect(evalLine('16 hr in md').formatted).toBe('2 md');
    expect(evalLine('1 mw in md').formatted).toBe('5 md');
    expect(evalLine('1 manmonth in md').formatted).toBe('20 md');
    expect(evalLine('21.6 md * 18,000 THB/md').formatted).toBe('388,800 THB');
    expect(evalLine('16 hr * 1,000 THB/hr').formatted).toBe('16,000 THB');
    expect(evalLine('16 hr * 8,000 THB/md').formatted).toBe('16,000 THB');
    expect(evalLine('388,800 THB / 18,000 THB/md').formatted).toBe('21.6 md');
    expect(evalLine('$20/mo in /yr').formatted).toBe('$240/yr');
    expect(evalLine('18,000 THB/md in THB/hr').formatted).toBe('2,250 THB/hr');
    expect(evalLine('2.5M * $3/1M').formatted).toBe('$7.50');
  });
});

describe('SheetPad Engine — Physical, Thai & Temperature Units', () => {
  it('converts time, length, mass, Thai area, volume, data, and temperature', () => {
    expect(evalLine('90 min in hr').formatted).toBe('1.5 hr');
    expect(evalLine('2 hr in min').formatted).toBe('120 min');
    expect(evalLine('100 cm in m').formatted).toBe('1 m');
    expect(evalLine('100 km in mi').formatted).toBe('62.14 mi');
    expect(evalLine('500 g + 1.5 kg').formatted).toBe('2,000 g');
    expect(evalLine('1 rai in m2').formatted).toBe('1,600 m2');
    expect(evalLine('1 rai in ngan').formatted).toBe('4 ngan');
    expect(evalLine('1 ngan in wah').formatted).toBe('100 wah');
    expect(evalLine('500 ml + 1.5 l').formatted).toBe('2,000 ml');
    expect(evalLine('1 gb in mb').formatted).toBe('1,024 mb');
    expect(evalLine('0 c in f').formatted).toBe('32 °F');
    expect(evalLine('100 c in f').formatted).toBe('212 °F');
    expect(evalLine('212 f in c').formatted).toBe('100 °C');
    expect(evalLine('0 c in k').formatted).toBe('273.15 K');
  });
});

describe('SheetPad Engine — Errors & Validation', () => {
  it('reports clear errors on division by zero and incompatible units', () => {
    const divZero = evalLine('100 / 0');
    expect(divZero.role).toBe('error');
    expect(divZero.error).toMatch(/zero/i);

    const mismatch = evalLine('10 km + 5 kg');
    expect(mismatch.role).toBe('error');
    expect(mismatch.error).toMatch(/mismatch/i);
  });
});

describe('SheetPad Engine — Hierarchy, Checkboxes, Modifiers & Thai Labels', () => {
  it('evaluates 3-level deep nested sub-items without double-counting', () => {
    const doc = evaluateDocument([
      'Project:',
      '  Backend:',
      '    Auth: 2 md',
      '    API: 3 md',
      '  Frontend:',
      '    UI: 4 md',
      'Total: sum',
    ].join('\n'));

    expect(doc.lines[0].formatted).toBe('9 md'); // Project
    expect(doc.lines[0].role).toBe('parent');
    expect(doc.lines[0].foldEndLine).toBe(5);
    expect(doc.lines[1].formatted).toBe('5 md'); // Backend
    expect(doc.lines[1].foldEndLine).toBe(3);
    expect(doc.lines[4].formatted).toBe('4 md'); // Frontend
    expect(doc.lines[4].foldEndLine).toBe(5);
    expect(doc.lines[6].formatted).toBe('9 md'); // Total (must not double-count!)
    expect(doc.lines[6].role).toBe('total');
  });

  it('excludes unchecked parent [ ] and all its children from upper totals', () => {
    const doc = evaluateDocument([
      'Core:',
      '  [x] Web App: 10 md',
      '[ ] Optional Mobile:',
      '  iOS: 6 md',
      '  Android: 6 md',
      'Total: sum',
    ].join('\n'));

    expect(doc.lines[0].formatted).toBe('10 md');
    expect(doc.lines[2].role).toBe('skipped');
    expect(doc.lines[3].role).toBe('skipped');
    expect(doc.lines[4].role).toBe('skipped');
    expect(doc.lines[5].formatted).toBe('10 md');
    expect(doc.stats.checkedCount).toBe(1);
    expect(doc.stats.skippedCount).toBe(1);
  });

  it('applies parent group modifiers (+ 10%, / 4, avg)', () => {
    const doc = evaluateDocument([
      'Hotels (+ 10%):',
      '  Night 1: 1,000 THB',
      '  Night 2: 2,000 THB',
      'Dinner (/ 4):',
      '  Main: 1,200 THB',
      '  Drinks: 400 THB',
      'Food (avg):',
      '  Day 1: 300 THB',
      '  Day 2: 500 THB',
    ].join('\n'));

    expect(doc.lines[0].formatted).toBe('3,300 THB');
    expect(doc.lines[3].formatted).toBe('400 THB');
    expect(doc.lines[6].formatted).toBe('400 THB');
  });

  it('supports Thai labels and referencing Thai variable names', () => {
    const doc = evaluateDocument([
      'ค่าโรงแรม: 3,200 THB * 3',
      'ค่าเดินทาง: 1,400 THB',
      'รวมทั้งหมด: ค่าโรงแรม + ค่าเดินทาง',
    ].join('\n'));

    expect(doc.lines[0].formatted).toBe('9,600 THB');
    expect(doc.lines[1].formatted).toBe('1,400 THB');
    expect(doc.lines[2].formatted).toBe('11,000 THB');
  });

  it('supports prev variable and accurate highlight spans', () => {
    const doc = evaluateDocument([
      'Base: 1,000 THB',
      'With Tax: prev + 7%',
    ].join('\n'));

    expect(doc.lines[1].formatted).toBe('1,070 THB');
    const line1 = doc.lines[1];
    const varSpan = line1.highlights.find((h) => h.kind === 'variable');
    expect(varSpan).toBeDefined();
    expect(line1.raw.slice(varSpan!.from, varSpan!.to)).toBe('prev');
  });
});

describe('SheetPad Engine — Excel & Finance Functions', () => {
  it('supports sum, avg, min, max, median, count, pmt, compound, cagr', () => {
    expect(evalLine('sum(10, 20, 30)').value?.amount).toBe(60);
    expect(evalLine('avg(10, 20, 30)').value?.amount).toBe(20);
    expect(evalLine('average(10, 20, 30)').value?.amount).toBe(20);
    expect(evalLine('min(10, 5, 30)').value?.amount).toBe(5);
    expect(evalLine('max(10, 5, 30)').value?.amount).toBe(30);
    expect(evalLine('median(10, 40, 20)').value?.amount).toBe(20);
    expect(evalLine('median(10, 20, 30, 40)').value?.amount).toBe(25);
    expect(evalLine('count(10, 20, 30)').value?.amount).toBe(3);

    // 3,000,000 THB mortgage at 6% annual (0.5%/mo) for 360 months -> ~17,986.52 THB
    const mortgage = evalLine('pmt(6% / 12, 360, 3,000,000 THB)');
    expect(mortgage.value?.amount).toBeCloseTo(17986.52, 1);
    expect(mortgage.value?.unit?.code).toBe('THB');

    // 100,000 THB compounded at 10% for 2 years -> 121,000 THB
    const comp = evalLine('compound(100,000 THB, 10%, 2)');
    expect(comp.formatted).toBe('121,000 THB');

    // 100,000 -> 121,000 over 2 years -> 10% CAGR
    const growth = evalLine('cagr(100,000 THB, 121,000 THB, 2)');
    expect(growth.formatted).toBe('10%');
  });

  it('never leaves undefined line results for trailing comments in parent groups or half-typed edits', () => {
    const cases = [
      // Trailing comment inside parent group (previously skipped finalizeParentGroup)
      'Hotels:\n  Tokyo: 32,000 JPY\n  // maybe add Kyoto later',
      // Trailing fx override inside parent group
      'Group:\n  Item: 100 THB\n  jpy = 0.23 thb',
      // Nested empty parent group inside another parent group
      'Outer:\n  Inner:\n',
      // Half-typed live editing states
      'Flights:\n  [x] \n  [ ] ',
      'jpy = \nHotels:\n  Tokyo: 32,000 +\nTotal: sum',
      '# Title\n\n  indented orphan: 50',
    ];

    for (const input of cases) {
      const res = evaluateDocument(input);
      expect(res.lines.length).toBe(input.split('\n').length);
      res.lines.forEach((line, idx) => {
        expect(line, `line ${idx} in "${input}" must be defined`).toBeDefined();
        expect(line.lineIndex).toBe(idx);
      });
    }

    const withComment = evaluateDocument(cases[0]);
    expect(withComment.lines[0].formatted).toBe('32,000 JPY');
  });

  it('groups sibling nested sub-groups (e.g. Finno and Dime under Investment) cleanly', () => {
    const doc = evaluateDocument([
      'Backup: 175,000',
      'Investment:',
      '  Finno:',
      '    DIY: 644,000',
      '    RMF: 556,000',
      '  Dime:',
      '    US ETF: 300,000',
      'Total: sum',
    ].join('\n'));

    expect(doc.lines[1].formatted).toBe('1,500,000'); // Investment = Finno + Dime
    expect(doc.lines[2].formatted).toBe('1,200,000'); // Finno = DIY + RMF
    expect(doc.lines[5].formatted).toBe('300,000');   // Dime = US ETF
    expect(doc.lines[2].depth).toBe(1);
    expect(doc.lines[5].depth).toBe(1);
    expect(doc.lines[3].depth).toBe(2);
    expect(doc.lines[6].depth).toBe(2);
    // Total: sum -> Backup (175,000) + Investment (1,500,000) = 1,675,000
    expect(doc.lines[7].value?.amount).toBe(1675000);
  });

  it('gives clear error when referencing an empty parent group and supports negative parent modifiers', () => {
    const emptyRef = evaluateDocument([
      'Debt:',
      '[x] House: 1,000,000 thb',
      'Total: sum - Debt',
    ].join('\n'));
    expect(emptyRef.lines[2].error).toBe('"Debt" has no indented items');

    const negGroup = evaluateDocument([
      'Investment: 1,500,000 thb',
      'Debt (* -1):',
      '  [x] House: 1,000,000 thb',
      'Net Worth: sum',
    ].join('\n'));
    expect(negGroup.lines[1].formatted).toBe('-1,000,000 THB');
    expect(negGroup.lines[3].formatted).toBe('500,000 THB');
  });
});
