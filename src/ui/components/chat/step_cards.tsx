/** @jsxImportSource @opentui/react */
import { theme } from "../../theme.ts";
import { MarkdownRenderer } from "./markdown_renderer.tsx";

export interface AssistantTextProps {
  text: string;
  streaming?: boolean;
  /** How long the turn took; shown under the final answer. */
  elapsed?: string | undefined;
}

/** Anything the agent says: between tool calls, while streaming, and the answer. */
export function AssistantText({ text, streaming, elapsed }: AssistantTextProps) {
  return (
    <box style={{ flexDirection: "column", paddingLeft: 1, paddingRight: 1, marginTop: 1 }}>
      <box style={{ flexDirection: "row" }}>
        <text style={{ fg: theme.brand, flexShrink: 0 }}>{"● "}</text>
        <box style={{ flexDirection: "column", flexGrow: 1, flexShrink: 1 }}>
          <MarkdownRenderer content={text} {...(streaming ? { streaming } : {})} />
        </box>
      </box>
      {elapsed ? (
        <box style={{ paddingLeft: 2, marginTop: 1 }}>
          <text style={{ fg: theme.textDim }}>{`(${elapsed})`}</text>
        </box>
      ) : null}
    </box>
  );
}

/** One tool call. Current screen only: not saved with the session. */
export function ToolLine({ text }: { text: string }) {
  return (
    <box style={{ paddingLeft: 3, paddingRight: 1 }}>
      <text style={{ fg: theme.textDim }}>{text}</text>
    </box>
  );
}
