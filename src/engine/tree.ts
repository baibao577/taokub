import type { LineKind, LineNode } from './types';
import { isCurrencyCode } from './units';

const PARENT_MODIFIER_RE = /^(.*?)\s*\(([^()]+)\)\s*$/;
const VALID_PARENT_MODIFIER_RE =
  /^(?:[+\-*/]\s*-?[\d,.]+%?|sum|avg|average|min|max|median|count)$/i;

const FX_OVERRIDE_RE = /^(?:1\s+)?([a-zA-Z]{2,5})\s*=\s*([\d,]+(?:\.\d+)?)\s*([a-zA-Z]{2,5})$/;

function computeIndent(raw: string): { indent: number; firstNonSpace: number } {
  let indent = 0;
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === ' ') {
      indent += 1;
      i += 1;
    } else if (ch === '\t') {
      indent += 2;
      i += 1;
    } else {
      break;
    }
  }
  return { indent, firstNonSpace: i };
}

function findInlineComment(raw: string, startIndex: number): number {
  for (let i = startIndex; i < raw.length - 1; i++) {
    if (raw[i] === '/' && raw[i + 1] === '/') {
      // Avoid splitting URLs like http:// or https://
      if (i > 0 && raw[i - 1] === ':') continue;
      return i;
    }
  }
  return -1;
}

/**
 * Find the label separator (':' or '=') in `content`.
 * Returns { sepIndex, sepChar } or null if no label assignment is present.
 */
function findAssignmentSeparator(content: string): { sepIndex: number; sepChar: ':' | '=' } | null {
  let parenDepth = 0;
  let colonIdx = -1;
  let equalsIdx = -1;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '(') {
      parenDepth++;
    } else if (ch === ')') {
      if (parenDepth > 0) parenDepth--;
    } else if (parenDepth === 0) {
      if (ch === ':' && colonIdx === -1) {
        colonIdx = i;
        break; // ':' takes precedence when it appears before '='
      }
      if (ch === '=' && equalsIdx === -1) {
        const prev = i > 0 ? content[i - 1] : '';
        const next = i + 1 < content.length ? content[i + 1] : '';
        if (prev !== '!' && prev !== '<' && prev !== '>' && prev !== '=' && next !== '=') {
          equalsIdx = i;
        }
      }
    }
  }

  if (colonIdx > 0) {
    return { sepIndex: colonIdx, sepChar: ':' };
  }
  if (equalsIdx > 0) {
    return { sepIndex: equalsIdx, sepChar: '=' };
  }
  return null;
}

export function parseDocumentTree(text: string): LineNode[] {
  const rawLines = text.split(/\r?\n/);
  const nodes: LineNode[] = [];

  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex++) {
    const raw = rawLines[lineIndex];
    const { indent, firstNonSpace } = computeIndent(raw);
    const trimmed = raw.slice(firstNonSpace).trim();

    if (trimmed.length === 0) {
      nodes.push({
        lineIndex,
        raw,
        indent,
        depth: 0,
        kind: 'blank',
        checkbox: null,
        label: null,
        varName: null,
        exprRaw: '',
        exprStartCol: firstNonSpace,
        commentRaw: null,
        parentIndex: null,
        childIndices: [],
        parentModifier: null,
      });
      continue;
    }

    // Full-line comment
    if (trimmed.startsWith('//')) {
      nodes.push({
        lineIndex,
        raw,
        indent,
        depth: 0,
        kind: 'comment',
        checkbox: null,
        label: null,
        varName: null,
        exprRaw: '',
        exprStartCol: firstNonSpace,
        commentRaw: raw.slice(firstNonSpace),
        commentStartCol: firstNonSpace,
        parentIndex: null,
        childIndices: [],
        parentModifier: null,
      });
      continue;
    }

    // Heading
    if (trimmed.startsWith('#')) {
      nodes.push({
        lineIndex,
        raw,
        indent,
        depth: 0,
        kind: 'heading',
        checkbox: null,
        label: trimmed.replace(/^#+\s*/, ''),
        varName: null,
        exprRaw: '',
        exprStartCol: firstNonSpace,
        commentRaw: null,
        parentIndex: null,
        childIndices: [],
        parentModifier: null,
      });
      continue;
    }

    // Strip inline comment
    const commentStartCol = findInlineComment(raw, firstNonSpace);
    const commentRaw = commentStartCol !== -1 ? raw.slice(commentStartCol) : null;
    const codeEndCol = commentStartCol !== -1 ? commentStartCol : raw.length;

    let cursor = firstNonSpace;

    // Detect checkbox [x], [X], or [ ]
    let checkbox: 'checked' | 'unchecked' | null = null;
    let checkboxCol: number | undefined;
    if (cursor + 3 <= codeEndCol) {
      const maybeBox = raw.slice(cursor, cursor + 3);
      if (maybeBox === '[x]' || maybeBox === '[X]' || maybeBox === '[ ]') {
        const afterBox = cursor + 3 < codeEndCol ? raw[cursor + 3] : ' ';
        if (afterBox === ' ' || afterBox === '\t' || cursor + 3 === codeEndCol) {
          checkbox = maybeBox === '[ ]' ? 'unchecked' : 'checked';
          checkboxCol = cursor;
          cursor += 3;
          while (cursor < codeEndCol && (raw[cursor] === ' ' || raw[cursor] === '\t')) {
            cursor++;
          }
        }
      }
    }

    const contentRaw = raw.slice(cursor, codeEndCol);
    const contentTrimmed = contentRaw.trimEnd();
    const contentStartCol = cursor;

    // Check for FX override (e.g. `jpy = 0.23 thb` or `1 jpy = 0.23 thb`)
    const fxMatch = contentTrimmed.match(FX_OVERRIDE_RE);
    if (fxMatch && isCurrencyCode(fxMatch[1]) && isCurrencyCode(fxMatch[3])) {
      nodes.push({
        lineIndex,
        raw,
        indent,
        depth: 0,
        kind: 'fx_override',
        checkbox,
        checkboxCol,
        label: fxMatch[1].toUpperCase(),
        varName: null,
        exprRaw: contentTrimmed,
        exprStartCol: contentStartCol,
        commentRaw,
        commentStartCol: commentStartCol !== -1 ? commentStartCol : undefined,
        parentIndex: null,
        childIndices: [],
        parentModifier: null,
      });
      continue;
    }

    // Check for `Label: expr` or `var = expr`
    const sep = findAssignmentSeparator(contentTrimmed);
    let label: string | null = null;
    let varName: string | null = null;
    let exprRaw = contentTrimmed;
    let exprStartCol = contentStartCol;
    let parentModifier: string | null = null;
    let kind: LineKind = 'expression';

    if (sep) {
      const leftRaw = contentTrimmed.slice(0, sep.sepIndex).trim();
      const rightStartOffset = sep.sepIndex + 1;
      let rightCursor = rightStartOffset;
      while (
        rightCursor < contentTrimmed.length &&
        (contentTrimmed[rightCursor] === ' ' || contentTrimmed[rightCursor] === '\t')
      ) {
        rightCursor++;
      }
      const rightRaw = contentTrimmed.slice(rightCursor).trimEnd();

      label = leftRaw;
      varName = leftRaw.toLowerCase();
      exprRaw = rightRaw;
      exprStartCol = contentStartCol + rightCursor;

      // Check if this is a parent_group header (`Label:` or `Label (+ 10%):` with empty expr)
      if (sep.sepChar === ':' && rightRaw.length === 0) {
        kind = 'parent_group';
        const modMatch = leftRaw.match(PARENT_MODIFIER_RE);
        if (modMatch && VALID_PARENT_MODIFIER_RE.test(modMatch[2].trim())) {
          label = modMatch[1].trim();
          varName = label.toLowerCase();
          parentModifier = modMatch[2].trim();
        }
      }
    }

    nodes.push({
      lineIndex,
      raw,
      indent,
      depth: 0,
      kind,
      checkbox,
      checkboxCol,
      label,
      varName,
      exprRaw,
      exprStartCol,
      commentRaw,
      commentStartCol: commentStartCol !== -1 ? commentStartCol : undefined,
      parentIndex: null,
      childIndices: [],
      parentModifier,
    });
  }

  // Build parentIndex, childIndices, and normalized depth via indentation stack
  const stack: Array<{ lineIndex: number; indent: number; depth: number }> = [];

  for (const node of nodes) {
    if (node.kind === 'blank' || node.kind === 'comment') {
      continue;
    }
    if (node.kind === 'heading') {
      stack.length = 0;
      node.depth = 0;
      node.parentIndex = null;
      continue;
    }

    while (stack.length > 0 && stack[stack.length - 1].indent >= node.indent) {
      stack.pop();
    }

    if (stack.length > 0) {
      const parent = stack[stack.length - 1];
      node.parentIndex = parent.lineIndex;
      node.depth = parent.depth + 1;
      nodes[parent.lineIndex].childIndices.push(node.lineIndex);
    } else {
      node.parentIndex = null;
      node.depth = 0;
    }

    stack.push({ lineIndex: node.lineIndex, indent: node.indent, depth: node.depth });
  }

  return nodes;
}
