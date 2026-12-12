/** @jsxImportSource @opentui/react */
import { theme } from "../../theme.ts";

export interface UserMessageCardProps {
  prompt: string;
}

export function UserMessageCard({ prompt }: UserMessageCardProps) {
  return (
    <box style={{ flexDirection: "row", paddingLeft: 1, paddingRight: 1, marginTop: 1 }}>
      <text style={{ fg: theme.brand, flexShrink: 0 }}>{"❯ "}</text>
      <box style={{ flexGrow: 1, flexShrink: 1 }}>
        <text style={{ fg: theme.textPrimary }}>
          <strong>{prompt}</strong>
        </text>
      </box>
    </box>
  );
}
