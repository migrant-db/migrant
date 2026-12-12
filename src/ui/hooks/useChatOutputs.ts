import { useEffect, useState } from "react";
import { appContext } from "../../domain/index.ts";
import type { IChatSessionsModel } from "../../infrastructure/index.ts";
import { emitEvent } from "../../utils/emitter.ts";
import type { OutputItem } from "../components/output.tsx";

export interface UseChatOutputsReturn {
  /** Finished items. Append only. */
  outputs: OutputItem[];
  /** The answer being streamed right now. */
  live: string | null;
  status: string | null;
  appendOutput: (item: OutputItem) => void;
  setLive: (text: string | null) => void;
  setStatus: (status: string | null) => void;
  clearOutputs: () => void;
  loadSessionMessages: (sessionId: string) => Promise<number>;
}

export function useChatOutputs(onSessionMessagesLoaded?: (count: number) => void): UseChatOutputsReturn {
  const [outputs, setOutputs] = useState<OutputItem[]>([]);
  const [live, setLive] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const appendOutput = (item: OutputItem) => {
    setOutputs((prev) => [...prev, item]);
  };

  const clearOutputs = () => {
    setOutputs([]);
    setLive(null);
    setStatus(null);
  };

  const loadSessionMessages = async (sessionId: string): Promise<number> => {
    const messages = await appContext.services.chatSessionService.getSessionMessages(sessionId);
    const mappedOutputs: OutputItem[] = messages.map((msg) => {
      if (msg.role === "user") {
        return { type: "user", content: msg };
      }
      return {
        type: "assistant",
        text: msg.content,
        ...(msg.thought_time ? { thoughtTime: msg.thought_time } : {}),
      };
    });
    // The blank keeps a following "Switched to session" line off the history.
    setOutputs([...mappedOutputs, { type: "blank" }]);
    onSessionMessagesLoaded?.(mappedOutputs.length);
    return mappedOutputs.length;
  };

  useEffect(() => {
    const handleUpdateSession = async (data?: { updatedSession?: IChatSessionsModel; isSwitch?: boolean }) => {
      if (data?.isSwitch && data.updatedSession) {
        await loadSessionMessages(data.updatedSession.id);
      }
    };

    emitEvent.on("update-session", handleUpdateSession);
    return () => {
      emitEvent.off("update-session", handleUpdateSession);
    };
  }, []);

  return {
    outputs,
    live,
    status,
    appendOutput,
    setLive,
    setStatus,
    clearOutputs,
    loadSessionMessages,
  };
}
