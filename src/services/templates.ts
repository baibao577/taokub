export type TemplateIconKey = 'travel' | 'manday' | 'budget' | 'blank';

export interface SheetTemplate {
  id: string;
  title: string;
  tag: string;
  iconKey: TemplateIconKey;
  content: string;
}

export const STARTER_TEMPLATES: SheetTemplate[] = [
  {
    id: 'japan-trip',
    title: 'Japan Trip (5 Days, 2 People)',
    tag: 'Travel',
    iconKey: 'travel',
    content: `# Japan Trip — 5 Days, 2 People
// Lock custom exchange rate for card + cash budget
jpy = 0.23 thb

Flights:
  [x] BKK ↔ NRT return: 14,500 THB * 2
  [x] Checked baggage (20kg): 2,400 THB * 2
  [ ] Seat selection: 1,200 THB * 2

Hotels:
  [x] Tokyo Shinjuku (3 nights): 32,000 JPY * 3
  [x] Kawaguchiko Ryokan (1 night): 48,000 JPY

Daily Food & Transport:
  [x] Meals & cafes: 6,500 JPY * 2 * 5
  [x] Suica & Narita Express: 12,000 JPY * 2
  [ ] Optional TeamLab & USJ: 18,000 JPY * 2

Total Trip: sum in THB
Per Person: Total Trip / 2
Avg Per Day: Total Trip / 5
`,
  },
  {
    id: 'client-webapp',
    title: 'Client Web App Estimate',
    tag: 'Manday',
    iconKey: 'manday',
    content: `# Client Web App — Scope & Quotation
rate = 18,000 THB/md

Discovery & Design:
  [x] Requirements & architecture: 2 md
  [x] UI/UX wireframes & system: 3.5 md

Development & QA:
  [x] Frontend & API integration: 8 md
  [x] Auth, billing & deployment: 4 md
  [x] QA & bug fixes: 16 hr in md
  [ ] Optional Mobile App: 10 md

Base Effort: sum
With 20% Buffer: Base Effort + 20%
Subtotal: With 20% Buffer * rate
Grand Total (+ VAT): Subtotal + 7%
In USD (reference): Grand Total (+ VAT) in USD
`,
  },
  {
    id: 'monthly-cashflow',
    title: 'Monthly Cashflow',
    tag: 'Budget',
    iconKey: 'budget',
    content: `# Monthly Cashflow — Personal Budget
Income: 120,000 THB

Fixed Costs:
  [x] Condo rent: 22,000 THB
  [x] Utilities & fiber internet: 3,800 THB
  [x] Cloud, gym & subscriptions: 2,700 THB
  [x] Insurance & savings plan: 8,500 THB

Variable Costs:
  [x] Groceries & household: 12,000 THB
  [x] Dining & coffee: 9,500 THB
  [x] Transport & fuel: 5,500 THB
  [ ] Weekend getaway fund: 6,000 THB

Total Spend: Fixed Costs + Variable Costs
Avg Category: avg(Fixed Costs, Variable Costs)
Monthly Saving: Income - Total Spend
Saving Rate: Monthly Saving as % of Income
Yearly Saving: Monthly Saving * 12
`,
  },
  {
    id: 'blank',
    title: 'Untitled Sheet',
    tag: 'Notes',
    iconKey: 'blank',
    content: `# Untitled Sheet
// Start typing calculations — indent lines to group sub-totals

`,
  },
];

export const INITIAL_SHEETS_TEMPLATES = STARTER_TEMPLATES.filter(
  (t) => t.id !== 'blank',
);
