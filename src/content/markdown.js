// markdown.js - Format annotations as structured markdown for AI coding agents
// Handles v0.2 annotation shape: elements[] + optional textSelection + optional screenshot

export function formatAnnotationsAsMarkdown(annotations, pageUrl) {
  if (!annotations.length) return '';

  const header = `# UI Feedback\n\n**Page:** ${pageUrl}\n**Annotations:** ${annotations.length}\n\n---\n\n`;
  const body = annotations
    .map((a, i) => formatSingleAnnotation(a, i + 1))
    .join('\n\n---\n\n');

  return header + body;
}

function formatSingleAnnotation(a, index) {
  const { elements, note, intent, textSelection, screenshot, viewport } = a;

  let out = `## Annotation ${index}`;
  if (intent) out += ` [${intent.toUpperCase()}]`;
  if (elements.length > 1) out += ` (${elements.length} elements)`;
  out += '\n\n';

  out += `**Feedback:** ${note}\n\n`;

  // Text selection block (if user annotated a specific text range)
  if (textSelection) {
    out += `**Text Range Selected:**\n> "${textSelection.text}"\n\n`;
    out += `_Selected characters ${textSelection.startOffset}-${textSelection.endOffset} within the target element._\n\n`;
  }

  // Elements — one block per element in multi-select
  if (elements.length === 1) {
    out += formatElement(elements[0], null);
  } else {
    elements.forEach((el, i) => {
      out += formatElement(el, i + 1);
      if (i < elements.length - 1) out += '\n';
    });
  }

  // Viewport info (useful for responsive bug context)
  if (viewport) {
    out += `\n**Captured at viewport:** ${viewport.width}×${viewport.height}px\n`;
  }

  // Screenshot (embedded as data URL — renders in GitHub issues, VS Code preview, etc.)
  if (screenshot) {
    out += `\n**Screenshot:**\n\n![Annotation ${index} screenshot](${screenshot})\n`;
  }

  return out;
}

function formatElement(meta, elementIndex) {
  let out = elementIndex ? `**Element ${elementIndex}**\n` : `**Target**\n`;
  out += `- Selector: \`${meta.selector}\`\n`;
  out += `- Tag: \`<${meta.tag}>\`\n`;
  out += `- DOM path: \`${meta.domPath}\`\n`;
  if (meta.text) out += `- Text: "${meta.text}"\n`;

  const attrEntries = Object.entries(meta.attributes);
  if (attrEntries.length) {
    out += `\n_Attributes:_\n`;
    attrEntries.forEach(([k, v]) => {
      out += `- \`${k}="${v}"\`\n`;
    });
  }

  out += `\n_Position:_ ${meta.position.width}×${meta.position.height}px at (${meta.position.x}, ${meta.position.y})\n`;

  const styleEntries = Object.entries(meta.computedStyles);
  if (styleEntries.length) {
    out += `\n_Styles:_\n\`\`\`css\n`;
    styleEntries.forEach(([k, v]) => out += `${k}: ${v};\n`);
    out += `\`\`\`\n`;
  }

  return out;
}
