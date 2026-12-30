import { readFileSync } from 'node:fs';
import { evaluateDocument } from './evaluator';

function readInput(): string {
  const fileArg = process.argv[2];
  if (fileArg && fileArg !== '-') {
    return readFileSync(fileArg, 'utf8');
  }
  return readFileSync(0, 'utf8');
}

function main() {
  const text = readInput();
  const result = evaluateDocument(text);

  const leftWidth = Math.min(
    64,
    Math.max(24, ...result.lines.map((l) => l.raw.length)),
  );
  const rightWidth = Math.max(
    12,
    ...result.lines.map((l) => (l.error ? `ERR: ${l.error}` : l.formatted).length),
  );

  const sep = `${'-'.repeat(leftWidth)} | ${'-'.repeat(rightWidth)}`;
  console.log(`${'Expression'.padEnd(leftWidth)} | ${'Result'.padStart(rightWidth)}`);
  console.log(sep);

  for (const line of result.lines) {
    const left =
      line.raw.length > leftWidth
        ? `${line.raw.slice(0, leftWidth - 1)}…`
        : line.raw.padEnd(leftWidth);
    const rightText = line.error
      ? `ERR: ${line.error}`
      : line.role === 'skipped'
        ? '(skipped)'
        : line.formatted;
    console.log(`${left} | ${rightText.padStart(rightWidth)}`);
  }

  if (result.headline) {
    console.log(sep);
    console.log(`${'Headline'.padEnd(leftWidth)} | ${result.headline.padStart(rightWidth)}`);
  }
}

main();
