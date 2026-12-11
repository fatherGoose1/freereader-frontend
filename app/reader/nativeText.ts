import type { TextBlock } from "./types";
import type { SpokenWord } from "./spokenWord";

export interface NativeTextIndex {
  text: string;
  points: { node: Text; offset: number }[];
}

/** Normalized text with a reverse map, without changing the publisher's DOM. */
export function indexNativeText(root: Node, separateNodes = false): NativeTextIndex {
  const document = root.ownerDocument!;
  const walker = document.createTreeWalker(root, 4 /* SHOW_TEXT */);
  const points: NativeTextIndex["points"] = [];
  let text = "";
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if ((node.parentElement?.closest("script,style,noscript,[hidden],[aria-hidden='true'],[data-freereader-omit]"))) continue;
    const value = node.textContent ?? "";
    if (separateNodes && text && !text.endsWith(" ") && value && !/^\s/.test(value)) {
      text += " ";
      points.push({ node: node as Text, offset: 0 });
    }
    for (let offset = 0; offset < value.length; offset += 1) {
      const character = /\s/.test(value[offset]) ? " " : value[offset];
      if (character === " " && (!text || text.endsWith(" "))) continue;
      text += character;
      points.push({ node: node as Text, offset });
    }
  }
  return { text, points };
}

export function nativeRange(index: NativeTextIndex, start: number, length: number): Range | undefined {
  const first = index.points[start];
  const last = index.points[start + length - 1];
  if (!first || !last) return;
  const range = first.node.ownerDocument.createRange();
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset + 1);
  return range;
}

/** Find the matching word in a publisher's text without modifying its DOM. */
export function nativeWordRange(range: Range, text: string, word: SpokenWord): Range | undefined {
  const root = range.commonAncestorContainer.nodeType === 3
    ? range.commonAncestorContainer.parentNode! : range.commonAncestorContainer;
  const index = indexNativeText(root);
  const near = index.points.findIndex((point) => point.node === range.startContainer && point.offset >= range.startOffset);
  const start = index.text.indexOf(text, Math.max(0, near));
  return start < 0 ? undefined : nativeRange(index, start + word.start, word.length);
}

/** PDF text runs may be split into many spans; use the same normalized map as the passage highlight. */
export function pdfWordRange(index: NativeTextIndex, blocks: TextBlock[], blockIndex: number, word: SpokenWord): Range | undefined {
  let offset = 0;
  for (const block of blocks) {
    const start = index.text.indexOf(block.text, offset);
    if (start < 0) continue;
    if (block.index === blockIndex) return nativeRange(index, start + word.start, word.length);
    offset = start + block.text.length;
  }
}

export function pdfPageForBlock(blocks: TextBlock[], index: number): number {
  if (blocks[index]?.page) return blocks[index].page!;
  // Older PDF imports don't put page numbers on headings.
  return blocks.slice(index + 1).find((block) => block.page)?.page
    ?? [...blocks.slice(0, index)].reverse().find((block) => block.page)?.page ?? 1;
}

/** Explicit PDF item locations survive column reordering and discretionary-hyphen cleanup. */
export function pdfSourceRanges(block: TextBlock, textDivs: HTMLElement[], word?: SpokenWord): Range[] {
  return (block.pdfSourceSpans ?? []).flatMap((span) => {
    const start = Math.max(span.start, word?.start ?? 0);
    const end = Math.min(span.start + span.length, word ? word.start + word.length : block.text.length);
    const div = textDivs[span.item];
    if (end <= start || !div) return [];
    const from = span.offset + start - span.start, to = from + end - start;
    const walker = div.ownerDocument.createTreeWalker(div, 4 /* SHOW_TEXT */);
    const range = div.ownerDocument.createRange();
    let cursor = 0, node: Node | null, started = false;
    while ((node = walker.nextNode())) {
      const length = node.textContent?.length ?? 0;
      if (!started && from < cursor + length) { range.setStart(node, from - cursor); started = true; }
      if (started && to <= cursor + length) { range.setEnd(node, to - cursor); return [range]; }
      cursor += length;
    }
    return [];
  });
}

export function matchNativeBlocks(index: NativeTextIndex, blocks: TextBlock[]): Map<number, Range[]> {
  const ranges = new Map<number, Range[]>();
  let offset = 0;
  for (const block of blocks) {
    const start = index.text.indexOf(block.text, offset);
    if (start < 0) continue;
    // Use text-node fragments rather than a range spanning parent elements.
    // This avoids duplicate parent/child rectangles and excludes skipped notes
    // or page furniture even when their DOM nodes lie between body text runs.
    const fragments: Range[] = [];
    const end = start + block.text.length;
    let cursor = start;
    while (cursor < end) {
      const node = index.points[cursor].node;
      let next = cursor + 1;
      while (next < end && index.points[next].node === node) next += 1;
      const range = nativeRange(index, cursor, next - cursor);
      if (range) fragments.push(range);
      cursor = next;
    }
    if (fragments.length) ranges.set(block.index, fragments);
    offset = start + block.text.length;
  }
  return ranges;
}
