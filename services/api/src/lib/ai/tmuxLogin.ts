import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type {
  AiAuthStatus,
  AiLoginPhase,
  AiLoginState,
  AiProviderStatus,
  CliProviderId,
  CommandRunner,
} from './types.js';

const LOGIN_TTL_MS = 5 * 60 * 1000;
const AGY_PROBE_CACHE_TTL_MS = 30_000;

interface ActiveLoginSession {
  providerId: CliProviderId;
  sessionName: string;
  providerHome: string;
  urlFile: string;
  state: AiLoginPhase;
  authUrl: string | null;
  deviceCode: string | null;
  promptHint: string | null;
  needsCodeInput: boolean;
  error: string | null;
  startedAt: number;
  expiresAt: number;
  // Exact OpenDocs first-run onboarding flags for `agy`
  colorSchemeChosen: boolean;
  termsAccepted: boolean;
  trustAccepted: boolean;
  loginMethodChosen: boolean;
  // Tracks Claude OAuth code submission (Claude exits immediately once code succeeds)
  codeSubmitted: boolean;
}

interface CliMeta {
  id: CliProviderId;
  binary: string;
  displayName: string;
  vendor: string;
  description: string;
  models: string[];
  defaultModel: string;
}

const CLI_METADATA: Record<CliProviderId, CliMeta> = {
  'cli-agy': {
    id: 'cli-agy',
    binary: 'agy',
    displayName: 'Antigravity',
    vendor: 'Google · agy CLI',
    description: 'Đăng nhập Google/Antigravity trực tiếp trong UI ($0 phí API)',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    defaultModel: 'gemini-2.5-flash',
  },
  'cli-claude': {
    id: 'cli-claude',
    binary: 'claude',
    displayName: 'Claude Code',
    vendor: 'Anthropic · claude CLI',
    description: 'Đăng nhập tài khoản Claude Pro/Max qua OAuth ngay trong UI',
    models: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-1'],
    defaultModel: 'claude-sonnet-4-5',
  },
  'cli-codex': {
    id: 'cli-codex',
    binary: 'codex',
    displayName: 'Codex',
    vendor: 'OpenAI · codex CLI',
    description: 'Đăng nhập ChatGPT Plus/Pro bằng Device Code (XXXX-XXXXX)',
    models: ['gpt-5-codex', 'o4-mini'],
    defaultModel: 'gpt-5-codex',
  },
};

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

// Contextual Device Code regex matching OpenDocs CodexLoginService (avoids random 4-5 tokens)
const CONTEXTUAL_DEVICE_CODE_RE =
  /(?:device\s+code|one[- ]time\s+code|enter.{0,40}?code)[^\r\n]{0,160}(?:\r?\n[^\r\n]{0,160}){0,2}?\b([A-Z0-9]{4}-[A-Z0-9]{4,5})\b/i;
const FALLBACK_DEVICE_CODE_RE = /\b([A-Z0-9]{4}-[A-Z0-9]{4,5})\b/;

// biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI/OSC escape stripping for tmux capture
const OSC_ESCAPE_RE = /\x1B\][^\x07\x1B]*(?:\x07|\x1B\\)/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI CSI escape stripping for tmux capture
const ANSI_ESCAPE_RE = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: OSC-8 hyperlink extraction carries unwrapped URLs
const OSC_LINK_RE = /\x1B\]8;[^;\x07\x1B]*;(https?:\/\/[^\x07\x1B]+)(?:\x07|\x1B\\)/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: URL extraction excluding control chars
const HTTP_URL_RE = /https?:\/\/[^\s\x00-\x1F\x7F<>"']+/g;
const URL_CONTINUATION_RE = /^[A-Za-z0-9~._%+&=/?#:@!$'()*,;[\]-]+$/;

// OpenDocs AgyTuiProbe denylist: NEVER treat Google Terms / Privacy links as OAuth login URLs
const URL_DENY_MARKERS = ['/terms', '/privacy', 'policies.google.com', '/legal', '/tos'];

const PREFERRED_URL_MARKERS: Record<CliProviderId, string[]> = {
  'cli-agy': ['accounts.google.', 'oauth', '/auth/', 'gemini-code-assist'],
  'cli-claude': ['claude.ai', 'anthropic.com', 'oauth'],
  'cli-codex': ['auth.openai.com', '/codex/device', 'device', 'oauth'],
};

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function stripTerminalOutput(raw: string): string {
  if (!raw) return '';
  return raw.replace(OSC_ESCAPE_RE, '').replace(ANSI_ESCAPE_RE, '').replace(/\r/g, '');
}

/**
 * Joins long OAuth / verification URLs wrapped across multiple tmux columns (port of OpenDocs AgyTuiProbe).
 */
export function joinWrappedUrlLines(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmedRight = line.trimEnd();
    let lastEnd = -1;
    for (const match of trimmedRight.matchAll(HTTP_URL_RE)) {
      if (match.index !== undefined) {
        lastEnd = match.index + match[0].length;
      }
    }
    if (lastEnd === trimmedRight.length && lastEnd > 0) {
      let joined = trimmedRight;
      let j = i + 1;
      while (j < lines.length) {
        const next = (lines[j] ?? '').trim();
        if (next.length >= 4 && URL_CONTINUATION_RE.test(next)) {
          joined += next;
          j += 1;
        } else {
          break;
        }
      }
      out.push(joined);
      i = Math.max(j, i + 1);
      continue;
    }
    out.push(line);
    i += 1;
  }
  return out.join('\n');
}

/**
 * Extracts the best OAuth login URL from raw (`capture-pane -e`) + plain text + shim URLs,
 * preserving OSC-8 hyperlinks, joining wrapped lines, and rejecting Terms/Privacy links.
 */
export function extractOauthUrl(
  providerId: CliProviderId,
  rawOutput: string,
  extraUrls: string[] = [],
): string | null {
  const candidates = new Set<string>();

  for (const u of extraUrls) {
    if (u.trim().startsWith('http')) candidates.add(u.trim());
  }

  for (const osc of rawOutput.matchAll(OSC_LINK_RE)) {
    if (osc[1]) candidates.add(osc[1]);
  }

  const strippedJoined = joinWrappedUrlLines(stripTerminalOutput(rawOutput));
  for (const match of strippedJoined.matchAll(HTTP_URL_RE)) {
    if (match[0]) candidates.add(match[0]);
  }

  if (candidates.size === 0) {
    for (const match of rawOutput.matchAll(HTTP_URL_RE)) {
      if (match[0]) candidates.add(match[0]);
    }
  }

  const cleaned: string[] = [];
  for (const rawCandidate of candidates) {
    const url = rawCandidate
      .replace(/&amp;/g, '&')
      // biome-ignore lint/suspicious/noControlCharactersInRegex: strip trailing OSC BEL terminator
      .replace(/[.,;:!?)\]}\x07]+$/, '')
      .trim();
    if (!url.startsWith('https://') && !url.startsWith('http://')) continue;
    const lower = url.toLowerCase();
    if (URL_DENY_MARKERS.some((deny) => lower.includes(deny))) continue;
    if (!cleaned.includes(url)) cleaned.push(url);
  }

  if (cleaned.length === 0) return null;

  const preferred = PREFERRED_URL_MARKERS[providerId];
  for (const url of cleaned) {
    const lower = url.toLowerCase();
    if (preferred.some((m) => lower.includes(m))) {
      return url;
    }
  }

  return cleaned[0] ?? null;
}

export function extractCodexDeviceCode(rawOutput: string): string | null {
  const plain = stripTerminalOutput(rawOutput);
  const contextual = plain.match(CONTEXTUAL_DEVICE_CODE_RE);
  if (contextual?.[1]) return contextual[1].toUpperCase();
  if (/device|openai\.com|one[- ]time/i.test(plain)) {
    const fallback = plain.match(FALLBACK_DEVICE_CODE_RE);
    if (fallback?.[1]) return fallback[1].toUpperCase();
  }
  return null;
}

function isAgyLoggedInScreen(text: string): boolean {
  const lower = text.toLowerCase();
  if (!lower.includes('? for shortcuts') || !EMAIL_RE.test(text)) {
    return false;
  }
  return (
    !lower.includes('not signed in') &&
    !lower.includes('signing in') &&
    !lower.includes('select login method') &&
    !lower.includes('do you trust') &&
    !lower.includes('verify your account') &&
    !lower.includes('eligibility check failed')
  );
}

/**
 * OpenDocs-parity In-UI CLI Login Manager powered by tmux + persistent HOME per provider.
 * Supports:
 * - `cli-agy`: official installer, browser shim, exact 4-screen onboarding wizard (`Down -> Right -> Enter`
 *   on Terms of Service), OSC-8 unwrapped OAuth URL, TUI auth probe & `/logout` flow.
 * - `cli-claude`: `claude auth status --json`, `claude auth login` + OAuth code submit & exit detection.
 * - `cli-codex`: `codex login status`, `codex login --device-auth` with contextual `XXXX-XXXXX` device code.
 */
export class CliTmuxLoginManager {
  private readonly sessions = new Map<CliProviderId, ActiveLoginSession>();
  private agyProbeCache: {
    at: number;
    authStatus: AiAuthStatus;
    authEmail: string | null;
    detail: string | null;
  } | null = null;
  private agyModelsCache: { at: number; models: string[] } | null = null;

  constructor(
    private readonly runner: CommandRunner,
    private readonly baseDataDir: string,
  ) {}

  getProviderHome(providerId: CliProviderId): string {
    return path.join(this.baseDataDir, providerId);
  }

  getProviderEnv(providerId: CliProviderId): NodeJS.ProcessEnv {
    const home = this.getProviderHome(providerId);
    const existingPath = process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin';
    const extraBins = ['/usr/local/bin', '/root/.local/bin', path.join(home, '.local', 'bin')];
    const mergedPath = [...extraBins, existingPath].join(':');
    return {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: path.join(home, '.config'),
      XDG_DATA_HOME: path.join(home, '.local', 'share'),
      XDG_CACHE_HOME: path.join(home, '.cache'),
      PATH: mergedPath,
      NO_COLOR: '1',
      TERM: 'xterm-256color',
    };
  }

  private async ensureProviderDirs(providerId: CliProviderId): Promise<{
    providerHome: string;
    shimDir: string;
    urlFile: string;
  }> {
    const providerHome = this.getProviderHome(providerId);
    const shimDir = path.join(providerHome, '.sonara-shim');
    const urlFile = path.join(shimDir, 'oauth_url.txt');

    await fsp.mkdir(providerHome, { recursive: true, mode: 0o700 });
    await fsp.mkdir(shimDir, { recursive: true, mode: 0o700 });

    // Exact OpenDocs shim browser: capture any http* arg to $AGY_OAUTH_URL_FILE and exit 0
    const shimScript = `#!/bin/sh
for arg in "$@"; do
  case "$arg" in
    http*)
      if [ -n "$AGY_OAUTH_URL_FILE" ]; then
        printf '%s\\n' "$arg" >> "$AGY_OAUTH_URL_FILE"
      else
        printf '%s\\n' "$arg" >> ${shellQuote(urlFile)}
      fi
      exit 0
      ;;
  esac
done
exit 0
`;
    for (const bin of ['xdg-open', 'open', 'sensible-browser']) {
      const target = path.join(shimDir, bin);
      await fsp.writeFile(target, shimScript, { mode: 0o755 });
    }
    return { providerHome, shimDir, urlFile };
  }

  private async hasBinary(name: string): Promise<boolean> {
    const res = await this.runner.exec('which', [name], {
      env: {
        ...process.env,
        PATH: `/usr/local/bin:/root/.local/bin:${process.env.PATH ?? '/usr/bin:/bin'}`,
      },
      timeoutMs: 3_000,
    });
    return res.code === 0 && res.stdout.trim().length > 0;
  }

  private async checkPersistedAuthFiles(
    providerId: CliProviderId,
    providerHome: string,
  ): Promise<{ loggedIn: boolean; email: string | null }> {
    const candidateFiles: Record<CliProviderId, string[]> = {
      'cli-agy': [
        path.join(providerHome, '.gemini', 'oauth_creds.json'),
        path.join(providerHome, '.gemini', 'google_accounts.json'),
        path.join(providerHome, '.gemini', 'antigravity', 'oauth_creds.json'),
        path.join(providerHome, '.config', 'agy', 'auth.json'),
        path.join(providerHome, '.config', 'antigravity', 'auth.json'),
        path.join(providerHome, '.antigravity', 'auth.json'),
      ],
      'cli-claude': [
        path.join(providerHome, '.claude', '.credentials.json'),
        path.join(providerHome, '.claude.json'),
        path.join(providerHome, '.config', 'claude', 'credentials.json'),
      ],
      'cli-codex': [
        path.join(providerHome, '.codex', 'auth.json'),
        path.join(providerHome, '.config', 'codex', 'auth.json'),
      ],
    };

    for (const file of candidateFiles[providerId]) {
      if (!fs.existsSync(file)) continue;
      try {
        const content = await fsp.readFile(file, 'utf8');
        if (content.trim().length < 8) continue;
        const email = content.match(EMAIL_RE)?.[0] ?? null;
        if (
          content.includes('access_token') ||
          content.includes('refresh_token') ||
          content.includes('id_token') ||
          content.includes('oauthAccount') ||
          content.includes('OPENAI_API_KEY') ||
          content.includes('tokens')
        ) {
          return { loggedIn: true, email };
        }
      } catch {
        // Ignore unreadable auth probe file
      }
    }
    return { loggedIn: false, email: null };
  }

  /**
   * Read-only TUI probe for `agy` (port of OpenDocs AgyTuiProbe) — `agy` has NO `auth status` CLI subcommand.
   * Always runs with BROWSER=/usr/bin/true and kills its tmux session in `finally`.
   */
  private async probeAgyViaTui(
    env: NodeJS.ProcessEnv,
  ): Promise<{ authStatus: AiAuthStatus; authEmail: string | null; detail: string | null }> {
    if (this.sessions.has('cli-agy')) {
      return {
        authStatus: 'LOGGED_OUT',
        authEmail: null,
        detail: 'Đang mở phiên đăng nhập Antigravity...',
      };
    }

    const sessionName = `sonara_agy_probe_${Date.now()}`;
    const envPrefix = [
      `HOME=${shellQuote(env.HOME ?? this.getProviderHome('cli-agy'))}`,
      `XDG_CONFIG_HOME=${shellQuote(env.XDG_CONFIG_HOME ?? '')}`,
      `XDG_DATA_HOME=${shellQuote(env.XDG_DATA_HOME ?? '')}`,
      `PATH=${shellQuote(env.PATH ?? '/usr/local/bin:/usr/bin:/bin')}`,
      'BROWSER=/usr/bin/true',
      'NO_COLOR=1',
    ].join(' ');

    const startRes = await this.runner.exec(
      'tmux',
      [
        'new-session',
        '-d',
        '-x',
        '220',
        '-y',
        '50',
        '-s',
        sessionName,
        'sh',
        '-lc',
        `${envPrefix} exec agy`,
      ],
      { timeoutMs: 5_000 },
    );
    if (startRes.code !== 0) {
      return {
        authStatus: 'LOGGED_OUT',
        authEmail: null,
        detail: 'Sẵn sàng đăng nhập trực tiếp ngay trên giao diện',
      };
    }

    try {
      let trustAccepted = false;
      const deadline = Date.now() + 8_500;
      let notSignedInTicks = 0;

      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 450));
        const cap = await this.runner.exec(
          'tmux',
          ['capture-pane', '-p', '-t', sessionName, '-S', '-80'],
          { timeoutMs: 3_000 },
        );
        if (cap.code !== 0) break;

        const text = stripTerminalOutput(cap.stdout);
        const lower = text.toLowerCase();

        if (lower.includes('do you trust') && !trustAccepted) {
          await this.runner.exec('tmux', ['send-keys', '-t', sessionName, 'Enter'], {
            timeoutMs: 2_000,
          });
          trustAccepted = true;
          continue;
        }

        if (
          lower.includes('verify your account') ||
          lower.includes('eligibility check failed') ||
          lower.includes('not eligible for antigravity')
        ) {
          const email = text.match(EMAIL_RE)?.[0] ?? null;
          return {
            authStatus: 'INELIGIBLE',
            authEmail: email,
            detail: 'Google yêu cầu xác minh tài khoản Antigravity',
          };
        }

        if (isAgyLoggedInScreen(text)) {
          const email = text.match(EMAIL_RE)?.[0] ?? null;
          return {
            authStatus: 'LOGGED_IN',
            authEmail: email,
            detail: email ? `Đã kết nối (${email})` : 'Đã đăng nhập Antigravity',
          };
        }

        if (
          lower.includes('choose your color scheme') ||
          lower.includes('terms of service') ||
          lower.includes('select login method')
        ) {
          return {
            authStatus: 'LOGGED_OUT',
            authEmail: null,
            detail: 'Sẵn sàng đăng nhập trực tiếp ngay trên giao diện',
          };
        }

        if (lower.includes('not signed in')) {
          notSignedInTicks += 1;
          if (notSignedInTicks >= 6) {
            return {
              authStatus: 'LOGGED_OUT',
              authEmail: null,
              detail: 'Sẵn sàng đăng nhập trực tiếp ngay trên giao diện',
            };
          }
        }
      }

      return {
        authStatus: 'LOGGED_OUT',
        authEmail: null,
        detail: 'Sẵn sàng đăng nhập trực tiếp ngay trên giao diện',
      };
    } finally {
      await this.runner.exec('tmux', ['kill-session', '-t', sessionName], { timeoutMs: 2_500 });
    }
  }

  private async fetchAgyModels(env: NodeJS.ProcessEnv): Promise<string[]> {
    if (this.agyModelsCache && Date.now() - this.agyModelsCache.at < 5 * 60_000) {
      return this.agyModelsCache.models;
    }
    const res = await this.runner.exec('agy', ['models'], { env, timeoutMs: 4_000 });
    if (res.code !== 0 || !res.stdout.trim()) {
      return CLI_METADATA['cli-agy'].models;
    }
    const parsed = stripTerminalOutput(res.stdout)
      .split('\n')
      .map((line) => line.trim().split(/\s+/)[0] ?? '')
      .filter((id) => /^[a-z0-9][a-z0-9._-]{2,}$/i.test(id) && !/^(model|id|name)$/i.test(id));
    const unique = [...new Set(parsed)];
    if (unique.length > 0) {
      this.agyModelsCache = { at: Date.now(), models: unique };
      return unique;
    }
    return CLI_METADATA['cli-agy'].models;
  }

  async installProvider(providerId: CliProviderId): Promise<AiProviderStatus> {
    const meta = CLI_METADATA[providerId];
    const installCmd: Record<CliProviderId, string> = {
      'cli-agy':
        'curl -fsSL https://antigravity.google/cli/install.sh | bash -s -- --dir /usr/local/bin',
      'cli-claude': 'npm install -g @anthropic-ai/claude-code',
      'cli-codex': 'npm install -g @openai/codex',
    };

    const res = await this.runner.exec('bash', ['-lc', installCmd[providerId]], {
      timeoutMs: 120_000,
    });
    if (res.code !== 0) {
      const errOut = stripTerminalOutput(`${res.stderr}\n${res.stdout}`).trim().slice(0, 320);
      throw new Error(`Không cài được ${meta.displayName}: ${errOut || `exit ${res.code}`}`);
    }
    this.agyProbeCache = null;
    this.agyModelsCache = null;
    return this.probeProvider(providerId, { forceRefresh: true });
  }

  async probeProvider(
    providerId: CliProviderId,
    options?: { forceRefresh?: boolean },
  ): Promise<AiProviderStatus> {
    const meta = CLI_METADATA[providerId];
    const providerHome = this.getProviderHome(providerId);
    const [installed, hasTmux] = await Promise.all([
      this.hasBinary(meta.binary),
      this.hasBinary('tmux'),
    ]);

    if (!installed) {
      return {
        id: providerId,
        displayName: meta.displayName,
        kind: 'cli',
        description: meta.description,
        installed: false,
        version: null,
        authStatus: 'LOGGED_OUT',
        authEmail: null,
        supportsInUiLogin: hasTmux,
        models: meta.models,
        defaultModel: meta.defaultModel,
        quotaStatus: null,
        detail: `Chưa cài đặt CLI \`${meta.binary}\` — bấm "Cài đặt CLI" để cài tự động`,
      };
    }

    const env = this.getProviderEnv(providerId);
    const verRes = await this.runner.exec(meta.binary, ['--version'], { env, timeoutMs: 4_000 });
    const version =
      verRes.code === 0 ? (stripTerminalOutput(verRes.stdout).trim().split('\n')[0] ?? null) : null;

    let authStatus: AiAuthStatus = 'LOGGED_OUT';
    let authEmail: string | null = null;
    let detail: string | null = null;
    let models = meta.models;

    const fileCheck = await this.checkPersistedAuthFiles(providerId, providerHome);
    if (fileCheck.loggedIn) {
      authStatus = 'LOGGED_IN';
      authEmail = fileCheck.email;
    } else if (providerId === 'cli-claude') {
      // Exact OpenDocs Claude probe: `claude auth status --json`
      const statusRes = await this.runner.exec('claude', ['auth', 'status', '--json'], {
        env,
        timeoutMs: 5_000,
      });
      const text = stripAnsiOrJson(statusRes.stdout, statusRes.stderr);
      try {
        const parsed = JSON.parse(stripTerminalOutput(statusRes.stdout).trim()) as {
          loggedIn?: boolean;
          email?: string;
          subscriptionType?: string;
        };
        if (parsed.loggedIn === true) {
          authStatus = 'LOGGED_IN';
          authEmail = parsed.email ?? null;
          if (parsed.subscriptionType) {
            detail = `Claude ${parsed.subscriptionType}${authEmail ? ` · ${authEmail}` : ''}`;
          }
        }
      } catch {
        if (
          statusRes.code === 0 &&
          /logged\s*in|authenticated/i.test(text) &&
          !/not\s+logged/i.test(text)
        ) {
          authStatus = 'LOGGED_IN';
          authEmail = text.match(EMAIL_RE)?.[0] ?? null;
        }
      }
    } else if (providerId === 'cli-codex') {
      const statusRes = await this.runner.exec('codex', ['login', 'status'], {
        env,
        timeoutMs: 5_000,
      });
      const text = stripAnsiOrJson(statusRes.stdout, statusRes.stderr);
      if (statusRes.code === 0 && /logged\s*in/i.test(text) && !/not\s+logged/i.test(text)) {
        authStatus = 'LOGGED_IN';
        authEmail = text.match(EMAIL_RE)?.[0] ?? null;
      }
    } else if (providerId === 'cli-agy') {
      models = await this.fetchAgyModels(env);
      const hasAnyAgyFiles = fs.existsSync(providerHome);
      if (
        !options?.forceRefresh &&
        this.agyProbeCache &&
        Date.now() - this.agyProbeCache.at < AGY_PROBE_CACHE_TTL_MS
      ) {
        authStatus = this.agyProbeCache.authStatus;
        authEmail = this.agyProbeCache.authEmail;
        detail = this.agyProbeCache.detail;
      } else if (hasTmux && (hasAnyAgyFiles || options?.forceRefresh)) {
        const probed = await this.probeAgyViaTui(env);
        authStatus = probed.authStatus;
        authEmail = probed.authEmail;
        detail = probed.detail;
        this.agyProbeCache = { at: Date.now(), ...probed };
      }
    }

    if (!detail) {
      if (!hasTmux) {
        detail = 'Thiếu tmux để chạy đăng nhập In-UI';
      } else if (authStatus === 'LOGGED_IN') {
        detail = authEmail ? `Đã kết nối (${authEmail})` : 'Đã đăng nhập phiên CLI bền vững';
      } else {
        detail = 'Sẵn sàng đăng nhập trực tiếp ngay trên giao diện';
      }
    }

    return {
      id: providerId,
      displayName: meta.displayName,
      kind: 'cli',
      description: meta.description,
      installed: true,
      version,
      authStatus,
      authEmail,
      supportsInUiLogin: hasTmux,
      models,
      defaultModel: models[0] ?? meta.defaultModel,
      quotaStatus: authStatus === 'LOGGED_IN' ? 'ready' : null,
      detail,
    };
  }

  private toPublicState(session: ActiveLoginSession): AiLoginState {
    return {
      providerId: session.providerId,
      state: session.state,
      authUrl: session.authUrl,
      deviceCode: session.deviceCode,
      promptHint: session.promptHint,
      needsCodeInput: session.needsCodeInput,
      expiresAt: new Date(session.expiresAt).toISOString(),
      error: session.error,
    };
  }

  async startLogin(providerId: CliProviderId): Promise<AiLoginState> {
    const meta = CLI_METADATA[providerId];
    const [hasBin, hasTmux] = await Promise.all([
      this.hasBinary(meta.binary),
      this.hasBinary('tmux'),
    ]);

    if (!hasBin) {
      return {
        providerId,
        state: 'error',
        authUrl: null,
        deviceCode: null,
        promptHint: null,
        needsCodeInput: false,
        expiresAt: null,
        error: `CLI \`${meta.binary}\` chưa được cài đặt — hãy bấm "Cài đặt CLI" trước.`,
      };
    }

    if (!hasTmux) {
      return {
        providerId,
        state: 'error',
        authUrl: null,
        deviceCode: null,
        promptHint: null,
        needsCodeInput: false,
        expiresAt: null,
        error: 'Thiếu công cụ `tmux` để chạy phiên đăng nhập tương tác.',
      };
    }

    await this.cancelLogin(providerId);
    const { providerHome, shimDir, urlFile } = await this.ensureProviderDirs(providerId);
    await fsp.rm(urlFile, { force: true }).catch(() => {});

    const sessionName = `sonara_login_${providerId.replace(/[^a-z0-9]/g, '_')}`;
    await this.runner.exec('tmux', ['kill-session', '-t', sessionName], { timeoutMs: 3_000 });

    const commandByProvider: Record<CliProviderId, string> = {
      'cli-agy': 'exec agy',
      'cli-claude': 'exec claude auth login',
      'cli-codex': 'exec codex login --device-auth',
    };

    const basePath = `/usr/local/bin:/root/.local/bin:${process.env.PATH ?? '/usr/bin:/bin'}`;
    const envPrefix = [
      `HOME=${shellQuote(providerHome)}`,
      `XDG_CONFIG_HOME=${shellQuote(path.join(providerHome, '.config'))}`,
      `XDG_DATA_HOME=${shellQuote(path.join(providerHome, '.local', 'share'))}`,
      `XDG_CACHE_HOME=${shellQuote(path.join(providerHome, '.cache'))}`,
      `AGY_OAUTH_URL_FILE=${shellQuote(urlFile)}`,
      `BROWSER=${shellQuote(providerId === 'cli-agy' ? path.join(shimDir, 'open') : '/usr/bin/true')}`,
      `PATH=${shellQuote(`${shimDir}:${basePath}`)}`,
      'NO_COLOR=1',
    ].join(' ');

    const shellCmd = `${envPrefix} ${commandByProvider[providerId]}`;
    // 220x50 matches OpenDocs tmux geometry so OAuth URLs wrap minimally
    const startRes = await this.runner.exec(
      'tmux',
      ['new-session', '-d', '-x', '220', '-y', '50', '-s', sessionName, 'sh', '-lc', shellCmd],
      { timeoutMs: 6_000 },
    );

    if (startRes.code !== 0) {
      return {
        providerId,
        state: 'error',
        authUrl: null,
        deviceCode: null,
        promptHint: null,
        needsCodeInput: false,
        expiresAt: null,
        error: `Không khởi chạy được phiên tmux: ${startRes.stderr.trim() || 'unknown error'}`,
      };
    }

    const now = Date.now();
    const session: ActiveLoginSession = {
      providerId,
      sessionName,
      providerHome,
      urlFile,
      state: 'waiting',
      authUrl: null,
      deviceCode: null,
      promptHint:
        providerId === 'cli-codex'
          ? 'Đang chờ Codex phát link & mã Device Code...'
          : `Đang chờ ${meta.displayName} phát link đăng nhập OAuth...`,
      needsCodeInput: providerId !== 'cli-codex',
      error: null,
      startedAt: now,
      expiresAt: now + LOGIN_TTL_MS,
      colorSchemeChosen: false,
      termsAccepted: false,
      trustAccepted: false,
      loginMethodChosen: false,
      codeSubmitted: false,
    };
    this.sessions.set(providerId, session);

    return this.getLoginStatus(providerId);
  }

  async getLoginStatus(providerId: CliProviderId): Promise<AiLoginState> {
    const session = this.sessions.get(providerId);
    if (!session) {
      return {
        providerId,
        state: 'idle',
        authUrl: null,
        deviceCode: null,
        promptHint: null,
        needsCodeInput: false,
        expiresAt: null,
        error: null,
      };
    }

    if (Date.now() > session.expiresAt) {
      session.state = 'expired';
      session.error = 'Phiên đăng nhập đã hết hạn sau 5 phút — đã tự huỷ, vui lòng thử lại.';
      await this.runner.exec('tmux', ['kill-session', '-t', session.sessionName], {
        timeoutMs: 3_000,
      });
      this.sessions.delete(providerId);
      return this.toPublicState(session);
    }

    // Capture both plain and raw (`-e` preserves OSC-8 full unwrapped hyperlinks)
    const [plainCap, rawCap] = await Promise.all([
      this.runner.exec('tmux', ['capture-pane', '-p', '-t', session.sessionName, '-S', '-120'], {
        timeoutMs: 4_000,
      }),
      this.runner.exec(
        'tmux',
        ['capture-pane', '-p', '-e', '-t', session.sessionName, '-S', '-120'],
        {
          timeoutMs: 4_000,
        },
      ),
    ]);

    // Handle tmux session exit (Claude & Codex exit cleanly right after login finishes!)
    if (plainCap.code !== 0) {
      const fileAuth = await this.checkPersistedAuthFiles(providerId, session.providerHome);
      if (
        fileAuth.loggedIn ||
        (providerId === 'cli-claude' && session.codeSubmitted) ||
        (providerId === 'cli-codex' && Boolean(session.authUrl))
      ) {
        this.agyProbeCache = null;
        session.state = 'done';
        session.needsCodeInput = false;
        session.promptHint = fileAuth.email
          ? `Đăng nhập thành công (${fileAuth.email})`
          : `Đăng nhập ${CLI_METADATA[providerId].displayName} hoàn tất!`;
        this.sessions.delete(providerId);
        return this.toPublicState(session);
      }

      const probe = await this.probeProvider(providerId);
      if (probe.authStatus === 'LOGGED_IN') {
        session.state = 'done';
        session.needsCodeInput = false;
        session.promptHint = probe.authEmail
          ? `Đăng nhập thành công (${probe.authEmail})`
          : 'Đăng nhập thành công!';
        this.sessions.delete(providerId);
        return this.toPublicState(session);
      }

      session.state = 'error';
      session.error = `${CLI_METADATA[providerId].displayName} đã kết thúc trước khi đăng nhập xong.`;
      this.sessions.delete(providerId);
      return this.toPublicState(session);
    }

    const paneText = stripTerminalOutput(plainCap.stdout);
    const paneLower = paneText.toLowerCase();
    const combinedRaw = `${rawCap.stdout}\n${plainCap.stdout}`;

    // Exact OpenDocs 4-screen onboarding wizard driver for Antigravity (`agy`)
    if (providerId === 'cli-agy') {
      if (paneLower.includes('choose your color scheme') && !session.colorSchemeChosen) {
        await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Enter'], {
          timeoutMs: 3_000,
        });
        session.colorSchemeChosen = true;
      }
      if (paneLower.includes('terms of service') && !session.termsAccepted) {
        // CRITICAL OpenDocs fix: Enter toggles checkbox on Terms screen! Must navigate Down -> Right -> Enter ([Done])
        await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Down'], {
          timeoutMs: 3_000,
        });
        await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Right'], {
          timeoutMs: 3_000,
        });
        await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Enter'], {
          timeoutMs: 3_000,
        });
        session.termsAccepted = true;
      }
      if (paneLower.includes('do you trust') && !session.trustAccepted) {
        await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Enter'], {
          timeoutMs: 3_000,
        });
        session.trustAccepted = true;
      }
      if (paneLower.includes('select login method') && !session.loginMethodChosen) {
        await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Enter'], {
          timeoutMs: 3_000,
        });
        session.loginMethodChosen = true;
      }
    }

    // Collect URLs from shim capture file + OSC-8 + wrapped pane text (denylist strips /terms & /privacy!)
    const shimUrls: string[] = [];
    if (fs.existsSync(session.urlFile)) {
      const lines = (await fsp.readFile(session.urlFile, 'utf8').catch(() => ''))
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      shimUrls.push(...lines);
    }

    const bestUrl = extractOauthUrl(providerId, combinedRaw, shimUrls);
    if (bestUrl) {
      session.authUrl = bestUrl;
    }

    // Antigravity verification required (Google Eligibility Check)
    if (
      providerId === 'cli-agy' &&
      (paneLower.includes('verify your account') || paneLower.includes('eligibility check failed'))
    ) {
      const verifyUrl = extractOauthUrl(providerId, combinedRaw, shimUrls) ?? session.authUrl;
      await this.runner.exec('tmux', ['kill-session', '-t', session.sessionName], {
        timeoutMs: 3_000,
      });
      this.sessions.delete(providerId);
      return {
        providerId,
        state: 'error',
        authUrl: verifyUrl,
        deviceCode: null,
        promptHint: 'Google yêu cầu xác minh tài khoản — mở link xác minh rồi thử đăng nhập lại.',
        needsCodeInput: false,
        expiresAt: new Date(session.expiresAt).toISOString(),
        error: 'Google yêu cầu xác minh tài khoản Antigravity.',
      };
    }

    // Parse Codex device code (`XXXX-XXXXX`)
    if (providerId === 'cli-codex') {
      const code = extractCodexDeviceCode(paneText);
      if (code) session.deviceCode = code;
    }

    // Detect completion via persisted auth files OR OpenDocs screen/banner markers
    const fileAuth = await this.checkPersistedAuthFiles(providerId, session.providerHome);
    const agyScreenDone = providerId === 'cli-agy' && isAgyLoggedInScreen(paneText);
    const paneSuccess =
      agyScreenDone ||
      /(successfully\s+logged\s+in|authentication\s+successful|login\s+successful|logged\s+in\s+as\s+)/i.test(
        paneText,
      );

    if (fileAuth.loggedIn || paneSuccess) {
      const email = fileAuth.email ?? paneText.match(EMAIL_RE)?.[0] ?? null;
      if (providerId === 'cli-agy') {
        this.agyProbeCache = {
          at: Date.now(),
          authStatus: 'LOGGED_IN',
          authEmail: email,
          detail: email ? `Đã kết nối (${email})` : 'Đã đăng nhập Antigravity',
        };
      }
      session.state = 'done';
      session.promptHint = email
        ? `Đăng nhập thành công (${email})`
        : `Đăng nhập ${CLI_METADATA[providerId].displayName} thành công!`;
      session.needsCodeInput = false;
      await this.runner.exec('tmux', ['kill-session', '-t', session.sessionName], {
        timeoutMs: 3_000,
      });
      this.sessions.delete(providerId);
      return this.toPublicState(session);
    }

    // Detect invalid code retry for Claude
    if (
      providerId === 'cli-claude' &&
      session.codeSubmitted &&
      (paneLower.includes('invalid') || paneLower.includes('error'))
    ) {
      session.state = 'code';
      session.needsCodeInput = true;
      session.promptHint = 'Claude báo mã chưa hợp lệ — hãy dán lại mã mới từ trang đăng nhập.';
      return this.toPublicState(session);
    }

    // Detect explicit Codex failure
    if (
      providerId === 'cli-codex' &&
      (paneLower.includes('error logging in') ||
        paneLower.includes('device code expired') ||
        paneLower.includes('access denied'))
    ) {
      session.state = 'error';
      session.error = 'Codex báo lỗi đăng nhập hoặc mã device đã hết hạn.';
      await this.runner.exec('tmux', ['kill-session', '-t', session.sessionName], {
        timeoutMs: 3_000,
      });
      this.sessions.delete(providerId);
      return this.toPublicState(session);
    }

    // Derive active UI phase
    if (providerId === 'cli-codex' && (session.deviceCode || session.authUrl)) {
      session.state = 'device';
      session.needsCodeInput = false;
      session.promptHint = session.deviceCode
        ? 'Mở link OpenAI và nhập đúng mã Device Code bên dưới. Codex sẽ tự xác nhận.'
        : 'Mở link đăng nhập OpenAI, đang lấy mã Device Code...';
    } else if (
      session.authUrl &&
      (providerId === 'cli-claude' ||
        /(enter|paste|provide).{0,40}code/i.test(paneText) ||
        paneLower.includes('authorization code'))
    ) {
      session.state = 'code';
      session.needsCodeInput = true;
      session.promptHint = 'Mở link để đăng nhập, sau đó dán mã xác thực vào ô bên dưới.';
    } else if (session.authUrl) {
      session.state = 'url';
      session.needsCodeInput = true;
      session.promptHint =
        'Mở link để đăng nhập trong trình duyệt; nếu trang đưa mã code thì dán vào ô bên dưới.';
    } else {
      session.state = 'waiting';
    }

    return this.toPublicState(session);
  }

  async submitLoginCode(providerId: CliProviderId, code: string): Promise<AiLoginState> {
    const session = this.sessions.get(providerId);
    if (!session) {
      return {
        providerId,
        state: 'error',
        authUrl: null,
        deviceCode: null,
        promptHint: null,
        needsCodeInput: false,
        expiresAt: null,
        error: 'Không có phiên đăng nhập nào đang hoạt động.',
      };
    }

    const sanitized = code.trim().replace(/[\r\n]/g, '');
    if (!sanitized || sanitized.length > 512) {
      return {
        ...this.toPublicState(session),
        error: 'Mã xác thực không hợp lệ.',
      };
    }

    await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, '-l', sanitized], {
      timeoutMs: 3_000,
    });
    await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Enter'], {
      timeoutMs: 3_000,
    });

    session.codeSubmitted = true;
    session.promptHint = 'Đã gửi mã xác thực, đang chờ CLI xác nhận...';
    return this.getLoginStatus(providerId);
  }

  async cancelLogin(providerId: CliProviderId): Promise<void> {
    const session = this.sessions.get(providerId);
    if (session) {
      await this.runner.exec('tmux', ['kill-session', '-t', session.sessionName], {
        timeoutMs: 3_000,
      });
      await fsp.rm(session.urlFile, { force: true }).catch(() => {});
      this.sessions.delete(providerId);
    }
  }

  async logout(providerId: CliProviderId): Promise<void> {
    await this.cancelLogin(providerId);
    const providerHome = this.getProviderHome(providerId);
    const env = this.getProviderEnv(providerId);

    if (providerId === 'cli-claude') {
      await this.runner.exec('claude', ['auth', 'logout'], { env, timeoutMs: 5_000 });
    } else if (providerId === 'cli-codex') {
      await this.runner.exec('codex', ['logout'], { env, timeoutMs: 5_000 });
    } else if (providerId === 'cli-agy') {
      this.agyProbeCache = null;
      // Exact OpenDocs agy tmux `/logout` flow before clearing HOME
      const hasTmux = await this.hasBinary('tmux');
      const hasAgy = await this.hasBinary('agy');
      if (hasTmux && hasAgy) {
        const sess = `sonara_agy_logout_${Date.now()}`;
        const envPrefix = `HOME=${shellQuote(providerHome)} BROWSER=/usr/bin/true NO_COLOR=1`;
        const started = await this.runner.exec(
          'tmux',
          [
            'new-session',
            '-d',
            '-x',
            '220',
            '-y',
            '50',
            '-s',
            sess,
            'sh',
            '-lc',
            `${envPrefix} exec agy`,
          ],
          { timeoutMs: 4_000 },
        );
        if (started.code === 0) {
          try {
            let logoutSent = false;
            const deadline = Date.now() + 8_000;
            while (Date.now() < deadline) {
              await new Promise((r) => setTimeout(r, 400));
              const cap = await this.runner.exec(
                'tmux',
                ['capture-pane', '-p', '-t', sess, '-S', '-60'],
                { timeoutMs: 2_500 },
              );
              if (cap.code !== 0) break;
              const text = stripTerminalOutput(cap.stdout);
              const lower = text.toLowerCase();
              if (lower.includes('select login method')) break;
              if (lower.includes('do you trust')) {
                await this.runner.exec('tmux', ['send-keys', '-t', sess, 'Enter'], {
                  timeoutMs: 2_000,
                });
                continue;
              }
              if (logoutSent && /[yY]\/[nN]/.test(text)) {
                await this.runner.exec('tmux', ['send-keys', '-t', sess, 'y', 'Enter'], {
                  timeoutMs: 2_000,
                });
                break;
              }
              if (!logoutSent && lower.includes('? for shortcuts')) {
                await this.runner.exec('tmux', ['send-keys', '-t', sess, '/logout', 'Enter'], {
                  timeoutMs: 2_000,
                });
                logoutSent = true;
              }
            }
          } finally {
            await this.runner.exec('tmux', ['kill-session', '-t', sess], { timeoutMs: 2_000 });
          }
        }
      }
    }

    // Clear persisted provider credential directory cleanly
    await fsp.rm(providerHome, { recursive: true, force: true }).catch(() => {});
  }

  async shutdown(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map((id) => this.cancelLogin(id)));
  }
}

function stripAnsiOrJson(stdout: string, stderr: string): string {
  return stripTerminalOutput(`${stdout}\n${stderr}`);
}
