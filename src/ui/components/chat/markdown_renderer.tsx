/** @jsxImportSource @opentui/react */
import { RGBA, SyntaxStyle } from "@opentui/core";
import { theme } from "../../theme.ts";

// Weight and brightness only: color is kept for warnings and errors.
let style: SyntaxStyle | null = null;

function markdownStyle(): SyntaxStyle {
  const color = (hex: string) => RGBA.fromHex(hex);
  style ??= SyntaxStyle.fromStyles({
    default: { fg: color(theme.textPrimary) },
    conceal: { fg: color(theme.textDim) },
    "markup.heading": { fg: color(theme.textPrimary), bold: true },
    "markup.strong": { fg: color(theme.textPrimary), bold: true },
    "markup.italic": { fg: color(theme.textPrimary), italic: true },
    "markup.raw": { fg: color(theme.textCode) },
    "markup.list": { fg: color(theme.textSecondary) },
    "markup.quote": { fg: color(theme.textSecondary) },
    "markup.link": { fg: color(theme.textSecondary) },
    "markup.link.label": { fg: color(theme.textPrimary), underline: true },
    "markup.link.url": { fg: color(theme.textSecondary) },
  });
  return style;
}

export interface MarkdownRendererProps {
  content: string;
  /** True while text is still arriving. */
  streaming?: boolean;
}

export function MarkdownRenderer({ content, streaming = false }: MarkdownRendererProps) {
  // Models often leave several blank lines between sections; show one.
  const tidy = content.trim().replace(/\n\s*\n(\s*\n)+/g, "\n\n");

  return (
    <markdown
      content={tidy}
      syntaxStyle={markdownStyle()}
      fg={theme.textPrimary}
      streaming={streaming}
      conceal
      tableOptions={{ style: "grid", widthMode: "content", borderColor: theme.textSubtle, wrapMode: "word", cellPaddingX: 1 }}
    />
  );
}
