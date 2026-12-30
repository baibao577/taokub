import type {
  CalcValue,
  DocumentEvalResult,
  EvalOptions,
  HighlightSpan,
  LineEvalResult,
  LineNode,
  ResultRole,
} from './types';
import { cleanNumber, formatCopyValue, formatValue } from './formatter';
import { lexExpression, tokensToHighlights } from './lexer';
import { computeAggregation, evaluateTokens } from './parser';
import { parseDocumentTree } from './tree';
import { createUnitContext, type FxOverrideEntry } from './units';

const FX_PARSE_RE = /^(?:1\s+)?([a-zA-Z]{2,5})\s*=\s*([\d,]+(?:\.\d+)?)\s*([a-zA-Z]{2,5})$/;
const TOTAL_LABEL_RE = /\b(?:grand\s+total|total|monthly\s+saving|net\s+saving|net\s+total|net\s+profit)\b/i;

function computeFoldEndLines(nodes: LineNode[]): Map<number, number> {
  const foldEnd = new Map<number, number>();
  // Process in reverse so children's foldEndLines are already computed
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    if (node.childIndices.length === 0) continue;
    let maxEnd = node.lineIndex;
    for (const childIdx of node.childIndices) {
      const childEnd = foldEnd.get(childIdx) ?? childIdx;
      if (childEnd > maxEnd) maxEnd = childEnd;
    }
    foldEnd.set(node.lineIndex, maxEnd);
  }
  return foldEnd;
}

function buildBaseHighlights(node: LineNode): HighlightSpan[] {
  const spans: HighlightSpan[] = [];

  if (node.kind === 'heading') {
    const start = node.raw.indexOf('#');
    if (start !== -1) {
      spans.push({ from: start, to: node.raw.length, kind: 'heading' });
    }
    return spans;
  }

  if (node.kind === 'comment') {
    if (node.commentStartCol !== undefined) {
      spans.push({ from: node.commentStartCol, to: node.raw.length, kind: 'comment' });
    }
    return spans;
  }

  if (node.checkboxCol !== undefined) {
    spans.push({
      from: node.checkboxCol,
      to: node.checkboxCol + 3,
      kind: 'checkbox',
    });
  }

  // Label highlight (between checkbox/indent and ':' or '=')
  if (node.label !== null && node.kind !== 'fx_override') {
    const searchFrom = node.checkboxCol !== undefined ? node.checkboxCol + 3 : 0;
    const labelStart = node.raw.indexOf(node.label, searchFrom);
    if (labelStart !== -1) {
      spans.push({
        from: labelStart,
        to: labelStart + node.label.length,
        kind: 'label',
      });
    }
  }

  if (node.commentStartCol !== undefined) {
    spans.push({
      from: node.commentStartCol,
      to: node.raw.length,
      kind: 'comment',
    });
  }

  return spans;
}

function sortHighlights(spans: HighlightSpan[]): HighlightSpan[] {
  return spans.sort((a, b) => a.from - b.from || a.to - b.to);
}

function hasUncheckedAncestor(node: LineNode, nodes: LineNode[]): boolean {
  let parentIdx = node.parentIndex;
  while (parentIdx !== null) {
    const parent = nodes[parentIdx];
    if (parent.checkbox === 'unchecked') return true;
    parentIdx = parent.parentIndex;
  }
  return false;
}

function isEqualsAssignment(node: LineNode): boolean {
  if (node.label === null) return false;
  const searchFrom = node.checkboxCol !== undefined ? node.checkboxCol + 3 : 0;
  const labelIdx = node.raw.indexOf(node.label, searchFrom);
  if (labelIdx === -1) return false;
  const afterLabel = node.raw.slice(labelIdx + node.label.length).trimStart();
  return afterLabel.startsWith('=');
}

function determineRole(
  node: LineNode,
  isBlockAgg: boolean,
  blockAggName: string | undefined,
): ResultRole {
  if (node.depth > 0) return 'child';
  if (isEqualsAssignment(node)) return 'meta';
  if (isBlockAgg && blockAggName === 'sum') return 'total';
  if (node.label && TOTAL_LABEL_RE.test(node.label)) {
    // Distinguish Subtotal from Grand Total if labeled exactly "subtotal"
    if (/^subtotal$/i.test(node.label.trim())) {
      return 'secondary';
    }
    return 'total';
  }
  return 'secondary';
}

export function evaluateDocument(
  text: string,
  options?: EvalOptions,
): DocumentEvalResult {
  const nodes = parseDocumentTree(text);
  const foldEndMap = computeFoldEndLines(nodes);

  const fxOverridesList: FxOverrideEntry[] = [];
  const fxOverridesMap: DocumentEvalResult['fxOverrides'] = {};
  const unitCtx = createUnitContext(options, fxOverridesList);

  const variables = new Map<string, CalcValue>();
  const emptyGroups = new Set<string>();
  const results: LineEvalResult[] = new Array(nodes.length);
  const isBlockAggLine = new Set<number>();

  let prevValue: CalcValue | null = null;
  let evaluatedCount = 0;
  let checkedCount = 0;
  let skippedCount = 0;

  // Map from foldEndLine -> list of parent_group lineIndices (innermost first)
  const parentsEndingAt = new Map<number, number[]>();
  for (const node of nodes) {
    if (node.kind === 'parent_group' && node.childIndices.length > 0) {
      const endLine = foldEndMap.get(node.lineIndex)!;
      const list = parentsEndingAt.get(endLine) ?? [];
      list.push(node.lineIndex);
      parentsEndingAt.set(endLine, list);
    }
  }
  // Sort each ending list descending by lineIndex so inner parents finalize before outer parents
  for (const list of parentsEndingAt.values()) {
    list.sort((a, b) => b - a);
  }

  const finalizeParentGroup = (parentIdx: number) => {
    const parent = nodes[parentIdx];
    const baseHighlights = buildBaseHighlights(parent);
    const foldEndLine = foldEndMap.get(parentIdx);

    if (parent.checkbox === 'unchecked' || hasUncheckedAncestor(parent, nodes)) {
      results[parentIdx] = {
        lineIndex: parent.lineIndex,
        raw: parent.raw,
        depth: parent.depth,
        kind: parent.kind,
        checkbox: parent.checkbox,
        hasChildren: parent.childIndices.length > 0,
        label: parent.label,
        varName: parent.varName,
        value: null,
        formatted: '',
        copyValue: '',
        role: 'skipped',
        highlights: sortHighlights(baseHighlights),
        foldEndLine,
      };
      return;
    }

    const activeChildren: Array<{ label: string | null; value: CalcValue }> = [];
    for (const childIdx of parent.childIndices) {
      const childRes = results[childIdx];
      if (!childRes || childRes.role === 'skipped' || childRes.value === null) {
        continue;
      }
      activeChildren.push({ label: childRes.label, value: childRes.value });
    }

    if (activeChildren.length === 0) {
      if (parent.varName) emptyGroups.add(parent.varName);
      results[parentIdx] = {
        lineIndex: parent.lineIndex,
        raw: parent.raw,
        depth: parent.depth,
        kind: parent.kind,
        checkbox: parent.checkbox,
        hasChildren: parent.childIndices.length > 0,
        label: parent.label,
        varName: parent.varName,
        value: null,
        formatted: '',
        copyValue: '',
        role: 'parent',
        highlights: sortHighlights(baseHighlights),
        foldEndLine,
      };
      return;
    }

    try {
      let finalValue: CalcValue;
      let traceTitle = 'Sub-total';
      let traceFormula = `${activeChildren.length} item${activeChildren.length === 1 ? '' : 's'} summed`;

      const mod = parent.parentModifier?.trim() ?? null;
      if (mod && /^(?:sum|avg|average|min|max|median|count)$/i.test(mod)) {
        finalValue = computeAggregation(
          mod,
          activeChildren.map((c) => c.value),
          unitCtx,
        );
        traceTitle = 'Group Aggregation';
        traceFormula = `${mod.toLowerCase()}(${activeChildren.map((c, i) => c.label ?? `#${i + 1}`).join(', ')})`;
      } else {
        const sumVal = computeAggregation(
          'sum',
          activeChildren.map((c) => c.value),
          unitCtx,
        );
        if (mod) {
          // Apply arithmetic/percentage modifier like `+ 10%` or `/ 4`
          const tempVars = new Map(variables);
          tempVars.set('__group_sum__', sumVal);
          const modTokens = lexExpression(`__group_sum__ ${mod}`, ['__group_sum__'], unitCtx);
          const modOut = evaluateTokens(modTokens, {
            variables: tempVars,
            prevValue: sumVal,
            unitCtx,
            getSiblingValues: () => activeChildren,
          });
          finalValue = modOut.value;
          traceTitle = 'Sub-total with Modifier';
          traceFormula = `sum(${activeChildren.length} items) ${mod}`;
        } else {
          finalValue = sumVal;
        }
      }

      finalValue = {
        ...finalValue,
        amount: cleanNumber(finalValue.amount),
      };

      if (parent.varName) {
        variables.set(parent.varName, finalValue);
      }
      prevValue = finalValue;
      evaluatedCount++;

      const metaParts: string[] = [];
      if (parent.label) metaParts.push(`Variable: ${parent.label}`);
      metaParts.push(`${activeChildren.length} active item${activeChildren.length === 1 ? '' : 's'}`);

      results[parentIdx] = {
        lineIndex: parent.lineIndex,
        raw: parent.raw,
        depth: parent.depth,
        kind: parent.kind,
        checkbox: parent.checkbox,
        hasChildren: parent.childIndices.length > 0,
        label: parent.label,
        varName: parent.varName,
        value: finalValue,
        formatted: formatValue(finalValue),
        copyValue: formatCopyValue(finalValue),
        role: 'parent',
        trace: {
          title: traceTitle,
          formula: traceFormula,
          meta: metaParts.join(' · '),
        },
        highlights: sortHighlights(baseHighlights),
        foldEndLine,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results[parentIdx] = {
        lineIndex: parent.lineIndex,
        raw: parent.raw,
        depth: parent.depth,
        kind: parent.kind,
        checkbox: parent.checkbox,
        hasChildren: parent.childIndices.length > 0,
        label: parent.label,
        varName: parent.varName,
        value: null,
        formatted: '',
        copyValue: '',
        role: 'error',
        error: message,
        highlights: sortHighlights(baseHighlights),
        foldEndLine,
      };
    }
  };

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const baseHighlights = buildBaseHighlights(node);
    const hasChildren = node.childIndices.length > 0;
    const foldEndLine = foldEndMap.get(node.lineIndex);

    // Track checkbox counts
    if (node.checkbox === 'checked') {
      checkedCount++;
    } else if (node.checkbox === 'unchecked') {
      skippedCount++;
    }

    const finalizeEndingHere = () => {
      const ending = parentsEndingAt.get(i);
      if (ending) {
        for (const pIdx of ending) finalizeParentGroup(pIdx);
      }
    };

    // Non-evaluated structural lines
    if (node.kind === 'blank' || node.kind === 'heading' || node.kind === 'comment') {
      results[i] = {
        lineIndex: node.lineIndex,
        raw: node.raw,
        depth: node.depth,
        kind: node.kind,
        checkbox: node.checkbox,
        hasChildren,
        label: node.label,
        varName: node.varName,
        value: null,
        formatted: '',
        copyValue: '',
        role: 'none',
        highlights: sortHighlights(baseHighlights),
        foldEndLine,
      };
      finalizeEndingHere();
      continue;
    }

    // Unchecked line (or descendant of unchecked parent) -> skipped
    if (node.checkbox === 'unchecked' || hasUncheckedAncestor(node, nodes)) {
      const exprTokens = node.exprRaw
        ? lexExpression(node.exprRaw, Array.from(variables.keys()), unitCtx)
        : [];
      const allHighlights = sortHighlights([
        ...baseHighlights,
        ...tokensToHighlights(exprTokens, node.exprStartCol),
      ]);
      results[i] = {
        lineIndex: node.lineIndex,
        raw: node.raw,
        depth: node.depth,
        kind: node.kind,
        checkbox: node.checkbox,
        hasChildren,
        label: node.label,
        varName: node.varName,
        value: null,
        formatted: '',
        copyValue: '',
        role: 'skipped',
        highlights: allHighlights,
        foldEndLine,
      };
      // Still finalize any parent groups ending on this line
      const ending = parentsEndingAt.get(i);
      if (ending) {
        for (const pIdx of ending) finalizeParentGroup(pIdx);
      }
      continue;
    }

    // FX override line: `jpy = 0.23 thb`
    if (node.kind === 'fx_override') {
      const m = node.exprRaw.match(FX_PARSE_RE);
      if (m) {
        const from = m[1].toUpperCase();
        const rate = Number(m[2].replace(/,/g, ''));
        const to = m[3].toUpperCase();
        fxOverridesList.push({ from, to, rate });
        fxOverridesMap[from] = { target: to, rate, lineIndex: node.lineIndex };

        const exprTokens = lexExpression(node.exprRaw, [], unitCtx);
        const allHighlights = sortHighlights([
          ...baseHighlights,
          ...tokensToHighlights(exprTokens, node.exprStartCol),
        ]);
        results[i] = {
          lineIndex: node.lineIndex,
          raw: node.raw,
          depth: node.depth,
          kind: node.kind,
          checkbox: node.checkbox,
          hasChildren,
          label: node.label,
          varName: node.varName,
          value: null,
          formatted: `1 ${from} = ${rate} ${to}`,
          copyValue: String(rate),
          role: 'meta',
          trace: {
            title: 'FX Override',
            formula: `1 ${from} = ${rate} ${to}`,
            meta: 'Applies to subsequent conversions',
          },
          highlights: allHighlights,
          foldEndLine,
        };
      } else {
        results[i] = {
          lineIndex: node.lineIndex,
          raw: node.raw,
          depth: node.depth,
          kind: node.kind,
          checkbox: node.checkbox,
          hasChildren,
          label: node.label,
          varName: node.varName,
          value: null,
          formatted: '',
          copyValue: '',
          role: 'none',
          highlights: sortHighlights(baseHighlights),
          foldEndLine,
        };
      }
      finalizeEndingHere();
      continue;
    }

    // Parent group: defer finalization until its last descendant is evaluated
    if (node.kind === 'parent_group') {
      if (!hasChildren) {
        if (node.varName) emptyGroups.add(node.varName);
        results[i] = {
          lineIndex: node.lineIndex,
          raw: node.raw,
          depth: node.depth,
          kind: node.kind,
          checkbox: node.checkbox,
          hasChildren: false,
          label: node.label,
          varName: node.varName,
          value: null,
          formatted: '',
          copyValue: '',
          role: 'none',
          highlights: sortHighlights(baseHighlights),
        };
        finalizeEndingHere();
      }
      continue;
    }

    // Expression line
    const knownVars = Array.from(variables.keys());
    const tokens = lexExpression(node.exprRaw, knownVars, unitCtx);
    const exprHighlights = tokensToHighlights(tokens, node.exprStartCol);
    const allHighlights = sortHighlights([...baseHighlights, ...exprHighlights]);

    // Detect plain prose text (no label separator and every token is 'unknown')
    if (
      node.label === null &&
      tokens.length > 0 &&
      tokens.every((t) => t.type === 'unknown')
    ) {
      results[i] = {
        lineIndex: node.lineIndex,
        raw: node.raw,
        depth: node.depth,
        kind: 'text',
        checkbox: node.checkbox,
        hasChildren,
        label: null,
        varName: null,
        value: null,
        formatted: '',
        copyValue: '',
        role: 'none',
        highlights: allHighlights,
        foldEndLine,
      };
      const ending = parentsEndingAt.get(i);
      if (ending) {
        for (const pIdx of ending) finalizeParentGroup(pIdx);
      }
      continue;
    }

    // Helper to gather contiguous enabled sibling values at the same depth above line `i`
    const getSiblingValues = (): Array<{ label: string | null; value: CalcValue }> => {
      const collected: Array<{ label: string | null; value: CalcValue; kind: LineNode['kind'] }> = [];
      let crossedBlank = false;
      for (let j = i - 1; j >= 0; j--) {
        const cand = nodes[j];
        if (cand.kind === 'heading') break;
        if (cand.kind === 'blank') {
          if (collected.length > 0) {
            // Stop at blank line for flat expression lists;
            // allow crossing blank lines ONLY between parent_group sections (e.g. Flights / Hotels / Food).
            if (!collected.every((c) => c.kind === 'parent_group')) {
              break;
            }
            crossedBlank = true;
          }
          continue;
        }
        if (cand.kind === 'comment') continue;
        // Stop if we climb above our own depth (left our parent scope)
        if (cand.depth < node.depth) break;
        // Skip nested children (never double-count!)
        if (cand.depth > node.depth) continue;
        // Same depth sibling: skip other block aggregation summary lines (so `avg` below `sum` sees the same block)
        if (isBlockAggLine.has(j)) continue;
        const candRes = results[j];
        if (!candRes || candRes.role === 'skipped' || candRes.role === 'meta' || candRes.value === null) {
          continue;
        }
        // Across a blank line, do not pull a separate flat line (like `Income:`) into a parent_group sum
        if (crossedBlank && cand.kind !== 'parent_group') {
          break;
        }
        collected.push({ label: candRes.label, value: candRes.value, kind: cand.kind });
      }
      return collected.reverse().map(({ label, value }) => ({ label, value }));
    };

    try {
      const evalOut = evaluateTokens(tokens, {
        variables,
        emptyGroups,
        prevValue,
        unitCtx,
        getSiblingValues,
      });

      const finalVal: CalcValue = {
        ...evalOut.value,
        amount: cleanNumber(evalOut.value.amount),
      };

      if (evalOut.isBlockAgg) {
        isBlockAggLine.add(i);
      }

      if (node.varName) {
        variables.set(node.varName, finalVal);
      }
      prevValue = finalVal;
      evaluatedCount++;

      const role = determineRole(node, Boolean(evalOut.isBlockAgg), evalOut.blockAggName);
      const formatted = formatValue(finalVal);
      const copyValue = formatCopyValue(finalVal);

      const metaParts: string[] = [];
      if (node.label) metaParts.push(`Variable: ${node.label}`);
      if (node.parentIndex !== null && nodes[node.parentIndex].label) {
        metaParts.push(`Parent: ${nodes[node.parentIndex].label}`);
      }

      results[i] = {
        lineIndex: node.lineIndex,
        raw: node.raw,
        depth: node.depth,
        kind: node.kind,
        checkbox: node.checkbox,
        hasChildren,
        label: node.label,
        varName: node.varName,
        value: finalVal,
        formatted,
        copyValue,
        role,
        trace: {
          title: evalOut.traceTitle ?? 'Expression',
          formula: evalOut.traceFormula ?? `${node.exprRaw} → ${formatted}`,
          meta: metaParts.join(' · '),
        },
        highlights: allHighlights,
        foldEndLine,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results[i] = {
        lineIndex: node.lineIndex,
        raw: node.raw,
        depth: node.depth,
        kind: node.kind,
        checkbox: node.checkbox,
        hasChildren,
        label: node.label,
        varName: node.varName,
        value: null,
        formatted: '',
        copyValue: '',
        role: 'error',
        error: message,
        highlights: allHighlights,
        foldEndLine,
      };
    }

    // Finalize any parent groups whose last descendant is line `i`
    finalizeEndingHere();
  }

  // Safety sweep: ensure no parent_group or slot in `results` is ever undefined
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (!results[i]) {
      const node = nodes[i];
      if (node.kind === 'parent_group' && node.childIndices.length > 0) {
        finalizeParentGroup(i);
      }
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    if (!results[i]) {
      const node = nodes[i];
      results[i] = {
        lineIndex: node.lineIndex,
        raw: node.raw,
        depth: node.depth,
        kind: node.kind,
        checkbox: node.checkbox,
        hasChildren: node.childIndices.length > 0,
        label: node.label,
        varName: node.varName,
        value: null,
        formatted: '',
        copyValue: '',
        role: 'none',
        highlights: sortHighlights(buildBaseHighlights(node)),
        foldEndLine: foldEndMap.get(node.lineIndex),
      };
    }
  }

  // Compute headline & topLevelValues
  const topLevelValues: CalcValue[] = [];
  let lastTotalFormatted: string | null = null;
  let lastTopFormatted: string | null = null;

  for (const res of results) {
    if (!res) continue;
    if (res.depth === 0 && res.value !== null && res.role !== 'meta') {
      topLevelValues.push(res.value);
      lastTopFormatted = res.formatted;
      if (res.role === 'total') {
        lastTotalFormatted = res.formatted;
      }
    }
  }

  return {
    lines: results,
    headline: lastTotalFormatted ?? lastTopFormatted,
    fxOverrides: fxOverridesMap,
    stats: {
      evaluatedCount,
      checkedCount,
      skippedCount,
      topLevelValues,
    },
  };
}
