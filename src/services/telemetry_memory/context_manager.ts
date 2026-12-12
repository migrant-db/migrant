import type { ModelMessage } from "ai";
import { appContext } from "../../domain/index.ts";
import { tblChatMessage, type IChatMessageModel } from "../../infrastructure/db/sqlite/tbl_chat_message.ts";
import { getModelById } from "../../infrastructure/index.ts";

export class ContextManager {
    /** How many older messages the last getContext() call dropped to fit the budget. */
    lastTrimmedCount = 0;

    calculateCostUsd(modelName: string, promptTokens: number, completionTokens: number): number {
        const modelConfig = getModelById(modelName);
        const inputPrice = modelConfig?.cost?.input ?? 0.20;
        const outputPrice = modelConfig?.cost?.output ?? 0.50;

        const inputCost = (promptTokens / 1_000_000) * inputPrice;
        const outputCost = (completionTokens / 1_000_000) * outputPrice;

        return +((inputCost + outputCost).toFixed(6));
    }

    getHistoryTokenBudget(modelId: string): number {
        const config = getModelById(modelId);
        const contextWindow = config?.limit?.context ?? 64000;
        return Math.min(32000, Math.max(4000, Math.floor((contextWindow - 20000) * 0.5)));
    }

    private estimateTokens(text: string): number {
        return Math.ceil((text ?? "").length / 4);
    }

    /** One saved message as the model should see it again: with its tool calls. */
    private replay(msg: IChatMessageModel, isLatest: boolean, modelId: string): ModelMessage[] {
        if (msg.role !== "assistant" || !msg.response_messages) {
            return [{ role: msg.role as "user" | "assistant", content: msg.content }];
        }

        // Big results are only kept for the last turn; older ones must be read again.
        const maxResultChars = isLatest ? 8000 : 1000;
        const sameModel = msg.model_name === modelId;

        const turn = (JSON.parse(msg.response_messages) as ModelMessage[]).map((message) => {
            if (!Array.isArray(message.content)) return message;

            let parts: any[] = message.content;
            // Reasoning and provider metadata only make sense to the model that wrote them.
            if (!sameModel) {
                parts = parts
                    .filter((part) => part.type !== "reasoning")
                    .map(({ providerOptions, ...part }) => part);
            }
            parts = parts.map((part) =>
                part.type === "tool-result" && JSON.stringify(part.output).length > maxResultChars
                    ? { ...part, output: { type: "text", value: "Result no longer kept. Call the tool again before stating anything from it." } }
                    : part
            );
            return { ...message, content: parts } as ModelMessage;
        }).filter((message) => !Array.isArray(message.content) || message.content.length > 0);

        if (turn.length === 0) return [{ role: "assistant", content: msg.content }];
        // A turn cut off at the step limit ends on a tool result; close it.
        if (turn.at(-1)!.role === "tool") turn.push({ role: "assistant", content: "(stopped before answering)" });
        return turn;
    }

    private normalizeRoles(messages: ModelMessage[]): ModelMessage[] {
        const result: ModelMessage[] = [];
        for (const msg of messages) {
            const last = result[result.length - 1];
            // Two questions in a row: the first got no answer. Keep them apart.
            if (last?.role === "user" && msg.role === "user") {
                result.push({ role: "assistant", content: "(no answer was given)" });
            }
            result.push({ ...msg });
        }
        while (result.length > 0 && result[0]!.role !== "user") {
            result.shift();
        }
        return result;
    }

    async getContext(userPrompt: string, excludeMessageId?: string): Promise<ModelMessage[]> {
        this.lastTrimmedCount = 0;
        const sessionId = appContext.currentChatSessionId;
        if (!sessionId) {
            return [{ role: 'user', content: userPrompt }];
        }
        
        const modelId = appContext.selectedModel.modelId;
        const maxHistoryTokenBudget = this.getHistoryTokenBudget(modelId!);
        
        try {
            const dbMessages = tblChatMessage.getChatMessages(sessionId);
            if (!dbMessages || dbMessages.length === 0) {
                return [{ role: 'user', content: userPrompt }];
            }

            const validMessages = dbMessages.filter(
                (msg: IChatMessageModel) => (msg.role === "user" || msg.role === "assistant") && msg.id !== excludeMessageId
            );
            const selectedMessages: ModelMessage[] = [];
            let accumulatedTokens = this.estimateTokens(userPrompt);
            
            for (let i = validMessages.length - 1; i >= 0; i--) {
                const msg = validMessages[i]!;
                const turn = this.replay(msg, i === validMessages.length - 1, modelId!);
                const turnTokens = this.estimateTokens(JSON.stringify(turn));
                if (accumulatedTokens + turnTokens > maxHistoryTokenBudget && selectedMessages.length > 0) {
                    this.lastTrimmedCount = i + 1;
                    break;
                }
                accumulatedTokens += turnTokens;
                selectedMessages.unshift(...turn);
            }
            
            selectedMessages.push({ role: 'user', content: userPrompt });
            return this.normalizeRoles(selectedMessages);
        } catch (error) {
            appContext.commandCtx?.log(`[ContextManager] Error constructing token-budgeted context: ${error}`);
            return [{ role: 'user', content: userPrompt }];
        }
    }
}