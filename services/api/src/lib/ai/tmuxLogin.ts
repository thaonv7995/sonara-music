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
  lastWizardKeyAt: number;
}

interface CliMeta {
  id: CliProviderId;
  binary: string;
  displayName: string;
  description: string;
  models: string[];
  defaultModel: string;
}

const CLI_METADATA: Record<CliProviderId, CliMeta> = {
  'cli-agy': {
    id: 'cli-agy',
    binary: 'agy',
    displayName: 'Antigravity (agy)',
    description: 'Đăng nhập Google/Antigravity CLI trực tiếp trong UI ($0 phí API)',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    defaultModel: 'gemini-2.5-flash',
  },
  'cli-claude': {
    id: 'cli-claude',
    binary: 'claude',
    displayName: 'Claude Code',
    description: 'Đăng nhập tài khoản Claude Pro/Max qua OAuth ngay trong UI',
    models: ['claude-sonnet-4-5', 'claude-haiku-4-5'],
    defaultModel: 'claude-sonnet-4-5',
  },
  'cli-codex': {
    id: 'cli-codex',
    binary: 'codex',
    displayName: 'OpenAI Codex CLI',
    description: 'Đăng nhập ChatGPT Plus/Pro bằng Device Code (XXXX-XXXXX)',
    models: ['gpt-5-codex', 'o4-mini'],
    defaultModel: 'gpt-5-codex',
  },
};

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const DEVICE_CODE_RE = /\b([A-Z0-9]{4}-[A-Z0-9]{4,5})\b/;
const URL_RE = /https:\/\/[^\s"'<>)\]]+/g;

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function stripAnsi(raw: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional ANSI escape stripping for tmux capture
  return raw.replace(/\x1B\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '');
}

function pickBestAuthUrl(providerId: CliProviderId, urls: string[]): string | null {
  const cleaned = urls
    .map((u) => u.replace(/[.,;:]+$/, '').trim())
    .filter((u) => u.startsWith('https://'));
  if (cleaned.length === 0) return null;

  if (providerId === 'cli-agy') {
    return (
      cleaned.find((u) => u.includes('accounts.google.com') || u.includes('oauth')) ??
      cleaned[0] ??
      null
    );
  }
  if (providerId === 'cli-claude') {
    return (
      cleaned.find((u) => u.includes('claude.ai') || u.includes('anthropic.com')) ??
      cleaned[0] ??
      null
    );
  }
  return (
    cleaned.find((u) => u.includes('auth.openai.com') || u.includes('device')) ?? cleaned[0] ?? null
  );
}

/**
 * OpenDocs-inspired In-UI CLI Login Manager powered by tmux + persistent HOME per provider.
 * Supports `cli-agy` (browser shim + wizard auto-advance), `cli-claude` (OAuth URL + code paste),
 * and `cli-codex` (`codex login --device-auth` with `XXXX-XXXXX` device code).
 */
export class CliTmuxLoginManager {
  private readonly sessions = new Map<CliProviderId, ActiveLoginSession>();

  constructor(
    private readonly runner: CommandRunner,
    private readonly baseDataDir: string,
  ) {}

  getProviderHome(providerId: CliProviderId): string {
    return path.join(this.baseDataDir, providerId);
  }

  getProviderEnv(providerId: CliProviderId): NodeJS.ProcessEnv {
    const home = this.getProviderHome(providerId);
    return {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: path.join(home, '.config'),
      XDG_DATA_HOME: path.join(home, '.local', 'share'),
      XDG_CACHE_HOME: path.join(home, '.cache'),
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

    const shimScript = `#!/bin/sh\necho "$1" >> ${shellQuote(urlFile)}\nexit 0\n`;
    for (const bin of ['xdg-open', 'open', 'sensible-browser']) {
      const target = path.join(shimDir, bin);
      await fsp.writeFile(target, shimScript, { mode: 0o755 });
    }
    return { providerHome, shimDir, urlFile };
  }

  private async hasBinary(name: string): Promise<boolean> {
    const res = await this.runner.exec('which', [name], { timeoutMs: 3_000 });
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
        path.join(providerHome, '.config', 'agy', 'auth.json'),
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

  async probeProvider(providerId: CliProviderId): Promise<AiProviderStatus> {
    const meta = CLI_METADATA[providerId];
    const providerHome = this.getProviderHome(providerId);
    const installed = await this.hasBinary(meta.binary);
    const hasTmux = await this.hasBinary('tmux');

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
        detail: `Chưa cài đặt CLI \`${meta.binary}\` trong container/máy chủ`,
      };
    }

    const env = this.getProviderEnv(providerId);
    const verRes = await this.runner.exec(meta.binary, ['--version'], { env, timeoutMs: 4_000 });
    const version = verRes.code === 0 ? (verRes.stdout.trim().split('\n')[0] ?? null) : null;

    let authStatus: AiAuthStatus = 'LOGGED_OUT';
    let authEmail: string | null = null;
    let detail: string | null = null;

    const fileCheck = await this.checkPersistedAuthFiles(providerId, providerHome);
    if (fileCheck.loggedIn) {
      authStatus = 'LOGGED_IN';
      authEmail = fileCheck.email;
    } else if (providerId === 'cli-claude') {
      const statusRes = await this.runner.exec('claude', ['auth', 'status'], {
        env,
        timeoutMs: 5_000,
      });
      const text = stripAnsi(`${statusRes.stdout}\n${statusRes.stderr}`);
      if (
        statusRes.code === 0 &&
        /logged\s*in|authenticated/i.test(text) &&
        !/not\s+logged/i.test(text)
      ) {
        authStatus = 'LOGGED_IN';
        authEmail = text.match(EMAIL_RE)?.[0] ?? null;
      }
    } else if (providerId === 'cli-codex') {
      const statusRes = await this.runner.exec('codex', ['login', 'status'], {
        env,
        timeoutMs: 5_000,
      });
      const text = stripAnsi(`${statusRes.stdout}\n${statusRes.stderr}`);
      if (statusRes.code === 0 && /logged\s*in/i.test(text) && !/not\s+logged/i.test(text)) {
        authStatus = 'LOGGED_IN';
        authEmail = text.match(EMAIL_RE)?.[0] ?? null;
      }
    } else if (providerId === 'cli-agy') {
      const statusRes = await this.runner.exec('agy', ['auth', 'status'], {
        env,
        timeoutMs: 5_000,
      });
      const text = stripAnsi(`${statusRes.stdout}\n${statusRes.stderr}`);
      if (statusRes.code === 0 && /logged\s*in|authenticated|signed\s*in/i.test(text)) {
        authStatus = 'LOGGED_IN';
        authEmail = text.match(EMAIL_RE)?.[0] ?? null;
      }
    }

    if (!hasTmux) {
      detail = 'Thiếu tmux để chạy đăng nhập In-UI';
    } else if (authStatus === 'LOGGED_IN') {
      detail = authEmail ? `Đã kết nối (${authEmail})` : 'Đã đăng nhập phiên CLI bền vững';
    } else {
      detail = 'Sẵn sàng đăng nhập trực tiếp ngay trên giao diện';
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
      models: meta.models,
      defaultModel: meta.defaultModel,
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
        error: `CLI \`${meta.binary}\` chưa được cài đặt trên máy chủ.`,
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
      'cli-agy': 'agy',
      'cli-claude': 'claude auth login',
      'cli-codex': 'codex login --device-auth',
    };

    const envPrefix = [
      `HOME=${shellQuote(providerHome)}`,
      `XDG_CONFIG_HOME=${shellQuote(path.join(providerHome, '.config'))}`,
      `XDG_DATA_HOME=${shellQuote(path.join(providerHome, '.local', 'share'))}`,
      `BROWSER=${shellQuote(path.join(shimDir, 'xdg-open'))}`,
      `PATH=${shellQuote(`${shimDir}:${process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin'}`)}`,
      'NO_COLOR=1',
    ].join(' ');

    const shellCmd = `${envPrefix} ${commandByProvider[providerId]}`;
    const startRes = await this.runner.exec(
      'tmux',
      ['new-session', '-d', '-x', '160', '-y', '48', '-s', sessionName, 'sh', '-lc', shellCmd],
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
          ? 'Đang lấy mã Device Code từ OpenAI...'
          : 'Đang mở luồng đăng nhập OAuth...',
      needsCodeInput: providerId === 'cli-claude',
      error: null,
      startedAt: now,
      expiresAt: now + LOGIN_TTL_MS,
      lastWizardKeyAt: 0,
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
      session.error = 'Phiên đăng nhập đã hết hạn sau 5 phút. Vui lòng thử lại.';
      await this.runner.exec('tmux', ['kill-session', '-t', session.sessionName], {
        timeoutMs: 3_000,
      });
      this.sessions.delete(providerId);
      return this.toPublicState(session);
    }

    const captureRes = await this.runner.exec(
      'tmux',
      ['capture-pane', '-p', '-t', session.sessionName, '-S', '-120'],
      { timeoutMs: 4_000 },
    );
    const paneText = stripAnsi(captureRes.stdout);

    // Collect URLs from both browser-shim file and tmux pane output
    const foundUrls: string[] = [];
    if (fs.existsSync(session.urlFile)) {
      const fileUrls = (await fsp.readFile(session.urlFile, 'utf8').catch(() => ''))
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      foundUrls.push(...fileUrls);
    }
    const paneMatches = paneText.match(URL_RE);
    if (paneMatches) foundUrls.push(...paneMatches);

    const bestUrl = pickBestAuthUrl(providerId, foundUrls);
    if (bestUrl) {
      session.authUrl = bestUrl;
    }

    // Auto-advance first-run interactive wizard prompts for Antigravity (agy)
    if (
      providerId === 'cli-agy' &&
      !session.authUrl &&
      Date.now() - session.lastWizardKeyAt > 1_200 &&
      /(color\s*scheme|theme|terms\s+of\s+service|trust\s+this\s+folder|sign\s+in\s+with\s+google|choose\s+login)/i.test(
        paneText,
      )
    ) {
      session.lastWizardKeyAt = Date.now();
      await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Enter'], {
        timeoutMs: 3_000,
      });
    }

    // Parse Codex device code (`XXXX-XXXXX`)
    if (providerId === 'cli-codex') {
      const codeMatch = paneText.match(DEVICE_CODE_RE);
      if (codeMatch?.[1]) {
        session.deviceCode = codeMatch[1];
      }
    }

    // Check completion via persisted auth files or clear pane success banner
    const fileAuth = await this.checkPersistedAuthFiles(providerId, session.providerHome);
    const paneSuccess =
      /(successfully\s+logged\s+in|authentication\s+successful|login\s+successful|logged\s+in\s+as\s+)/i.test(
        paneText,
      );

    if (fileAuth.loggedIn || paneSuccess) {
      session.state = 'done';
      session.promptHint = fileAuth.email
        ? `Đăng nhập thành công (${fileAuth.email})`
        : 'Đăng nhập thành công!';
      session.needsCodeInput = false;
      await this.runner.exec('tmux', ['kill-session', '-t', session.sessionName], {
        timeoutMs: 3_000,
      });
      this.sessions.delete(providerId);
      return this.toPublicState(session);
    }

    // Detect explicit failure / exited tmux pane without auth
    if (captureRes.code !== 0) {
      const probe = await this.probeProvider(providerId);
      if (probe.authStatus === 'LOGGED_IN') {
        session.state = 'done';
        session.promptHint = probe.authEmail
          ? `Đăng nhập thành công (${probe.authEmail})`
          : 'Đăng nhập thành công!';
        this.sessions.delete(providerId);
        return this.toPublicState(session);
      }
      session.state = 'error';
      session.error = 'Phiên CLI đã đóng trước khi hoàn tất đăng nhập.';
      this.sessions.delete(providerId);
      return this.toPublicState(session);
    }

    // Derive active UI phase
    if (providerId === 'cli-codex' && (session.deviceCode || session.authUrl)) {
      session.state = 'device';
      session.needsCodeInput = false;
      session.promptHint = 'Mở link bên dưới và nhập mã Device Code để xác nhận đăng nhập.';
    } else if (
      session.authUrl &&
      (providerId === 'cli-claude' || /(paste|enter).{0,24}(code|token)/i.test(paneText))
    ) {
      session.state = 'code';
      session.needsCodeInput = true;
      session.promptHint = 'Mở link OAuth, đăng nhập rồi dán mã xác thực vào ô bên dưới.';
    } else if (session.authUrl) {
      session.state = 'url';
      session.needsCodeInput = true;
      session.promptHint = 'Mở link Google/OAuth để hoàn tất đăng nhập (hoặc dán mã nếu được hỏi).';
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
    await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, '-l', sanitized], {
      timeoutMs: 3_000,
    });
    await this.runner.exec('tmux', ['send-keys', '-t', session.sessionName, 'Enter'], {
      timeoutMs: 3_000,
    });

    session.promptHint = 'Đã gửi mã xác thực, đang chờ CLI xác nhận...';
    return this.getLoginStatus(providerId);
  }

  async cancelLogin(providerId: CliProviderId): Promise<void> {
    const session = this.sessions.get(providerId);
    if (session) {
      await this.runner.exec('tmux', ['kill-session', '-t', session.sessionName], {
        timeoutMs: 3_000,
      });
      this.sessions.delete(providerId);
    }
  }

  async logout(providerId: CliProviderId): Promise<void> {
    await this.cancelLogin(providerId);
    const providerHome = this.getProviderHome(providerId);
    const env = this.getProviderEnv(providerId);

    if (providerId === 'cli-claude') {
      await this.runner.exec('claude', ['auth', 'logout'], { env, timeoutMs: 4_000 });
    } else if (providerId === 'cli-codex') {
      await this.runner.exec('codex', ['logout'], { env, timeoutMs: 4_000 });
    } else if (providerId === 'cli-agy') {
      await this.runner.exec('agy', ['auth', 'logout'], { env, timeoutMs: 4_000 });
    }

    // Clear persisted provider credential directory cleanly
    await fsp.rm(providerHome, { recursive: true, force: true }).catch(() => {});
  }

  async shutdown(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map((id) => this.cancelLogin(id)));
  }
}
