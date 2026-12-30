import { describe, expect, it } from 'vitest';
import { evaluateDocument } from '../engine';
import { STARTER_TEMPLATES } from '../services/templates';

function byLabel(result: ReturnType<typeof evaluateDocument>, label: string) {
  const found = result.lines.find(
    (l) => l.label?.toLowerCase() === label.toLowerCase(),
  );
  if (!found) {
    throw new Error(`Line with label "${label}" not found`);
  }
  return found;
}

describe('North-Star Golden Sheets', () => {
  it('Sheet 1: Japan Trip (5 Days, 2 People)', () => {
    const sheet = [
      '# Japan Trip (5 Days, 2 People)',
      'jpy = 0.23 thb',
      '',
      'Flights:',
      '  [x] Roundtrip Airfare (2 pax): 18,500 THB * 2',
      'Hotels:',
      '  [x] Tokyo 3 nights: 32,000 JPY * 3 in THB',
      '  [x] Osaka 2 nights: 17,000 JPY * 2 in THB',
      'Daily Food & Transport:',
      '  [x] Food & JR Pass (5 days): 15,000 JPY * 5 in THB',
      '',
      'Total Trip: sum',
      'Per Person: Total Trip / 2',
      'Avg Per Day: Total Trip / 5',
    ].join('\n');

    const res = evaluateDocument(sheet);

    expect(byLabel(res, 'Flights').formatted).toBe('37,000 THB');
    expect(byLabel(res, 'Hotels').formatted).toBe('29,900 THB');
    expect(byLabel(res, 'Daily Food & Transport').formatted).toBe('17,250 THB');
    expect(byLabel(res, 'Total Trip').formatted).toBe('84,150 THB');
    expect(byLabel(res, 'Total Trip').role).toBe('total');
    expect(byLabel(res, 'Per Person').formatted).toBe('42,075 THB');
    expect(byLabel(res, 'Avg Per Day').formatted).toBe('16,830 THB');
    expect(res.headline).toBe('84,150 THB');
  });

  it('Sheet 2: Client Web App Estimate', () => {
    const sheet = [
      '# Client Web App Estimate',
      'rate = 18,000 THB/md',
      '',
      'Discovery:',
      '  [x] Workshop & Wireframes: 4 md',
      'Dev & QA:',
      '  [x] Core Web App: 12 md',
      '  [x] QA & Bugfix: 16 hr in md',
      '  [ ] Optional Mobile: 10 md',
      '',
      'Base Effort: sum',
      'With 20% Buffer: Base Effort + 20%',
      'Subtotal: With 20% Buffer * rate',
      'Grand Total (+ VAT): Subtotal + 7%',
    ].join('\n');

    const res = evaluateDocument(sheet);

    expect(byLabel(res, 'Discovery').formatted).toBe('4 md');
    expect(byLabel(res, 'QA & Bugfix').formatted).toBe('2 md');
    expect(byLabel(res, 'Optional Mobile').role).toBe('skipped');
    expect(byLabel(res, 'Dev & QA').formatted).toBe('14 md');
    expect(byLabel(res, 'Base Effort').formatted).toBe('18 md');
    expect(byLabel(res, 'With 20% Buffer').formatted).toBe('21.6 md');
    expect(byLabel(res, 'Subtotal').formatted).toBe('388,800 THB');
    expect(byLabel(res, 'Subtotal').trace?.title).toBe('Unit Cancellation');
    expect(byLabel(res, 'Grand Total (+ VAT)').formatted).toBe('416,016 THB');
    expect(byLabel(res, 'Grand Total (+ VAT)').role).toBe('total');
    expect(res.headline).toBe('416,016 THB');
    expect(res.stats.skippedCount).toBe(1);
    expect(res.stats.checkedCount).toBe(3);
  });

  it('Sheet 3: Monthly Cashflow', () => {
    const sheet = [
      '# Monthly Cashflow',
      'Income: 120,000 THB',
      '',
      'Fixed Costs:',
      '  Rent: 25,000 THB',
      '  Utilities: 3,500 THB',
      '  Insurance: 10,000 THB',
      'Variable Costs:',
      '  Food & Dining: 16,000 THB',
      '  Transport & Misc: 10,000 THB',
      'Total Spend: sum',
      'Avg Category: avg',
      '',
      'Monthly Saving: Income - Total Spend',
      'Saving Rate: Monthly Saving as % of Income',
      'Yearly Saving: Monthly Saving * 12',
    ].join('\n');

    const res = evaluateDocument(sheet);

    expect(byLabel(res, 'Income').formatted).toBe('120,000 THB');
    expect(byLabel(res, 'Fixed Costs').formatted).toBe('38,500 THB');
    expect(byLabel(res, 'Variable Costs').formatted).toBe('26,000 THB');
    expect(byLabel(res, 'Total Spend').formatted).toBe('64,500 THB');
    expect(byLabel(res, 'Avg Category').formatted).toBe('32,250 THB');
    expect(byLabel(res, 'Monthly Saving').formatted).toBe('55,500 THB');
    expect(byLabel(res, 'Monthly Saving').role).toBe('total');
    expect(byLabel(res, 'Saving Rate').formatted).toBe('46.25%');
    expect(byLabel(res, 'Yearly Saving').formatted).toBe('666,000 THB');
    expect(res.headline).toBe('55,500 THB');
  });

  it('Starter Templates evaluate with zero errors and accurate cross-section sums', () => {
    const travel = STARTER_TEMPLATES.find((t) => t.id === 'japan-trip')!;
    const travelRes = evaluateDocument(travel.content);
    expect(travelRes.lines.filter((l) => l.error)).toHaveLength(0);
    // 33,800 THB + (144,000 + 89,000) * 0.23 THB = 33,800 + 53,590 = 87,390 THB
    expect(byLabel(travelRes, 'Total Trip').formatted).toBe('87,390 THB');
    expect(byLabel(travelRes, 'Per Person').formatted).toBe('43,695 THB');
    expect(byLabel(travelRes, 'Avg Per Day').formatted).toBe('17,478 THB');

    const manday = STARTER_TEMPLATES.find((t) => t.id === 'client-webapp')!;
    const mandayRes = evaluateDocument(manday.content);
    expect(mandayRes.lines.filter((l) => l.error)).toHaveLength(0);
    // Discovery (5.5 md) + Dev & QA (14 md) = 19.5 md; +20% = 23.4 md; * 18,000 = 421,200; +7% = 450,684 THB
    expect(byLabel(mandayRes, 'Base Effort').formatted).toBe('19.5 md');
    expect(byLabel(mandayRes, 'With 20% Buffer').formatted).toBe('23.4 md');
    expect(byLabel(mandayRes, 'Subtotal').formatted).toBe('421,200 THB');
    expect(byLabel(mandayRes, 'Grand Total (+ VAT)').formatted).toBe('450,684 THB');

    const budget = STARTER_TEMPLATES.find((t) => t.id === 'monthly-cashflow')!;
    const budgetRes = evaluateDocument(budget.content);
    expect(budgetRes.lines.filter((l) => l.error)).toHaveLength(0);
    expect(byLabel(budgetRes, 'Monthly Saving').formatted).toBe('56,000 THB');
  });
});
