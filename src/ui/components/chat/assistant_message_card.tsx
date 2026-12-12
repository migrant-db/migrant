/** @jsxImportSource @opentui/react */
import { theme } from "../../theme.ts";
import { MarkdownRenderer } from "./markdown_renderer.tsx";

export interface AssistantMessageCardProps {
  response: string;
  thoughtTime?: string;
}

export function AssistantMessageCard({ response, thoughtTime }: AssistantMessageCardProps) {
  const accentColor = theme.thinkingAccents[0] ?? theme.accent;

  return (
    <box style={{ flexDirection: "column", paddingLeft: 1, paddingRight: 1, marginBottom: 1 }}>
      <box style={{ justifyContent: "space-between" }}>
        <text style={{ fg: theme.brandLight }}>
          <strong>◆ Migrant Intelligence</strong>
        </text>
        {thoughtTime ? (
          <text style={{ fg: accentColor }}>
            <strong>+ Thought: {thoughtTime}</strong>
          </text>
        ) : null}
      </box>

      <MarkdownRenderer content={response} />
    </box>
  );
}
