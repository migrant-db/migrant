import { useEffect, useRef, useState } from "react";
import { appContext, type AskOptions, type CommandContext, type QueryRequest } from "../../domain/index.ts";
import { answerQuestion, errorMessage, parseCommandInput, runCommand } from "../../infrastructure/commands/index.ts";
import type { OutputItem } from "../components/output.tsx";
import type { ParameterCommandType } from "../components/popups/index.ts";

export type RunState =
  | { kind: "idle" }
  | { kind: "running"; label: string }
  | { kind: "form"; label: string };

export interface UseCommandExecutorProps {
  onExit: () => void;
  appendOutput: (item: OutputItem) => void;
  setLive: (text: string | null) => void;
  setStatus: (status: string | null) => void;
  clearOutputs: () => void;
  openPopup: (type: ParameterCommandType) => void;
  refreshStatus: () => Promise<void>;
  onCommandSubmitted?: (commandName?: string) => void;
}

export interface UseCommandExecutorReturn {
  input: string;
  setInput: (value: string) => void;
  run: RunState;
  spinnerVisible: boolean;
  pendingQuery: QueryRequest | null;
  answerQuery: (approved: boolean) => void;
  formInputProps: AskOptions;
  executeInput: (value: string) => Promise<void>;
  handleSubmit: (rawValue: string) => void;
}

export function useCommandExecutor({
  onExit,
  appendOutput,
  setLive,
  setStatus,
  clearOutputs,
  openPopup,
  refreshStatus,
  onCommandSubmitted,
}: UseCommandExecutorProps): UseCommandExecutorReturn {
  const [input, setInput] = useState("");
  const [run, setRun] = useState<RunState>({ kind: "idle" });
  const [formOptions, setFormOptions] = useState<AskOptions | null>(null);
  const [spinnerVisible, setSpinnerVisible] = useState(false);

  const [pendingQuery, setPendingQuery] = useState<QueryRequest | null>(null);
  const queryResolver = useRef<((approved: boolean) => void) | null>(null);

  const answerQuery = (approved: boolean) => {
    const resolve = queryResolver.current;
    queryResolver.current = null;
    setPendingQuery(null);
    resolve?.(approved);
  };

  const askResolver = useRef<((value: string) => void) | null>(null);
  const busyLabel = useRef("Working");

  const startRunning = (label: string) => {
    busyLabel.current = label;
    setRun({ kind: "running", label });
  };

  const createCommandContext = (): CommandContext => ({
    ask: (label, options) =>
      new Promise<string>((resolve) => {
        askResolver.current = resolve;
        setFormOptions(options ?? null);
        setRun({ kind: "form", label });
      }),
    log: (text) => appendOutput({ type: "text", text }),
    setLive,
    setStatus,
    output: appendOutput,
    confirmQuery: (request) =>
      new Promise<boolean>((resolve) => {
        queryResolver.current = resolve;
        setPendingQuery(request);
      }),
    success: (text) => appendOutput({ type: "success", text }),
    error: (text) => appendOutput({ type: "error", text }),
    clear: clearOutputs,
    exit: onExit,
    busy: (label) => {
      setStatus(null);
      startRunning(label);
    },
    openPopup: (type: ParameterCommandType) => openPopup(type),
  });

  const executeInput = async (value: string) => {
    const parsed = parseCommandInput(value);
    onCommandSubmitted?.(parsed ? parsed.name : undefined);
    
    const ctx = createCommandContext();
    appContext.createCommandContext(ctx);

    try {
      if (parsed) {
        const command = appContext.commandRegistry.get(parsed.name);

        if (command?.name == 'models' && !parsed.args) {
          return;
        }

        if (!command) {
          appendOutput({ type: "blank" });
          appendOutput({ type: "error", text: `Unknown command: /${parsed.name}` });
          appendOutput({ type: "text", text: "Type /help to see available commands." });
          return;
        }

        startRunning(command.busyLabel ?? "Working");
        // Command output has no margin of its own, unlike chat blocks.
        if (command.name !== "clear") appendOutput({ type: "blank" });
        await runCommand(command, parsed.args, ctx);
      } else if (value === "clear") {
        ctx.clear();
      } else {
        if (!appContext.providerSdk) {
          ctx.openPopup?.("models");
          return
        }
        startRunning(""); // empty label: the spinner picks a loading word
        await answerQuestion(value, ctx);
      }
    } catch (error) {
      appendOutput({ type: "error", text: errorMessage(error) });
    } finally {
      setLive(null);
      setStatus(null);
      answerQuery(false);
      setFormOptions(null);
      setRun({ kind: "idle" });
      void refreshStatus();
    }
  };

  const handleSubmit = (rawValue: string) => {
    if (run.kind === "form") {
      const resolve = askResolver.current;
      askResolver.current = null;
      setFormOptions(null);
      setInput("");
      startRunning(busyLabel.current);
      resolve?.(rawValue);
      return;
    }

    if (run.kind !== "idle") return;

    const value = rawValue.trim();
    setInput("");
    if (!value) return;

    const lower = value.toLowerCase();
    if (lower === "/connect" || lower === "/connect ") {
      setInput("");
      openPopup("connect");
      return;
    }
    if (lower === "/info") {
      openPopup("info");
      return;
    }
    if (lower === "/sessions" || lower === "/sessions ") {
      setInput("");
      openPopup("sessions");
      return;
    }
    if (lower === "/disconnect" || lower === "/disconnect ") {
      setInput("");
      openPopup("disconnect");
      return;
    }
    if (lower === "/rename-db" || lower === "/rename-db ") {
      setInput("");
      openPopup("rename-db");
      return;
    }
    if (lower === "/rename" || lower === "/rename ") {
      setInput("");
      openPopup("rename");
      return;
    }

    void executeInput(value);
  };

  useEffect(() => {
    if (run.kind !== "running") {
      setSpinnerVisible(false);
      return;
    }
    const timer = setTimeout(() => setSpinnerVisible(true), 200);
    return () => clearTimeout(timer);
  }, [run.kind]);

  const formInputProps: AskOptions = formOptions ?? {};

  return {
    input,
    setInput,
    run,
    spinnerVisible,
    pendingQuery,
    answerQuery,
    formInputProps,
    executeInput,
    handleSubmit,
  };
}
