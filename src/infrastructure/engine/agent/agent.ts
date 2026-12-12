import type { User } from "@supabase/supabase-js";
import { streamText, type ModelMessage } from "ai";
import type { CommandContext, DatabaseCollection } from "../../../domain/index.ts";
import { appContext } from "../../../domain/index.ts";
import { tblSessionState, type ISessionState } from "../../db/sqlite/tbl_session_state.ts";
import { AGENT_SYSTEM_PROMPT } from "../prompts/agent_prompt.ts";
import { TOOL_STATUS, toolLine, tools } from "../tools/tools.ts";
import { getModelById } from "../../index.ts";

export async function runAgent(query: string, ctx: CommandContext): Promise<void> {
    const user = await appContext.services.authService.getCurrentUser();
    const databases = appContext.workspace.databases.map(db => ({
        id: db.id,
        name: db.name,
        type: db.type,
    }));

    const userMessage = await appContext.services.memoryService.ensureActiveSession(query);
    if (userMessage && ctx.output) {
        ctx.output({ type: "user", content: userMessage });
    }

    const sessionId = appContext.currentChatSessionId;
    const sessionState = sessionId ? tblSessionState.getState(sessionId) : undefined;
    const systemPrompt = buildSystemPromptWithContext(AGENT_SYSTEM_PROMPT, user, databases, sessionState);

    const messages = await appContext.services.contextManager.getContext(query, userMessage?.id);
    if (appContext.services.contextManager.lastTrimmedCount > 0) {
        ctx.log(`Context limit reached: ${appContext.services.contextManager.lastTrimmedCount} older message(s) left out of this request.`);
    }

    const startTime = Date.now();
    let thoughtTimeStr = "";
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let contextTokens = 0;
    const MAX_STEPS = 15;
    let stepCount = 0;
    let retried = false;

    let cumulativeText = "";
    let stepText = "";
    const turnMessages: ModelMessage[] = [];
    const toolLines = new Map<string, string>();
    
    let waitedMs = 0;
    const confirmQuery = ctx.confirmQuery;
    if (confirmQuery) {
        ctx.confirmQuery = async (request) => {
            const askedAt = Date.now();
            try {
                return await confirmQuery(request);
            } finally {
                waitedMs += Date.now() - askedAt;
            }
        };
    }

    try {
        while (true) {
            if (stepCount >= MAX_STEPS) {
                ctx.error(`Agent stopped after reaching maximum limit of ${MAX_STEPS} steps.`);
                break;
            }
            stepCount++;
            ctx.setStatus?.(null);

            const abortController = new AbortController();
            let streamError: unknown = null;

            const modelMeta = getModelById(appContext.selectedModel.modelId!);
            const maxTokens = Math.min(modelMeta?.limit?.output || 8000, 16000);

            const streamResult = streamText({
                model: appContext.providerSdk!(appContext.selectedModel.modelId!),
                system: systemPrompt,
                messages,
                tools,
                toolChoice: "auto",
                abortSignal: abortController.signal,
                ...(maxTokens ? { maxOutputTokens: maxTokens } : {}),
                onError({ error }) {
                    streamError = error;
                },
            });

            try {
                for await (const chunk of streamResult.stream) {
                    if (chunk.type === "text-delta") {
                        if (!stepText && cumulativeText) cumulativeText += "\n\n";
                        cumulativeText += chunk.text;
                        stepText += chunk.text;
                        ctx.setLive?.(stepText);
                    } else if (chunk.type === "tool-call") {
                        flushStepText();
                        const line = toolLine(chunk.toolName, chunk.input, (id) => appContext.workspace.getDb(id)?.name);
                        if (line) {
                            toolLines.set(chunk.toolCallId, line);
                            ctx.output?.({ type: "tool", text: line });
                        }
                        ctx.setStatus?.(TOOL_STATUS[chunk.toolName] ?? "Working");
                    } else if (chunk.type === "tool-error") {
                        const line = toolLines.get(chunk.toolCallId);
                        if (line) ctx.output?.({ type: "tool", text: `${line} · failed` });
                    }
                }
            } catch (error) {
                ctx.error(`Stream failed: ${(error as Error).message}`);
                return;
            }

            if (streamError) {
              ctx.error(streamError instanceof Error ? streamError.message : String(streamError));
              return;
            }

            const [finishReason, responseMessages, usage] = await Promise.all([
                streamResult.finishReason,
                streamResult.responseMessages,
                streamResult.usage,
            ]);

            totalInputTokens += usage?.inputTokens ?? 0;
            totalOutputTokens += usage?.outputTokens ?? 0;
            contextTokens = (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
            
            if (finishReason !== "tool-calls" && !stepText.trim()) {
                if (!retried && finishReason !== "length" && finishReason !== "content-filter") {
                    retried = true;
                    continue;
                }
                ctx.error(`The model gave no answer (reason: ${finishReason}). Ask again or switch with /models.`);
                break;
            }

            messages.push(...responseMessages);
            turnMessages.push(...responseMessages);

            if (finishReason === "tool-calls") {
                const toolCalls = await streamResult.toolCalls;
                if (toolCalls && toolCalls.length > 0) continue;
                break;
            }

            if (finishReason === "stop") {
                break;
            }

            if (finishReason === "length" || finishReason === "content-filter") {
                ctx.log(`Agent stopped early due to: ${finishReason}`);
                break;
            }

            break;
        }
    } finally {
        await finalize(cumulativeText);
    }

    function flushStepText() {
        if (stepText.trim()) ctx.output?.({ type: "step", text: stepText.trim() });
        stepText = "";
        ctx.setLive?.(null);
    }

    async function finalize(text: string) {
        ctx.setStatus?.(null);
        ctx.setLive?.(null);
        if (!text.trim()) return;

        if (!thoughtTimeStr) {
            const thoughtMs = Date.now() - startTime - waitedMs;
            thoughtTimeStr = thoughtMs < 1000 ? `${thoughtMs}ms` : `${(thoughtMs / 1000).toFixed(1)}s`;
        }

        if (stepText.trim()) {
            ctx.output?.({ type: "assistant", text: stepText, thoughtTime: thoughtTimeStr });
        }

        await appContext.services.memoryService.saveTurnToMemory(
            {
                text,
                modelId: appContext.selectedModel.modelId!,
                provider: appContext.selectedModel.providerId ?? "unknown",
                messages: turnMessages,
            },
            totalInputTokens,
            totalOutputTokens,
            "agent",
            thoughtTimeStr,
            contextTokens,
        );
    }
}

function buildSystemPromptWithContext(
    basePrompt: string,
    user: User | null,
    databases: Partial<DatabaseCollection>[],
    sessionState?: ISessionState
): string {
    const userName = user?.email ? user.email.split("@")[0] : "Anonymous User";
    const dbList = databases.length > 0 ? JSON.stringify(databases.map((d) => {
        return {
            id: d.id,
            name: d.name,
        }
    })) : "None connected";
    const stateContext = sessionState ? `
### What I Already Know This Session:
${JSON.stringify(sessionState, null, 2)}` : "";

    return `${basePrompt.trim()}
### Active Environment Context:
- Talking to User: ${userName}
- Connected Databases (${databases.length}): ${dbList}${stateContext}
`;
}