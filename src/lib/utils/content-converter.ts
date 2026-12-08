// src/lib/utils/content-converter.ts
export interface TipTapNode {
  type?: string;
  text?: string;
  content?: TipTapNode[];
  [key: string]: unknown;
}

export function convertTipTapToPlainText(content: TipTapNode): string {
  let plainText = '';

  // Process nodes recursively. List items are written as Markdown ("- item" /
  // "1. item") so the AI endpoints see the structure and keep it.
  const processNode = (node: TipTapNode, listDepth = 0) => {
    if (node.text) {
      plainText += node.text;
      return;
    }
    if (node.type === 'hardBreak') {
      plainText += '\n';
      return;
    }
    if (!node.content) return;

    if (node.type === 'bulletList' || node.type === 'orderedList') {
      if (plainText && !plainText.endsWith('\n')) plainText += '\n';
      node.content.forEach((item, i) => {
        plainText += '  '.repeat(listDepth) + (node.type === 'orderedList' ? `${i + 1}. ` : '- ');
        processNode(item, listDepth + 1);
      });
      if (listDepth === 0) plainText += '\n';
      return;
    }

    if (node.type === 'listItem') {
      node.content.forEach((child, i) => {
        if (i > 0 && child.type === 'paragraph') plainText += '  '.repeat(listDepth);
        processNode(child, listDepth);
      });
      return;
    }

    node.content.forEach((child) => processNode(child, listDepth));

    if (node.type === 'paragraph') {
      plainText += listDepth > 0 ? '\n' : '\n\n';
    } else if (node.type === 'heading') {
      plainText += '\n\n';
    }
  };

  processNode(content);
  return plainText.trim();
}
