import type { DocumentEvalResult, LineEvalResult } from '../engine/types';

function escapeMdCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function extractExpression(line: LineEvalResult): string {
  let text = line.raw.trim();
  // Strip inline comments
  const commentIdx = text.indexOf('//');
  if (commentIdx >= 0) {
    text = text.slice(0, commentIdx).trim();
  }
  // Strip checkbox prefix
  text = text.replace(/^\[[ xX]\]\s*/, '');

  if (line.label) {
    const colonIdx = text.indexOf(':');
    const eqIdx = text.indexOf('=');
    const sepIdx =
      colonIdx >= 0 && eqIdx >= 0
        ? Math.min(colonIdx, eqIdx)
        : Math.max(colonIdx, eqIdx);
    if (sepIdx >= 0) {
      return text.slice(sepIdx + 1).trim();
    }
  }
  return text;
}

export function exportToMarkdownTable(evalResult: DocumentEvalResult): string {
  const rows: string[] = [
    '| Item | Expression | Value |',
    '| :--- | :--- | ---: |',
  ];

  for (const line of evalResult.lines) {
    if (
      line.kind === 'blank' ||
      line.kind === 'comment' ||
      line.kind === 'text' ||
      line.role === 'none' ||
      line.role === 'skipped' ||
      line.checkbox === 'unchecked'
    ) {
      continue;
    }

    if (line.kind === 'heading') {
      const headingText = escapeMdCell(line.raw.replace(/^#+\s*/, ''));
      if (headingText) {
        rows.push(`| **${headingText}** | | |`);
      }
      continue;
    }

    if (line.kind === 'fx_override') {
      const expr = escapeMdCell(line.raw.trim());
      rows.push(`| *FX Rate* | \`${expr}\` | ${escapeMdCell(line.formatted)} |`);
      continue;
    }

    const isBold = line.role === 'parent' || line.role === 'total';
    const indentPrefix =
      line.depth > 0 ? `${'&nbsp;&nbsp;'.repeat(line.depth - 1)}↳ ` : '';

    const rawItem = line.label ?? (line.hasChildren ? line.raw.trim().replace(/:$/, '') : '—');
    const itemClean = escapeMdCell(rawItem);
    const itemCell = isBold
      ? `${indentPrefix}**${itemClean}**`
      : `${indentPrefix}${itemClean}`;

    const rawExpr = line.hasChildren ? '' : extractExpression(line);
    const exprCell = rawExpr ? `\`${escapeMdCell(rawExpr)}\`` : '';

    const valClean = escapeMdCell(line.formatted || (line.error ? `Error: ${line.error}` : ''));
    const valCell = isBold && valClean ? `**${valClean}**` : valClean;

    rows.push(`| ${itemCell} | ${exprCell} | ${valCell} |`);
  }

  return rows.join('\n');
}
