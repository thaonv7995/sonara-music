import { spawn } from 'node:child_process';
import type { AiProviderId } from '@music/db';

export type CliProviderId = 'cli-agy' | 'cli-claude' | 'cli-codex';
export type ApiProviderId = 'api-google' | 'api-compatible';
export type AiAuthStatus = 'LOGGED_IN' | 'LOGGED_OUT' | 'INELIGIBLE' | 'UNKNOWN';
export type AiLoginPhase =
  | 'idle'
  | 'waiting'
  | 'url'
  | 'code'
  | 'device'
  | 'done'
  | 'expired'
  | 'error';

export interface AiProviderStatus {
  id: AiProviderId;
  displayName: string;
  kind: 'cli' | 'api';
  description: string;
  installed: boolean;
  version: string | null;
  authStatus: AiAuthStatus;
  authEmail: string | null;
  supportsInUiLogin: boolean;
  models: string[];
  defaultModel: string;
  quotaStatus: string | null;
  detail: string | null;
}

export interface AiLoginState {
  providerId: AiProviderId;
  state: AiLoginPhase;
  authUrl: string | null;
  deviceCode: string | null;
  promptHint: string | null;
  needsCodeInput: boolean;
  expiresAt: string | null;
  error: string | null;
}

export interface CommandExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface CommandRunner {
  exec(
    cmd: string,
    args: string[],
    options?: { env?: NodeJS.ProcessEnv; timeoutMs?: number; cwd?: string; input?: string },
  ): Promise<CommandExecResult>;
}

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
}>;

export function isCliProviderId(id: AiProviderId): id is CliProviderId {
  return id === 'cli-agy' || id === 'cli-claude' || id === 'cli-codex';
}

export class SystemCommandRunner implements CommandRunner {
  exec(
    cmd: string,
    args: string[],
    options?: { env?: NodeJS.ProcessEnv; timeoutMs?: number; cwd?: string; input?: string },
  ): Promise<CommandExecResult> {
    const timeoutMs = options?.timeoutMs ?? 20_000;
    return new Promise((resolve) => {
      let settled = false;
      const child = spawn(cmd, args, {
        env: options?.env ? { ...process.env, ...options.env } : process.env,
        cwd: options?.cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';

      const finish = (result: CommandExecResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };

      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        finish({ code: 124, stdout, stderr: `${stderr}\nCommand timed out after ${timeoutMs}ms` });
      }, timeoutMs);

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      child.on('error', (err) => {
        finish({ code: 127, stdout, stderr: err.message });
      });
      child.on('close', (code) => {
        finish({ code: code ?? 1, stdout, stderr });
      });

      if (options?.input !== undefined) {
        child.stdin.write(options.input);
      }
      child.stdin.end();
    });
  }
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    public readonly providerId: string,
    public readonly isBlocker: boolean,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}
