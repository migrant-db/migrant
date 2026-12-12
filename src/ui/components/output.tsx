/** @jsxImportSource @opentui/react */
import { memo } from "react";
import type { IChatMessageModel } from "../../infrastructure/index.ts";
import { theme } from "../theme.ts";
import { QueryResult, type QueryResultProps } from "./chat/query_cards.tsx";
import { AssistantText, ToolLine } from "./chat/step_cards.tsx";
import { UserMessageCard } from "./chat/user_message_card.tsx";

export type OutputItem =
  | { type: "assistant"; text: string; thoughtTime?: string }
  | ({ type: "result" } & QueryResultProps)
  | { type: "step"; text: string }
  | { type: "tool"; text: string }
  | { type: "user"; content: IChatMessageModel }
  | { type: "text"; text: string }
  | { type: "success"; text: string }
  | { type: "error"; text: string }
  | { type: "blank" };

/** Memoized: finished items never change, so streaming does not re-render them. */
export const Output = memo(function Output({ item }: { item: OutputItem }) {
  switch (item.type) {
    case "user":
      return <UserMessageCard prompt={item.content.content} />;

    case "assistant":
      return <AssistantText text={item.text} elapsed={item.thoughtTime} />;

    case "step":
      return <AssistantText text={item.text} />;

    case "tool":
      return <ToolLine text={item.text} />;

    case "result":
      return <QueryResult {...item} />;

    case "text":
      return (
        <box style={{ paddingLeft: 1, paddingRight: 1 }}>
          <text style={{ fg: theme.textPrimary }}>{item.text}</text>
        </box>
      );

    case "success":
      return (
        <box style={{ paddingLeft: 1, paddingRight: 1 }}>
          <text style={{ fg: theme.textPrimary }}>{"✓ "+item.text}</text>
        </box>
      );

    case "error":
      return (
        <box style={{ paddingLeft: 1, paddingRight: 1 }}>
          <text style={{ fg: theme.textPrimary }}>{"✗ "+item.text}</text>
        </box>
      );

    case "blank":
      return <text> </text>;
  }
});
