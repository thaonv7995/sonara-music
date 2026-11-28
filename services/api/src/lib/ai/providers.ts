import { z } from '@music/contracts';
import type { AiProviderId } from '@music/db';
import { type StoredApiConfigs, maskApiKey } from './crypto.js';
import { CliTmuxLoginManager } from './tmuxLogin.js';
import {
  AiProviderError,
  type AiProviderStatus,
  type CliProviderId,
  type CommandRunner,
  type FetchLike,
  SystemCommandRunner,
  isCliProviderId,
} from './types.js';

export interface AiCompletionRequest<T> {
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  defaultProvider: AiProviderId;
  defaultModel?: string;
  fallbackProviders?: AiProviderId[];
  apiConfigs: StoredApiConfigs;
  providerOverride?: AiProviderId;
  modelOverride?: string;
  timeoutMs?: number;
}

export interface AiCompletionResult<T> {
  data: T;
  providerUsed: AiProviderId;
  modelUsed: string;
  latencyMs: number;
  rawText: string;
}

const DEFAULT_MODELS: Record<AiProviderId, string> = {
  'cli-agy': 'gemini-2.5-flash',
  'cli-claude': 'claude-sonnet-4-5',
  'cli-codex': 'gpt-5-codex',
  'api-google': 'gemini-2.5-flash',
  'api-compatible': 'gpt-4o-mini',
};

const BLOCKER_PATTERNS = [
  /not\s+logged\s+in/i,
  /please\s+log\s*in/i,
  /unauthorized/i,
  /invalid\s+api\s+key/i,
  /api\s+key\s+not\s+valid/i,
  /quota\s+exceeded/i,
  /rate\s+limit/i,
  /resource_exhausted/i,
  /insufficient_quota/i,
  /credit\s+balance/i,
  /429/,
  /401/,
  /403/,
  /command\s+not\s+found/i,
  /enoent/i,
];

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Empty AI response');

  // 1. Direct JSON
  try {
    return JSON.parse(trimmed);
  } catch {
    // Continue extracting
  }

  // 2. Markdown code fence ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // Continue
    }
  }

  // 3. Outermost JSON object or array
  const firstObj = trimmed.indexOf('{');
  const lastObj = trimmed.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    try {
      return JSON.parse(trimmed.slice(firstObj, lastObj + 1));
    } catch {
      // Continue
    }
  }

  const firstArr = trimmed.indexOf('[');
  const lastArr = trimmed.lastIndexOf(']');
  if (firstArr !== -1 && lastArr > firstArr) {
    return JSON.parse(trimmed.slice(firstArr, lastArr + 1));
  }

  throw new Error('Could not extract valid JSON from AI response');
}

function isBlockerMessage(msg: string): boolean {
  return BLOCKER_PATTERNS.some((re) => re.test(msg));
}

export class AiProviderRegistry {
  public readonly loginManager: CliTmuxLoginManager;
  private readonly runner: CommandRunner;
  private readonly fetchFn: FetchLike;

  constructor(options: {
    baseDataDir: string;
    runner?: CommandRunner;
    fetchFn?: FetchLike;
  }) {
    this.runner = options.runner ?? new SystemCommandRunner();
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
    this.loginManager = new CliTmuxLoginManager(this.runner, options.baseDataDir);
  }

  async listProviderStatuses(apiConfigs: StoredApiConfigs): Promise<AiProviderStatus[]> {
    const [agy, claude, codex] = await Promise.all([
      this.loginManager.probeProvider('cli-agy'),
      this.loginManager.probeProvider('cli-claude'),
      this.loginManager.probeProvider('cli-codex'),
    ]);

    const googleKey = apiConfigs.apiGoogle?.apiKey?.trim();
    const googleStatus: AiProviderStatus = {
      id: 'api-google',
      displayName: 'Google Gemini API',
      kind: 'api',
      description: 'API Key Gemini chính chủ (hỗ trợ Free Tier, phản hồi nhanh < 2s)',
      installed: true,
      version: 'REST v1beta',
      authStatus: googleKey ? 'LOGGED_IN' : 'LOGGED_OUT',
      authEmail: maskApiKey(googleKey),
      supportsInUiLogin: false,
      models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
      defaultModel: apiConfigs.apiGoogle?.model?.trim() || 'gemini-2.5-flash',
      quotaStatus: googleKey ? 'ready' : null,
      detail: googleKey
        ? `Đã cấu hình API Key (${maskApiKey(googleKey)})`
        : 'Chưa nhập Gemini API Key',
    };

    const compatKey = apiConfigs.apiCompatible?.apiKey?.trim();
    const compatBase = apiConfigs.apiCompatible?.baseUrl?.trim();
    const isOllama = Boolean(compatBase && /11434|ollama|localhost|127\.0\.0\.1/i.test(compatBase));
    const compatConfigured = Boolean(compatKey || isOllama);
    const compatStatus: AiProviderStatus = {
      id: 'api-compatible',
      displayName: 'OpenAI / OpenRouter / Ollama',
      kind: 'api',
      description:
        'Tương thích OpenAI Chat Completions (OpenAI, DeepSeek, Groq, OpenRouter, Ollama)',
      installed: true,
      version: 'OpenAI-Compatible',
      authStatus: compatConfigured ? 'LOGGED_IN' : 'LOGGED_OUT',
      authEmail: compatKey ? maskApiKey(compatKey) : isOllama ? 'Ollama Local' : null,
      supportsInUiLogin: false,
      models: [
        apiConfigs.apiCompatible?.model?.trim() || 'gpt-4o-mini',
        'gpt-4.1-mini',
        'deepseek-chat',
        'qwen2.5:7b',
      ],
      defaultModel: apiConfigs.apiCompatible?.model?.trim() || 'gpt-4o-mini',
      quotaStatus: compatConfigured ? 'ready' : null,
      detail: compatConfigured
        ? `Endpoint: ${compatBase || 'https://api.openai.com/v1'}`
        : 'Chưa cấu hình API Key hoặc Base URL Ollama',
    };

    return [agy, claude, codex, googleStatus, compatStatus];
  }

  async probeSingle(
    providerId: AiProviderId,
    apiConfigs: StoredApiConfigs,
  ): Promise<AiProviderStatus> {
    if (isCliProviderId(providerId)) {
      return this.loginManager.probeProvider(providerId, { forceRefresh: true });
    }
    const all = await this.listProviderStatuses(apiConfigs);
    return all.find((p) => p.id === providerId)!;
  }

  private async invokeSingleProvider(params: {
    providerId: AiProviderId;
    model: string;
    systemPrompt: string;
    userPrompt: string;
    apiConfigs: StoredApiConfigs;
    timeoutMs: number;
  }): Promise<string> {
    const { providerId, model, systemPrompt, userPrompt, apiConfigs, timeoutMs } = params;

    if (providerId === 'api-google') {
      const apiKey = apiConfigs.apiGoogle?.apiKey?.trim();
      if (!apiKey) {
        throw new AiProviderError('Gemini API Key chưa được cấu hình', providerId, true);
      }
      const resolvedModel =
        model || apiConfigs.apiGoogle?.model?.trim() || DEFAULT_MODELS['api-google'];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await this.fetchFn(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.25,
              responseMimeType: 'application/json',
            },
          }),
        });
        if (!res.ok) {
          const errText = await res.text();
          throw new AiProviderError(
            `Gemini API HTTP ${res.status}: ${errText.slice(0, 240)}`,
            providerId,
            res.status === 401 ||
              res.status === 403 ||
              res.status === 429 ||
              isBlockerMessage(errText),
          );
        }
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
        if (!text.trim()) throw new AiProviderError('Empty Gemini response', providerId, false);
        return text;
      } finally {
        clearTimeout(timer);
      }
    }

    if (providerId === 'api-compatible') {
      const apiKey = apiConfigs.apiCompatible?.apiKey?.trim();
      const baseUrl = (
        apiConfigs.apiCompatible?.baseUrl?.trim() || 'https://api.openai.com/v1'
      ).replace(/\/+$/, '');
      const isLocal = /11434|ollama|localhost|127\.0\.0\.1/i.test(baseUrl);
      if (!apiKey && !isLocal) {
        throw new AiProviderError('OpenAI-Compatible API Key chưa được cấu hình', providerId, true);
      }
      const resolvedModel =
        model || apiConfigs.apiCompatible?.model?.trim() || DEFAULT_MODELS['api-compatible'];
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        const res = await this.fetchFn(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            model: resolvedModel,
            temperature: 0.25,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        if (!res.ok) {
          const errText = await res.text();
          throw new AiProviderError(
            `Compatible API HTTP ${res.status}: ${errText.slice(0, 240)}`,
            providerId,
            res.status === 401 ||
              res.status === 403 ||
              res.status === 429 ||
              isBlockerMessage(errText),
          );
        }
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.message?.content ?? '';
        if (!text.trim())
          throw new AiProviderError('Empty OpenAI-compatible response', providerId, false);
        return text;
      } finally {
        clearTimeout(timer);
      }
    }

    // CLI Providers (`cli-agy`, `cli-claude`, `cli-codex`)
    const cliId = providerId as CliProviderId;
    const probe = await this.loginManager.probeProvider(cliId);
    if (!probe.installed) {
      throw new AiProviderError(`CLI ${cliId} chưa được cài đặt`, cliId, true);
    }
    if (probe.authStatus !== 'LOGGED_IN') {
      throw new AiProviderError(`CLI ${cliId} chưa đăng nhập`, cliId, true);
    }

    const env = this.loginManager.getProviderEnv(cliId);
    const combinedPrompt = `${systemPrompt}\n\nSTRICT: Return ONLY valid JSON matching the requested schema with no extra explanation.\n\n${userPrompt}`;

    let cmd = '';
    let args: string[] = [];
    if (cliId === 'cli-agy') {
      cmd = 'agy';
      args = ['--dangerously-skip-permissions', '--output-format', 'text'];
      if (model) args.push('--model', model);
      args.push('--print', combinedPrompt);
    } else if (cliId === 'cli-claude') {
      cmd = 'claude';
      args = ['-p', combinedPrompt, '--output-format', 'text'];
      if (model) args.push('--model', model);
    } else {
      cmd = 'codex';
      args = ['exec', '--skip-git-repo-check', '--sandbox', 'read-only'];
      if (model) args.push('-m', model);
      args.push(combinedPrompt);
    }

    const res = await this.runner.exec(cmd, args, { env, timeoutMs });
    if (res.code !== 0) {
      const detail = `${res.stderr}\n${res.stdout}`.trim().slice(0, 320);
      throw new AiProviderError(
        `${cliId} exited ${res.code}: ${detail}`,
        cliId,
        res.code === 127 || isBlockerMessage(detail),
      );
    }

    if (!res.stdout.trim()) {
      throw new AiProviderError(`${cliId} returned empty output`, cliId, false);
    }
    return res.stdout;
  }

  async completeJson<T>(req: AiCompletionRequest<T>): Promise<AiCompletionResult<T>> {
    const chain: AiProviderId[] = [];
    const primary = req.providerOverride ?? req.defaultProvider;
    chain.push(primary);
    for (const fb of req.fallbackProviders ?? []) {
      if (!chain.includes(fb)) chain.push(fb);
    }

    const errors: string[] = [];
    const timeoutMs = req.timeoutMs ?? 45_000;

    for (const providerId of chain) {
      const model =
        providerId === primary
          ? req.modelOverride?.trim() || req.defaultModel?.trim() || DEFAULT_MODELS[providerId]
          : DEFAULT_MODELS[providerId];

      const started = Date.now();
      let lastPrompt = req.userPrompt;

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const rawText = await this.invokeSingleProvider({
            providerId,
            model,
            systemPrompt: req.systemPrompt,
            userPrompt: lastPrompt,
            apiConfigs: req.apiConfigs,
            timeoutMs,
          });
          const extracted = extractJsonFromText(rawText);
          const parsed = req.schema.parse(extracted);
          return {
            data: parsed,
            providerUsed: providerId,
            modelUsed: model,
            latencyMs: Date.now() - started,
            rawText,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isBlocker = err instanceof AiProviderError ? err.isBlocker : isBlockerMessage(msg);
          errors.push(`[${providerId}] ${msg}`);
          if (isBlocker || attempt === 1) {
            break;
          }
          // Retry once with strict JSON repair instruction
          lastPrompt = `${req.userPrompt}\n\nIMPORTANT: Your previous output failed JSON schema validation (${msg}). Return ONLY valid JSON.`;
        }
      }
    }

    throw new AiProviderError(`All AI providers failed: ${errors.join(' | ')}`, primary, true);
  }

  async testConnection(params: {
    defaultProvider: AiProviderId;
    defaultModel?: string;
    fallbackProviders?: AiProviderId[];
    apiConfigs: StoredApiConfigs;
    providerOverride?: AiProviderId;
    modelOverride?: string;
  }): Promise<{
    ok: boolean;
    providerUsed: string;
    modelUsed: string;
    latencyMs: number;
    message: string;
  }> {
    const started = Date.now();
    try {
      const result = await this.completeJson({
        systemPrompt: 'You are Sonara AI Music Assistant. Reply concisely in JSON.',
        userPrompt: 'Respond with JSON: {"ok": true, "message": "Sonara AI đã sẵn sàng!"}',
        schema: z.object({
          ok: z.boolean().default(true),
          message: z.string().default('Sonara AI đã sẵn sàng!'),
        }),
        defaultProvider: params.defaultProvider,
        defaultModel: params.defaultModel,
        fallbackProviders: params.providerOverride ? [] : params.fallbackProviders,
        apiConfigs: params.apiConfigs,
        providerOverride: params.providerOverride,
        modelOverride: params.modelOverride,
        timeoutMs: 25_000,
      });
      return {
        ok: true,
        providerUsed: result.providerUsed,
        modelUsed: result.modelUsed,
        latencyMs: result.latencyMs,
        message: result.data.message,
      };
    } catch (err) {
      return {
        ok: false,
        providerUsed: params.providerOverride ?? params.defaultProvider,
        modelUsed: params.modelOverride ?? params.defaultModel ?? '',
        latencyMs: Date.now() - started,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
