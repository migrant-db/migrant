import type { AnthropicProvider } from '@ai-sdk/anthropic';
import type { DeepSeekProvider } from '@ai-sdk/deepseek';
import type { GoogleProvider } from '@ai-sdk/google';
import type { MistralProvider } from '@ai-sdk/mistral';
import type { OpenAIProvider } from '@ai-sdk/openai';
import type { XaiProvider } from '@ai-sdk/xai';
import type { OpenRouterProvider } from '@openrouter/ai-sdk-provider';
import { tblProvider, type IProvider } from '../db/index.ts';
import { credentialStore } from '../security/credential_store.ts';
import { appMemo } from '../../utils/index.ts';

const MODELS_KEY = 'CACHED_MODELS';

export type ModelsType = {
  id: string;
  name: string;
  description: string;
  cost?: { input: number; output: number };
  limit?: { context: number; output: number };
  reasoning?: boolean;
  tool_call?: boolean;
}

export type ProviderType = {
  id: string;
  models: Record<string, ModelsType>;
}

const SUPPORTED_PROVIDERS: ProviderId[] = [
  'anthropic',
  'openai',
  'google',
  'mistral',
  'xai',
  'deepseek',
  'openrouter',
];

export type ProviderId =
  | 'anthropic'
  | 'openai'
  | 'google'
  | 'mistral'
  | 'xai'
  | 'deepseek'
  | 'openrouter';

export type ProviderSDK = OpenRouterProvider |
  AnthropicProvider | DeepSeekProvider | MistralProvider | OpenAIProvider | GoogleProvider | XaiProvider;

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  description: string;
  apiKeyEnv: string;
  apiKeyUrl: string;
  create: (apiKey: string) => Promise<ProviderSDK>;
}

async function _fetchProviderModels(): Promise<string> {
  const res = await fetch('https://models.dev/api.json');

  if (!res.ok) {
    throw new Error(`Failed to fetch models.dev: ${res.status}`);
  }

  const catalog = (await res.json()) as Record<string, ProviderType>;
  const result = {} as Record<ProviderId, ModelsType[]>;

  for (const providerId of SUPPORTED_PROVIDERS) {
    const providerEntry = catalog[providerId];
    if (!providerEntry?.models) {
      continue;
    }

    result[providerId] = Object.values(providerEntry.models).map((m) => {
      return ({
        id: m.id,
        name: m.name,
        description: m.description,
        cost: m.cost ?? { input: 0, output: 0 },
        limit: m.limit ?? { context: 0, output: 0 },
        reasoning: m.reasoning ?? false,
        tool_call: m.tool_call ?? false,
      });
    });
  }

  return JSON.stringify(result);
}

export const PROVIDERS: ProviderConfig[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    description: 'Claude models',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    apiKeyUrl: 'https://console.anthropic.com/keys',
    create: async (apiKey) => {
      const { createAnthropic } = await import('@ai-sdk/anthropic');
      return createAnthropic({ apiKey });
    },
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT & o-series models',
    apiKeyEnv: 'OPENAI_API_KEY',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    create: async (apiKey) => {
      const { createOpenAI } = await import('@ai-sdk/openai');
      return createOpenAI({ apiKey });
    },
  },
  {
    id: 'google',
    name: 'Google',
    description: 'Gemini models',
    apiKeyEnv: 'GOOGLE_GENERATIVE_AI_API_KEY',
    apiKeyUrl: 'https://aistudio.google.com/app/apikey',
    create: async (apiKey) => {
      const { createGoogleGenerativeAI } = await import('@ai-sdk/google');
      return createGoogleGenerativeAI({ apiKey });
    },
  },
  {
    id: 'mistral',
    name: 'Mistral',
    description: 'Mistral & Codestral models',
    apiKeyEnv: 'MISTRAL_API_KEY',
    apiKeyUrl: 'https://console.mistral.ai/api-keys',
    create: async (apiKey) => {
      const { createMistral } = await import('@ai-sdk/mistral');
      return createMistral({ apiKey });
    },
  },
  {
    id: 'xai',
    name: 'xAI',
    description: 'Grok models',
    apiKeyEnv: 'XAI_API_KEY',
    apiKeyUrl: 'https://console.x.ai',
    create: async (apiKey) => {
      const { createXai } = await import('@ai-sdk/xai');
      return createXai({ apiKey });
    },
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    description: 'DeepSeek reasoning & chat models',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    apiKeyUrl: 'https://platform.deepseek.com/api_keys',
    create: async (apiKey) => {
      const { createDeepSeek } = await import('@ai-sdk/deepseek');
      return createDeepSeek({ apiKey });
    },
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'Access any model via one key',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    apiKeyUrl: 'https://openrouter.ai/keys',
    create: async (apiKey) => {
      const { createOpenRouter } = await import('@openrouter/ai-sdk-provider');
      return createOpenRouter({ apiKey });
    },
  },
];

export function getModels(id: ProviderId): ModelsType[] {
  return APP_MODELS[id];
}

export function getModelById(id: string): ModelsType | undefined {
  return Object.values(APP_MODELS).flat().find((m) => m.id === id);
}

export function getModelLabel(model: ModelsType): string {
  if (!model.name) {
    return model.id;
  }
  return `${model.name} (${model.id})`;
}

export function getProviderLabel(provider: ProviderConfig): string {
  if (!provider.name) {
    return provider.id;
  }
  return `${provider.name} (${provider.id})`;
}

export async function setProvider(id: ProviderId, apiKey: string) {
  const provider = PROVIDERS.find((p) => p.id === id);
  if (!provider) throw new Error(`Unknown provider: ${id}`);
  await credentialStore.set(provider.apiKeyEnv, apiKey);
  const providerSdk = await provider.create(apiKey);
  return providerSdk;
}

export function setProviderToLocal(provider: IProvider) {
  tblProvider.setProvider(provider);
}

let _models: Record<ProviderId, ModelsType[]> = {} as Record<ProviderId, ModelsType[]>;
export async function fetchModels() {
  const appModels = JSON.parse(await appMemo.getOrFetch(MODELS_KEY, _fetchProviderModels, 60 * 60 * 60)) as Record<ProviderId, ModelsType[]>;
  _models = appModels;
}

export const APP_MODELS = _models;