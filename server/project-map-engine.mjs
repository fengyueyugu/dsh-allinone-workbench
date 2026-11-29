#!/usr/bin/env node
/**
 * Project Mapping & Official CLI Auth Engine (Zero API Proxy, Local-Only)
 *
 * Manages 1:1 / user-selected mappings between DeepSeek Harness workspaces and
 * official third-party CLIs (Antigravity, Codex, Kiro), plus official CLI login
 * detection and browser-login launch helpers.
 *
 * Persistent state: ~/.harness/state/project-map.json
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { AUGMENTED_PATH, getOmlxApiKey, resolveOmlxBase } from './quota-engine.mjs';

const execFileAsync = promisify(execFile);
const HOME = os.homedir();
const STATE_DIR = path.join(HOME, '.harness', 'state');
const PROJECT_MAP_PATH = path.join(STATE_DIR, 'project-map.json');
const DSH_WORKSPACE_PATH = path.join(HOME, '.dsh', 'storages', 'workspace.json');
const DSH_CREDENTIALS_PATH = path.join(HOME, '.dsh', '.credentials.yaml');
const OMLX_SETTINGS_PATH = path.join(HOME, '.omlx', 'settings.json');
const CLAUDE_SETTINGS_PATH = path.join(HOME, '.claude', 'settings.json');
const OPENCODE_CONFIG_PATH = path.join(HOME, '.config', 'opencode', 'opencode.json');
const OPENCODE_AUTH_PATH = path.join(HOME, '.local', 'share', 'opencode', 'auth.json');
const GEMINI_PROJECTS_PATH = path.join(HOME, '.gemini', 'projects.json');
const CODEX_CONFIG_PATH = path.join(HOME, '.codex', 'config.toml');
const OMLX_BASE = resolveOmlxBase();
const AUTH_AUGMENTED_PATH = AUGMENTED_PATH;

function findCliBin(name, fallbacks = []) {
  for (const cand of fallbacks) {
    if (cand && fs.existsSync(cand)) return cand;
  }
  for (const dir of AUTH_AUGMENTED_PATH.split(':')) {
    if (!dir) continue;
    const p = path.join(dir, name);
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return p;
    } catch {}
  }
  return name;
}

export const CLI_BINS = {
  antigravity: findCliBin('agy', [path.join(HOME, '.gemini', 'bin', 'agy'), path.join(HOME, '.local', 'bin', 'agy')]),
  codex: findCliBin('codex', ['/Applications/Codex.app/Contents/Resources/codex']),
  kiro: findCliBin('kiro-cli', [path.join(HOME, '.local', 'bin', 'kiro-cli')]),
  claude: findCliBin('claude', [path.join(HOME, '.local', 'bin', 'claude')]),
  workbuddy: findCliBin('codebuddy', [path.join(HOME, '.local', 'bin', 'codebuddy')]),
  opencode: findCliBin('opencode', [path.join(HOME, '.local', 'bin', 'opencode')]),
  devin: findCliBin('devin', [path.join(HOME, '.local', 'bin', 'devin')]),
  omlx: findCliBin('omlx', [path.join(HOME, '.local', 'bin', 'omlx')]),
};

export const ENGINE_AUTH_ORDER = [
  'deepseek-apikey',
  'deepseek-account',
  'omlx',
  'antigravity',
  'codex',
  'kiro',
  'claude',
  'workbuddy',
  'opencode',
  'devin',
];

export const CLI_META = {
  'deepseek-apikey': {
    key: 'deepseek-apikey',
    providerId: 'deepseek-official',
    displayName: 'DeepSeek · API Key 模式',
    authType: 'api-key',
    supportsBrowserLogin: false,
    supportsApiKey: true,
    apiKeyLabel: 'DEEPSEEK_API_KEY',
    apiKeyPlaceholder: '输入 DeepSeek 官方 API Key（sk-...）',
    apiKeyTargetPath: '~/.dsh/.credentials.yaml',
    apiKeyHelpUrl: 'https://platform.deepseek.com/api_keys',
    officialLoginCmd: 'open https://platform.deepseek.com/api_keys',
    officialLoginSummary: '使用 DeepSeek 官方 API Key 鉴权，保存后直接写入 ~/.dsh/.credentials.yaml（DSH 每次请求自动热读取，无需重启）。',
  },
  'deepseek-account': {
    key: 'deepseek-account',
    providerId: 'deepseek-account',
    displayName: 'DeepSeek · 账号模式',
    authType: 'oauth',
    supportsBrowserLogin: true,
    supportsApiKey: false,
    officialLoginCmd: 'open https://platform.deepseek.com',
    officialLoginSummary: '点击「一键浏览器登录」拉起 DeepSeek Harness 官方账号浏览器 OAuth 授权，登录态持久化保存至 ~/.dsh/.credentials.yaml。',
  },
  omlx: {
    key: 'omlx',
    providerId: 'omlx-local',
    displayName: 'oMLX 本地算力 (Apple Silicon)',
    authType: 'local-api-key',
    supportsBrowserLogin: false,
    supportsApiKey: true,
    apiKeyLabel: 'oMLX 本地 API Key（可选）',
    apiKeyPlaceholder: '留空或清空即本机免密访问；如需鉴权请输入自定义 Key',
    apiKeyTargetPath: '~/.omlx/settings.json',
    apiKeyHelpUrl: 'http://127.0.0.1:8001',
    officialLoginCmd: `${CLI_BINS.omlx} serve`,
    officialLoginSummary: '本机 127.0.0.1:8001 Apple Silicon 本地推理服务，支持免密访问或配置本地 API Key。',
  },
  antigravity: {
    key: 'antigravity',
    providerId: 'antigravity-cli',
    displayName: 'Antigravity (CLI)',
    authType: 'oauth',
    supportsBrowserLogin: true,
    supportsApiKey: false,
    officialLoginCmd: `${CLI_BINS.antigravity}`,
    officialLoginSummary: '点击「一键浏览器登录」打开 Antigravity 官方客户端或终端 `agy`，按 Google 网页 OAuth 完成登录并持久保持登录态。',
  },
  codex: {
    key: 'codex',
    providerId: 'codex-cli',
    displayName: 'Codex (CLI)',
    authType: 'oauth-or-apikey',
    supportsBrowserLogin: true,
    supportsApiKey: true,
    apiKeyLabel: 'OpenAI API Key（可选，替代 ChatGPT OAuth）',
    apiKeyPlaceholder: '输入 OpenAI API Key（sk-...），通过 codex login --with-api-key 安全写入',
    apiKeyTargetPath: 'codex login --with-api-key',
    apiKeyHelpUrl: 'https://platform.openai.com/api-keys',
    officialLoginCmd: 'codex login',
    officialLoginSummary: '点击「一键浏览器登录」运行 `codex login` 自动打开浏览器完成 ChatGPT / OpenAI OAuth 登录，或直接配置 OpenAI API Key。',
  },
  kiro: {
    key: 'kiro',
    providerId: 'kiro-cli',
    displayName: 'Kiro (CLI)',
    authType: 'oauth',
    supportsBrowserLogin: true,
    supportsApiKey: false,
    officialLoginCmd: `${CLI_BINS.kiro} login`,
    officialLoginSummary: '点击「一键浏览器登录」运行 `kiro-cli login`，自动打开浏览器完成 Google / GitHub / AWS Builder ID OAuth 登录并持久化。',
  },
  claude: {
    key: 'claude',
    providerId: 'claude-cli',
    displayName: 'Claude Code',
    authType: 'oauth-or-apikey',
    supportsBrowserLogin: true,
    supportsApiKey: true,
    supportsBaseUrl: true,
    apiKeyLabel: 'ANTHROPIC_API_KEY',
    apiKeyPlaceholder: '输入 Anthropic API Key（sk-ant-...）',
    baseUrlPlaceholder: '可选 Base URL（默认留空使用官方 https://api.anthropic.com）',
    apiKeyTargetPath: '~/.claude/settings.json',
    apiKeyHelpUrl: 'https://console.anthropic.com/settings/keys',
    officialLoginCmd: 'claude auth login',
    officialLoginSummary: '点击「一键浏览器登录」运行 `claude auth login` 自动打开浏览器完成 Anthropic OAuth 并持久化至 Keychain，或配置 ANTHROPIC_API_KEY。',
  },
  workbuddy: {
    key: 'workbuddy',
    providerId: 'workbuddy-cli',
    displayName: 'WorkBuddy / CodeBuddy',
    authType: 'oauth',
    supportsBrowserLogin: true,
    supportsApiKey: false,
    officialLoginCmd: `${CLI_BINS.workbuddy}`,
    officialLoginSummary: '点击「一键浏览器登录」打开 WorkBuddy 客户端或终端 `codebuddy`，完成腾讯官方扫码 / 网页登录并持久化本地会话。',
  },
  opencode: {
    key: 'opencode',
    providerId: 'opencode-cli',
    displayName: 'OpenCode',
    authType: 'oauth-or-apikey',
    supportsBrowserLogin: true,
    supportsApiKey: true,
    supportsProviderSelect: true,
    apiKeyProviders: [
      { id: 'deepseek', label: 'DeepSeek' },
      { id: 'openai', label: 'OpenAI' },
      { id: 'anthropic', label: 'Anthropic' },
      { id: 'google', label: 'Google Gemini' },
      { id: 'openrouter', label: 'OpenRouter' },
    ],
    apiKeyLabel: 'Provider API Key',
    apiKeyPlaceholder: '输入所选 Provider 的 API Key',
    apiKeyTargetPath: '~/.local/share/opencode/auth.json',
    officialLoginCmd: `${CLI_BINS.opencode} auth login`,
    officialLoginSummary: '点击「一键浏览器登录」运行 `opencode auth login` 走官方 Provider 登录，或直接配置常用 Provider API Key。',
  },
  devin: {
    key: 'devin',
    providerId: 'devin-cli',
    displayName: 'Devin (CLI)',
    authType: 'oauth',
    supportsBrowserLogin: true,
    supportsApiKey: false,
    officialLoginCmd: `${CLI_BINS.devin} auth login`,
    officialLoginSummary: '点击「一键浏览器登录」运行 `devin auth login`，自动打开 app.devin.ai 浏览器授权并持久化至 ~/.local/share/devin/credentials.toml。',
  },
};

function ensureStateDir() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
}

export function normalizeDirPath(dirPath) {
  if (!dirPath || typeof dirPath !== 'string') return '';
  const trimmed = dirPath.trim();
  if (!trimmed) return '';
  const expanded = trimmed.startsWith('~/') ? path.join(HOME, trimmed.slice(2)) : trimmed;
  let resolved = path.resolve(expanded);
  try {
    resolved = fs.realpathSync(resolved);
  } catch {
    // Directory may not exist yet; keep resolved path.
  }
  return resolved.length > 1 ? resolved.replace(/\/+$/, '') : resolved;
}

export function loadProjectMapFile() {
  try {
    if (fs.existsSync(PROJECT_MAP_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(PROJECT_MAP_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object' && parsed.mappings && typeof parsed.mappings === 'object') {
        return parsed;
      }
    }
  } catch {
    // Fall through to clean state.
  }
  return { version: 1, mappings: {} };
}

function writeProjectMapFile(state) {
  ensureStateDir();
  const tmp = `${PROJECT_MAP_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, PROJECT_MAP_PATH);
}

export function listDshWorkspaces() {
  try {
    if (!fs.existsSync(DSH_WORKSPACE_PATH)) return [];
    const data = JSON.parse(fs.readFileSync(DSH_WORKSPACE_PATH, 'utf8'));
    const table = data?.tables?.workspaces || {};
    const order = Array.isArray(data?.global?.workspaceIds) ? data.global.workspaceIds : Object.keys(table);
    const seen = new Set();
    const out = [];
    for (const id of [...order, ...Object.keys(table)]) {
      if (seen.has(id)) continue;
      seen.add(id);
      const ws = table[id];
      if (!ws || !ws.path) continue;
      const normalizedPath = normalizeDirPath(ws.path);
      out.push({
        id,
        path: ws.path,
        normalizedPath,
        title: ws.title || path.basename(normalizedPath) || normalizedPath,
        sessionCount: Array.isArray(ws.sessionIds) ? ws.sessionIds.length : 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function lookupDshWorkspaceMeta(cwd) {
  const norm = normalizeDirPath(cwd);
  const workspaces = listDshWorkspaces();
  const exact = workspaces.find((w) => w.normalizedPath === norm);
  if (exact) return exact;
  // Fallback: check if cwd is inside a known DSH workspace
  const parent = workspaces
    .filter((w) => norm.startsWith(`${w.normalizedPath}/`))
    .sort((a, b) => b.normalizedPath.length - a.normalizedPath.length)[0];
  if (parent) {
    return {
      id: parent.id,
      path: norm,
      normalizedPath: norm,
      title: path.basename(norm) || parent.title,
      parentWorkspace: parent.title,
    };
  }
  return {
    id: null,
    path: norm,
    normalizedPath: norm,
    title: path.basename(norm) || norm,
  };
}

const discoveryCache = new Map();
const DISCOVERY_TTL_MS = 45_000;

async function discoverAntigravityProjects() {
  const byPath = new Map();

  // 1. ~/.gemini/projects.json
  try {
    if (fs.existsSync(GEMINI_PROJECTS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(GEMINI_PROJECTS_PATH, 'utf8'));
      const projects = parsed?.projects || {};
      for (const [rawPath, name] of Object.entries(projects)) {
        const norm = normalizeDirPath(rawPath);
        if (!norm || norm === '/' || norm === HOME) continue;
        byPath.set(norm, {
          id: norm,
          name: String(name || path.basename(norm)),
          path: norm,
          normalizedPath: norm,
          source: 'gemini-projects.json',
          exists: fs.existsSync(norm),
        });
      }
    }
  } catch {}

  // 2. SQLite conversation_summaries.db (antigravity + antigravity-cli), read-only
  const dbs = [
    path.join(HOME, '.gemini', 'antigravity', 'conversation_summaries.db'),
    path.join(HOME, '.gemini', 'antigravity-cli', 'conversation_summaries.db'),
  ];
  for (const dbPath of dbs) {
    if (!fs.existsSync(dbPath)) continue;
    try {
      const { stdout } = await execFileAsync(
        '/usr/bin/sqlite3',
        ['-readonly', '-json', dbPath, "SELECT DISTINCT workspace_uris, project_id FROM conversation_summaries WHERE workspace_uris IS NOT NULL AND workspace_uris != '' LIMIT 100;"],
        { timeout: 3000 }
      );
      const rows = JSON.parse(stdout || '[]');
      for (const row of rows) {
        let uris = [];
        try {
          uris = JSON.parse(row.workspace_uris || '[]');
        } catch {
          if (typeof row.workspace_uris === 'string') uris = [row.workspace_uris];
        }
        for (const uri of uris) {
          if (typeof uri !== 'string') continue;
          const raw = uri.startsWith('file://') ? decodeURIComponent(uri.slice('file://'.length)) : uri;
          const norm = normalizeDirPath(raw);
          if (!norm || norm === '/' || norm === HOME) continue;
          const prev = byPath.get(norm);
          const projId = row.project_id && row.project_id !== 'outside-of-project' ? row.project_id : undefined;
          if (!prev) {
            byPath.set(norm, {
              id: norm,
              name: path.basename(norm),
              path: norm,
              normalizedPath: norm,
              source: 'antigravity-history',
              agyProjectId: projId,
              exists: fs.existsSync(norm),
            });
          } else if (projId && !prev.agyProjectId) {
            prev.agyProjectId = projId;
          }
        }
      }
    } catch {
      // Non-fatal if sqlite3 locked or unavailable.
    }
  }

  return [...byPath.values()].filter((p) => p.exists);
}

function discoverCodexProjects() {
  const byPath = new Map();
  try {
    if (!fs.existsSync(CODEX_CONFIG_PATH)) return [];
    const text = fs.readFileSync(CODEX_CONFIG_PATH, 'utf8');
    const re = /^\[projects\."([^"]+)"\]/gm;
    let match;
    while ((match = re.exec(text)) !== null) {
      const rawPath = match[1];
      if (
        rawPath === HOME ||
        rawPath === path.join(HOME, 'Downloads') ||
        rawPath.includes('/.codex/') ||
        rawPath.includes('/Library/Application Support/') ||
        rawPath.startsWith('/Applications/')
      ) {
        continue;
      }
      const norm = normalizeDirPath(rawPath);
      if (!norm || !fs.existsSync(norm)) continue;
      if (!byPath.has(norm)) {
        byPath.set(norm, {
          id: norm,
          name: path.basename(norm),
          path: norm,
          normalizedPath: norm,
          source: 'codex-config.toml',
          exists: true,
        });
      }
    }
  } catch {}
  return [...byPath.values()];
}

function discoverKiroProjects() {
  const byPath = new Map();
  const sessionsRoot = path.join(HOME, '.kiro', 'sessions');
  try {
    if (!fs.existsSync(sessionsRoot)) return [];
    const subdirs = fs.readdirSync(sessionsRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const dir of subdirs) {
      const subPath = path.join(sessionsRoot, dir.name);
      let files = [];
      try {
        files = fs.readdirSync(subPath).filter((f) => f.endsWith('.json')).slice(0, 200);
      } catch {
        continue;
      }
      for (const file of files) {
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(subPath, file), 'utf8'));
          const rawPath = parsed?.cwd || parsed?.workingDirectory || parsed?.workspacePath;
          if (typeof rawPath !== 'string' || !rawPath.startsWith('/') || rawPath === '/' || rawPath === HOME) continue;
          const norm = normalizeDirPath(rawPath);
          if (!norm || !fs.existsSync(norm) || byPath.has(norm)) continue;
          byPath.set(norm, {
            id: norm,
            name: path.basename(norm),
            path: norm,
            normalizedPath: norm,
            source: 'kiro-sessions',
            exists: true,
          });
        } catch {}
      }
    }
  } catch {}
  return [...byPath.values()];
}

export async function discoverThirdPartyProjects(cliKey, force = false) {
  const cached = discoveryCache.get(cliKey);
  if (!force && cached && Date.now() - cached.at < DISCOVERY_TTL_MS) {
    return cached.items;
  }
  let items = [];
  if (cliKey === 'antigravity') items = await discoverAntigravityProjects();
  else if (cliKey === 'codex') items = discoverCodexProjects();
  else if (cliKey === 'kiro') items = await discoverKiroProjects();
  discoveryCache.set(cliKey, { at: Date.now(), items });
  return items;
}

function tokenizeName(str) {
  return String(str || '')
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fa5]+/)
    .filter(Boolean);
}

export function scoreProjectSimilarity(dshTitle, dshPath, candidate) {
  const normDsh = normalizeDirPath(dshPath);
  const normCand = normalizeDirPath(candidate.path);
  if (normDsh && normCand && normDsh === normCand) return 100;

  const t1 = String(dshTitle || path.basename(normDsh)).trim().toLowerCase();
  const base1 = path.basename(normDsh).trim().toLowerCase();
  const cName = String(candidate.name || '').trim().toLowerCase();
  const cBase = path.basename(normCand).trim().toLowerCase();

  if ((t1 && (t1 === cName || t1 === cBase)) || (base1 && (base1 === cName || base1 === cBase))) {
    return 95;
  }

  let score = 0;
  const targets = [t1, base1].filter(Boolean);
  const cands = [cName, cBase].filter(Boolean);
  for (const a of targets) {
    for (const b of cands) {
      if (a.startsWith(b) || b.startsWith(a)) score = Math.max(score, 82);
      else if (a.includes(b) || b.includes(a)) score = Math.max(score, 72);
    }
  }

  const tokA = new Set(tokenizeName(t1 || base1));
  const tokB = new Set(tokenizeName(cName || cBase));
  if (tokA.size > 0 && tokB.size > 0) {
    let overlap = 0;
    for (const tok of tokA) if (tokB.has(tok)) overlap++;
    if (overlap > 0) {
      const ratio = overlap / Math.max(tokA.size, tokB.size);
      score = Math.max(score, Math.round(45 + ratio * 35));
    }
  }

  if (path.dirname(normDsh) === path.dirname(normCand)) {
    score = Math.min(90, score + 8);
  }
  return score;
}

function registerGeminiProjectJson(targetPath, targetName) {
  try {
    let data = { projects: {} };
    if (fs.existsSync(GEMINI_PROJECTS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(GEMINI_PROJECTS_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') data = parsed;
      if (!data.projects || typeof data.projects !== 'object') data.projects = {};
    }
    const norm = normalizeDirPath(targetPath);
    if (!data.projects[norm]) {
      data.projects[norm] = targetName || path.basename(norm);
      fs.mkdirSync(path.dirname(GEMINI_PROJECTS_PATH), { recursive: true });
      fs.writeFileSync(GEMINI_PROJECTS_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');
    }
  } catch {
    // Non-fatal
  }
}

export function saveProjectMapping({
  dshPath,
  dshTitle,
  cliKey,
  mode = 'mapped',
  targetPath,
  targetName,
  agyProjectId,
  persist = true,
}) {
  const normDsh = normalizeDirPath(dshPath);
  const normTarget = normalizeDirPath(targetPath || normDsh);
  const finalTitle = dshTitle || lookupDshWorkspaceMeta(normDsh).title;
  const finalTargetName = (targetName || path.basename(normTarget) || finalTitle).trim();

  if (mode === 'created' && normTarget && !fs.existsSync(normTarget)) {
    fs.mkdirSync(normTarget, { recursive: true });
  }
  if (cliKey === 'antigravity' && normTarget) {
    registerGeminiProjectJson(normTarget, finalTargetName);
    discoveryCache.delete('antigravity');
  }

  const mapping = {
    mode,
    targetPath: normTarget,
    targetName: finalTargetName,
    ...(agyProjectId ? { agyProjectId } : {}),
    updatedAt: new Date().toISOString(),
  };

  if (persist) {
    const state = loadProjectMapFile();
    if (!state.mappings[normDsh]) {
      state.mappings[normDsh] = { dshTitle: finalTitle };
    }
    state.mappings[normDsh].dshTitle = finalTitle;
    state.mappings[normDsh][cliKey] = mapping;
    writeProjectMapFile(state);
  }

  return mapping;
}

export function deleteProjectMapping({ dshPath, cliKey }) {
  const normDsh = normalizeDirPath(dshPath);
  const state = loadProjectMapFile();
  if (state.mappings[normDsh]) {
    if (cliKey) {
      delete state.mappings[normDsh][cliKey];
      const remainingKeys = Object.keys(state.mappings[normDsh]).filter((k) => k !== 'dshTitle');
      if (remainingKeys.length === 0) delete state.mappings[normDsh];
    } else {
      delete state.mappings[normDsh];
    }
    writeProjectMapFile(state);
  }
  return { ok: true };
}

/**
 * Resolves mapping for (dshPath, cliKey):
 * 1. Returns saved mapping if present.
 * 2. Auto-maps if an exact path or exact same project name exists on the target CLI.
 * 3. Otherwise returns status='needs-user' with ranked candidates for interactive popup.
 */
export async function resolveProjectMappingLocal({ dshPath, dshTitle, cliKey, forceDiscover = false }) {
  const normDsh = normalizeDirPath(dshPath);
  const wsMeta = lookupDshWorkspaceMeta(normDsh);
  const title = dshTitle || wsMeta.title;

  const state = loadProjectMapFile();
  const saved = state.mappings[normDsh]?.[cliKey];
  if (saved && saved.targetPath) {
    return {
      status: 'resolved',
      source: 'saved',
      dshPath: normDsh,
      dshTitle: title,
      cliKey,
      mapping: saved,
    };
  }

  const discovered = await discoverThirdPartyProjects(cliKey, forceDiscover);
  const ranked = discovered
    .map((c) => ({ ...c, score: scoreProjectSimilarity(title, normDsh, c) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const best = ranked[0];
  if (best && best.score >= 95) {
    const autoMode = best.score === 100 ? 'auto-path' : 'auto-name';
    const mapping = saveProjectMapping({
      dshPath: normDsh,
      dshTitle: title,
      cliKey,
      mode: autoMode,
      targetPath: best.normalizedPath,
      targetName: best.name,
      agyProjectId: best.agyProjectId,
      persist: true,
    });
    return {
      status: 'resolved',
      source: autoMode,
      dshPath: normDsh,
      dshTitle: title,
      cliKey,
      mapping,
    };
  }

  return {
    status: 'needs-user',
    dshPath: normDsh,
    dshTitle: title,
    cliKey,
    cliDisplayName: CLI_META[cliKey]?.displayName || cliKey,
    candidates: ranked,
  };
}

/**
 * Zero-friction auto-resolution per user specification:
 *   1. Already saved -> return saved mapping.
 *   2. Exact local directory match or exact same project name -> auto-select & persist.
 *   3. No exact match -> automatically create a same-name project bound to the exact same local directory.
 */
export async function resolveProjectMappingAuto({ dshPath, dshTitle, cliKey, forceDiscover = false }) {
  const local = await resolveProjectMappingLocal({ dshPath, dshTitle, cliKey, forceDiscover });
  if (local.status === 'resolved') return local;

  const created = saveProjectMapping({
    dshPath: local.dshPath,
    dshTitle: local.dshTitle,
    cliKey,
    mode: 'auto-created',
    targetPath: local.dshPath,
    targetName: local.dshTitle,
    persist: true,
  });

  return {
    status: 'resolved',
    source: 'auto-created',
    dshPath: local.dshPath,
    dshTitle: local.dshTitle,
    cliKey,
    mapping: created,
  };
}

export async function autoAlignAllWorkspaces() {
  const workspaces = listDshWorkspaces();
  const cliKeys = ['antigravity', 'codex', 'kiro'];
  let alignedCount = 0;
  for (const ws of workspaces) {
    for (const cliKey of cliKeys) {
      await resolveProjectMappingAuto({
        dshPath: ws.normalizedPath,
        dshTitle: ws.title,
        cliKey,
      });
      alignedCount++;
    }
  }
  return { ok: true, alignedCount, snapshot: await getFullProjectMapSnapshot() };
}

export async function getFullProjectMapSnapshot() {
  const dshWorkspaces = listDshWorkspaces();
  const [antigravity, codex, kiro] = await Promise.all([
    discoverThirdPartyProjects('antigravity', false),
    discoverThirdPartyProjects('codex', false),
    discoverThirdPartyProjects('kiro', false),
  ]);
  const thirdParty = { antigravity, codex, kiro };

  // Ensure every DSH workspace has an automatic exact-match or same-name same-dir mapping ready
  const state = loadProjectMapFile();
  let mutated = false;
  for (const ws of dshWorkspaces) {
    if (!state.mappings[ws.normalizedPath]) {
      state.mappings[ws.normalizedPath] = { dshTitle: ws.title };
    }
    for (const cliKey of ['antigravity', 'codex', 'kiro']) {
      if (state.mappings[ws.normalizedPath][cliKey]?.targetPath) continue;
      const list = thirdParty[cliKey] || [];
      const exactPath = list.find((c) => c.normalizedPath === ws.normalizedPath);
      const exactName = !exactPath
        ? list.find((c) => String(c.name || '').toLowerCase() === String(ws.title || '').toLowerCase())
        : null;
      const match = exactPath || exactName;
      if (match) {
        state.mappings[ws.normalizedPath][cliKey] = {
          mode: exactPath ? 'auto-path' : 'auto-name',
          targetPath: match.normalizedPath,
          targetName: match.name,
          ...(match.agyProjectId ? { agyProjectId: match.agyProjectId } : {}),
          updatedAt: new Date().toISOString(),
        };
      } else {
        if (cliKey === 'antigravity') registerGeminiProjectJson(ws.normalizedPath, ws.title);
        state.mappings[ws.normalizedPath][cliKey] = {
          mode: 'auto-created',
          targetPath: ws.normalizedPath,
          targetName: ws.title,
          updatedAt: new Date().toISOString(),
        };
      }
      mutated = true;
    }
  }
  if (mutated) writeProjectMapFile(state);

  return {
    updatedAt: new Date().toISOString(),
    statePath: PROJECT_MAP_PATH,
    dshWorkspaces,
    mappings: state.mappings,
    thirdParty,
  };
}

// ============================================================================
// All-10-Engine Auth Status, Official Browser Login & API Key Config (Zero Proxy)
// ============================================================================
const authCache = new Map();
const authInFlight = new Map();
const AUTH_TTL_MS = 5 * 60_000;

function redactAccountLabel(raw) {
  const clean = String(raw || '').replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '').trim();
  return clean.split('\n')[0].slice(0, 120);
}

export function maskSecret(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.length <= 6) return '***';
  if (s.length <= 10) return `${s.slice(0, 2)}***${s.slice(-2)}`;
  const prefixLen = s.startsWith('sk-ant-') ? 7 : s.startsWith('sk-') ? 3 : 4;
  return `${s.slice(0, prefixLen)}***${s.slice(-4)}`;
}

function unquoteYamlScalar(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function formatYamlScalar(val) {
  const s = String(val || '').trim();
  if (!s) return '""';
  if (/^[A-Za-z0-9_.-]+$/.test(s)) return s;
  return JSON.stringify(s);
}

export function readDshCredentialsMeta() {
  const out = {
    exists: false,
    hasDeepSeekApiKey: false,
    maskedDeepSeekApiKey: null,
    apiKeySource: null,
    hasDeepSeekAccountToken: false,
    accountIssuer: null,
  };
  try {
    if (fs.existsSync(DSH_CREDENTIALS_PATH)) {
      out.exists = true;
      const lines = fs.readFileSync(DSH_CREDENTIALS_PATH, 'utf8').split('\n');
      let section = null;
      let recordKey = null;
      for (const line of lines) {
        if (!line.trim() || line.trim().startsWith('#')) continue;
        if (/^[a-zA-Z0-9_-]+:/.test(line)) {
          section = line.split(':')[0].trim();
          recordKey = null;
          continue;
        }
        if (section === 'refs') {
          const m = line.match(/^\s{2}DEEPSEEK_API_KEY:\s*(.*)$/);
          if (m) {
            const val = unquoteYamlScalar(m[1]);
            if (val) {
              out.hasDeepSeekApiKey = true;
              out.maskedDeepSeekApiKey = maskSecret(val);
              out.apiKeySource = '~/.dsh/.credentials.yaml';
            }
          }
        } else if (section === 'records') {
          const rm = line.match(/^\s{2}([^:\s]+):\s*$/);
          if (rm) {
            recordKey = rm[1];
            continue;
          }
          if (recordKey === 'deepseek-account-platform/default') {
            const tm = line.match(/^\s{6}token:\s*(.*)$/);
            if (tm && unquoteYamlScalar(tm[1])) out.hasDeepSeekAccountToken = true;
            const im = line.match(/^\s{6}issuer:\s*(.*)$/);
            if (im) out.accountIssuer = unquoteYamlScalar(im[1]);
          }
        }
      }
    }
  } catch {}
  if (!out.hasDeepSeekApiKey && process.env.DEEPSEEK_API_KEY) {
    out.hasDeepSeekApiKey = true;
    out.maskedDeepSeekApiKey = maskSecret(process.env.DEEPSEEK_API_KEY);
    out.apiKeySource = 'process.env.DEEPSEEK_API_KEY';
  }
  return out;
}

/**
 * Reads the raw DEEPSEEK_API_KEY strictly for server-side official API streaming tests.
 * NEVER return this value in HTTP responses or write it to logs.
 */
export function readDshDeepSeekApiKeyInternal() {
  try {
    if (fs.existsSync(DSH_CREDENTIALS_PATH)) {
      const lines = fs.readFileSync(DSH_CREDENTIALS_PATH, 'utf8').split('\n');
      let inRefs = false;
      for (const line of lines) {
        if (/^[a-zA-Z0-9_-]+:/.test(line)) {
          inRefs = line.startsWith('refs:');
          continue;
        }
        if (inRefs) {
          const m = line.match(/^\s{2}DEEPSEEK_API_KEY:\s*(.*)$/);
          if (m) {
            const v = unquoteYamlScalar(m[1]);
            if (v) return v;
          }
        }
      }
    }
  } catch {}
  return process.env.DEEPSEEK_API_KEY || null;
}

function writeDshDeepSeekApiKey(newKey, { clear = false } = {}) {
  const dir = path.dirname(DSH_CREDENTIALS_PATH);
  fs.mkdirSync(dir, { recursive: true });
  const existing = fs.existsSync(DSH_CREDENTIALS_PATH)
    ? fs.readFileSync(DSH_CREDENTIALS_PATH, 'utf8')
    : 'version: 1\nrecords: {}\nrefs: {}\n';
  const lines = existing.split('\n');
  let refsStart = -1;
  let refsEnd = lines.length;
  let keyLineIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^refs:\s*(\{\s*\})?\s*$/.test(line)) {
      refsStart = i;
      for (let j = i + 1; j < lines.length; j++) {
        if (/^[a-zA-Z0-9_-]+:/.test(lines[j])) {
          refsEnd = j;
          break;
        }
        if (/^\s{2}DEEPSEEK_API_KEY:/.test(lines[j])) {
          keyLineIdx = j;
        }
      }
      break;
    }
  }

  if (clear) {
    if (keyLineIdx !== -1) lines.splice(keyLineIdx, 1);
  } else {
    const entry = `  DEEPSEEK_API_KEY: ${formatYamlScalar(newKey)}`;
    if (keyLineIdx !== -1) {
      lines[keyLineIdx] = entry;
    } else if (refsStart !== -1) {
      if (/^refs:\s*\{\s*\}\s*$/.test(lines[refsStart])) {
        lines[refsStart] = 'refs:';
      }
      lines.splice(refsStart + 1, 0, entry);
    } else {
      if (lines.length && lines[lines.length - 1] !== '') lines.push('');
      lines.push('refs:', entry);
    }
  }

  const outText = lines.join('\n').replace(/\n*$/, '\n');
  const tmp = `${DSH_CREDENTIALS_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, outText, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, DSH_CREDENTIALS_PATH);
  try { fs.chmodSync(DSH_CREDENTIALS_PATH, 0o600); } catch {}
}

function makeBaseAuthResult(engineKey, overrides = {}) {
  const meta = CLI_META[engineKey] || {
    key: engineKey,
    providerId: engineKey,
    displayName: engineKey,
    authType: 'oauth',
    supportsBrowserLogin: false,
    supportsApiKey: false,
  };
  return {
    cliKey: engineKey,
    engineKey,
    providerId: meta.providerId,
    displayName: meta.displayName,
    authType: meta.authType,
    supportsBrowserLogin: Boolean(meta.supportsBrowserLogin),
    supportsApiKey: Boolean(meta.supportsApiKey),
    supportsBaseUrl: Boolean(meta.supportsBaseUrl),
    supportsProviderSelect: Boolean(meta.supportsProviderSelect),
    apiKeyLabel: meta.apiKeyLabel || null,
    apiKeyPlaceholder: meta.apiKeyPlaceholder || null,
    baseUrlPlaceholder: meta.baseUrlPlaceholder || null,
    apiKeyTargetPath: meta.apiKeyTargetPath || null,
    apiKeyHelpUrl: meta.apiKeyHelpUrl || null,
    apiKeyProviders: meta.apiKeyProviders || null,
    loggedIn: false,
    configured: false,
    maskedApiKey: null,
    baseUrl: null,
    accountLabel: '未检测',
    officialLoginCmd: meta.officialLoginCmd || '',
    guidance: meta.officialLoginSummary || '',
    checkedAt: new Date().toISOString(),
    ...overrides,
  };
}

export function getCachedCliAuthSnapshot() {
  const items = [];
  const byKey = {};
  for (const key of ENGINE_AUTH_ORDER) {
    const cached = authCache.get(key);
    if (cached?.result) {
      items.push(cached.result);
      byKey[key] = cached.result;
    }
  }
  if (items.length === 0) return null;
  return { checkedAt: new Date().toISOString(), items, byKey };
}

export async function checkCliAuth(cliKey, force = false) {
  const key = String(cliKey || '').trim().toLowerCase();
  const cached = authCache.get(key);
  if (!force && cached) {
    if (Date.now() - cached.checkedMs >= AUTH_TTL_MS && !authInFlight.has(key)) {
      checkCliAuth(key, true).catch(() => {});
    }
    return cached.result;
  }
  if (!force && authInFlight.has(key)) {
    return await authInFlight.get(key);
  }
  const promise = _probeCliAuthNow(key).finally(() => authInFlight.delete(key));
  authInFlight.set(key, promise);
  return await promise;
}

async function _probeCliAuthNow(cliKey) {
  const meta = CLI_META[cliKey];
  if (!meta) {
    return makeBaseAuthResult(cliKey, { loggedIn: false, error: `Unknown engine: ${cliKey}`, accountLabel: '未知引擎' });
  }

  const env = {
    ...process.env,
    PATH: AUTH_AUGMENTED_PATH,
    NO_COLOR: '1',
  };

  let result;

  if (cliKey === 'deepseek-apikey') {
    const cred = readDshCredentialsMeta();
    result = makeBaseAuthResult(cliKey, {
      loggedIn: cred.hasDeepSeekApiKey,
      configured: cred.hasDeepSeekApiKey,
      maskedApiKey: cred.maskedDeepSeekApiKey,
      accountLabel: cred.hasDeepSeekApiKey
        ? `已配置 API Key (${cred.maskedDeepSeekApiKey}) · 来源 ${cred.apiKeySource}`
        : '未配置 DEEPSEEK_API_KEY（请点击下方配置）',
    });
  } else if (cliKey === 'deepseek-account') {
    const cred = readDshCredentialsMeta();
    const hostLabel = cred.accountIssuer ? cred.accountIssuer.replace(/^https?:\/\//, '') : 'platform.deepseek.com';
    result = makeBaseAuthResult(cliKey, {
      loggedIn: cred.hasDeepSeekAccountToken,
      configured: cred.hasDeepSeekAccountToken,
      accountLabel: cred.hasDeepSeekAccountToken
        ? `DeepSeek 官方账号已登录 (${hostLabel})`
        : '未登录 DeepSeek 官方账号',
    });
  } else if (cliKey === 'omlx') {
    let online = false;
    let modelCount = 0;
    let maskedApiKey = null;
    let skipAuth = true;
    let host = '127.0.0.1';
    let port = 8001;
    try {
      if (fs.existsSync(OMLX_SETTINGS_PATH)) {
        const s = JSON.parse(fs.readFileSync(OMLX_SETTINGS_PATH, 'utf8'));
        host = s.server?.host || host;
        port = s.server?.port || port;
        if (s.auth?.api_key) maskedApiKey = maskSecret(s.auth.api_key);
        skipAuth = s.auth?.skip_api_key_verification !== false;
      }
    } catch {}
    try {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 2000);
      const liveBase = resolveOmlxBase();
      const key = getOmlxApiKey();
      const r = await fetch(`${liveBase}/models`, {
        headers: key ? { Authorization: `Bearer ${key}` } : undefined,
        signal: ac.signal,
      });
      clearTimeout(t);
      if (r.ok) {
        const j = await r.json();
        online = true;
        modelCount = Array.isArray(j.data) ? j.data.length : 0;
      }
    } catch {}
    const authDesc = maskedApiKey
      ? `已配置本地 API Key (${maskedApiKey})`
      : skipAuth
        ? '本机免密访问'
        : '未配置 API Key';
    result = makeBaseAuthResult(cliKey, {
      loggedIn: online,
      configured: Boolean(maskedApiKey) || skipAuth,
      maskedApiKey,
      baseUrl: `http://${host}:${port}/v1`,
      accountLabel: online
        ? `本机服务在线 (${host}:${port} · ${modelCount} 模型 · ${authDesc})`
        : `本机服务离线 (${host}:${port} · ${authDesc})`,
    });
  } else if (cliKey === 'codex') {
    try {
      const { stdout, stderr } = await execFileAsync(CLI_BINS.codex, ['login', 'status'], { timeout: 5000, env });
      const combined = `${stdout}\n${stderr}`.trim();
      const loggedIn = /logged in/i.test(combined);
      const isApiKey = /api\s*key/i.test(combined);
      result = makeBaseAuthResult(cliKey, {
        loggedIn,
        configured: loggedIn,
        authMethod: isApiKey ? 'api-key' : loggedIn ? 'chatgpt-oauth' : 'none',
        accountLabel: loggedIn ? redactAccountLabel(combined) : '未登录',
      });
    } catch (err) {
      result = makeBaseAuthResult(cliKey, {
        loggedIn: false,
        accountLabel: '未登录或 CLI 不可用',
        detail: String(err.stderr || err.message || '').trim().slice(0, 200),
      });
    }
  } else if (cliKey === 'kiro') {
    try {
      const { stdout, stderr } = await execFileAsync(CLI_BINS.kiro, ['whoami'], { timeout: 6000, env });
      const combined = `${stdout}\n${stderr}`.trim();
      const loggedIn = /logged in/i.test(combined) && !/not logged in/i.test(combined);
      const emailMatch = combined.match(/Email:\s*([^\s\n]+)/i);
      const firstLine = redactAccountLabel(combined);
      result = makeBaseAuthResult(cliKey, {
        loggedIn,
        configured: loggedIn,
        accountLabel: loggedIn
          ? `${firstLine}${emailMatch ? ` · ${emailMatch[1]}` : ''}`
          : '未登录',
      });
    } catch (err) {
      result = makeBaseAuthResult(cliKey, {
        loggedIn: false,
        accountLabel: '未登录或 CLI 不可用',
        detail: String(err.stderr || err.message || '').trim().slice(0, 200),
      });
    }
  } else if (cliKey === 'antigravity') {
    try {
      const { stdout } = await execFileAsync(CLI_BINS.antigravity, ['models'], { timeout: 15000, env });
      const clean = stdout.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
      const hasModels = /gemini-|claude-/i.test(clean);
      result = makeBaseAuthResult(cliKey, {
        loggedIn: hasModels,
        configured: hasModels,
        accountLabel: hasModels ? 'Antigravity 官方账号已登录' : '未登录',
      });
    } catch (err) {
      result = makeBaseAuthResult(cliKey, {
        loggedIn: false,
        accountLabel: '未登录或需要重新认证',
        detail: String(err.stderr || err.message || '').trim().slice(0, 200),
      });
    }
  } else if (cliKey === 'claude') {
    let oauthLoggedIn = false;
    let authMethod = 'none';
    let oauthDetail = '';
    try {
      const { stdout } = await execFileAsync(CLI_BINS.claude, ['auth', 'status'], { timeout: 6000, env });
      const clean = stdout.replace(/[\r\x1B]\[[0-9;]*[a-zA-Z]/g, '').trim();
      const jsonMatch = clean.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const st = JSON.parse(jsonMatch[0]);
        oauthLoggedIn = Boolean(st.loggedIn);
        authMethod = st.authMethod || (oauthLoggedIn ? 'oauth' : 'none');
        if (st.email) oauthDetail = st.email;
      }
    } catch (err) {
      oauthDetail = String(err.stderr || err.message || '').trim().slice(0, 140);
    }
    let maskedApiKey = null;
    let baseUrl = null;
    try {
      if (fs.existsSync(CLAUDE_SETTINGS_PATH)) {
        const s = JSON.parse(fs.readFileSync(CLAUDE_SETTINGS_PATH, 'utf8'));
        if (s.env?.ANTHROPIC_API_KEY) maskedApiKey = maskSecret(s.env.ANTHROPIC_API_KEY);
        if (s.env?.ANTHROPIC_BASE_URL) baseUrl = String(s.env.ANTHROPIC_BASE_URL);
      }
    } catch {}
    if (!maskedApiKey && process.env.ANTHROPIC_API_KEY) {
      maskedApiKey = maskSecret(process.env.ANTHROPIC_API_KEY);
    }
    const loggedIn = oauthLoggedIn || Boolean(maskedApiKey);
    const labelParts = [];
    if (oauthLoggedIn) labelParts.push(`Anthropic OAuth 已登录 (${authMethod}${oauthDetail ? ` · ${oauthDetail}` : ''})`);
    if (maskedApiKey) labelParts.push(`已配置 API Key (${maskedApiKey})${baseUrl ? ` · ${baseUrl}` : ''}`);
    result = makeBaseAuthResult(cliKey, {
      loggedIn,
      configured: loggedIn,
      authMethod: oauthLoggedIn ? authMethod : maskedApiKey ? 'api-key' : 'none',
      maskedApiKey,
      baseUrl,
      accountLabel: labelParts.length > 0 ? labelParts.join(' · ') : '未登录 Anthropic 账号（可一键浏览器登录或配置 API Key）',
    });
  } else if (cliKey === 'workbuddy') {
    let loggedIn = false;
    let userId = null;
    let host = null;
    try {
      const lsDir = path.join(HOME, '.codebuddy', 'local_storage');
      if (fs.existsSync(lsDir)) {
        for (const f of fs.readdirSync(lsDir)) {
          if (!f.endsWith('.info')) continue;
          const raw = fs.readFileSync(path.join(lsDir, f), 'utf8').trim();
          if (raw.startsWith('"https://') && raw.endsWith('"')) {
            host = raw.slice(1, -1).replace(/^https?:\/\//, '');
          } else if (raw.startsWith('[{') && raw.includes('"userId"')) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr) && arr[0]?.userId) {
              userId = String(arr[0].userId);
              loggedIn = true;
            }
          }
        }
      }
    } catch {}
    if (!loggedIn && fs.existsSync(path.join(HOME, '.workbuddy', 'app', 'session', 'Cookies'))) {
      const st = fs.statSync(path.join(HOME, '.workbuddy', 'app', 'session', 'Cookies'));
      if (st.size > 4096) loggedIn = true;
    }
    result = makeBaseAuthResult(cliKey, {
      loggedIn,
      configured: loggedIn,
      accountLabel: loggedIn
        ? `腾讯 CodeBuddy / WorkBuddy 已登录${userId ? ` (UID: ${userId.slice(0, 8)}…)` : ''}${host ? ` · ${host}` : ''}`
        : '未登录 WorkBuddy / CodeBuddy',
    });
  } else if (cliKey === 'opencode') {
    const configuredProviders = [];
    let maskedApiKey = null;
    try {
      if (fs.existsSync(OPENCODE_AUTH_PATH)) {
        const j = JSON.parse(fs.readFileSync(OPENCODE_AUTH_PATH, 'utf8'));
        for (const [pid, val] of Object.entries(j || {})) {
          const mk = val?.key ? maskSecret(val.key) : val?.access ? 'OAuth' : '已配置';
          configuredProviders.push(`${pid}(${mk})`);
          if (!maskedApiKey && val?.key) maskedApiKey = maskSecret(val.key);
        }
      }
    } catch {}
    try {
      if (fs.existsSync(OPENCODE_CONFIG_PATH)) {
        const cfg = JSON.parse(fs.readFileSync(OPENCODE_CONFIG_PATH, 'utf8'));
        for (const [pid, pv] of Object.entries(cfg?.provider || {})) {
          if (pv?.options?.apiKey || pv?.options?.baseURL) {
            const mk = pv?.options?.apiKey ? maskSecret(pv.options.apiKey) : '本地';
            configuredProviders.push(`${pid}(${mk})`);
            if (!maskedApiKey && pv?.options?.apiKey) maskedApiKey = maskSecret(pv.options.apiKey);
          }
        }
      }
    } catch {}
    let cliCredCount = 0;
    try {
      const { stdout } = await execFileAsync(CLI_BINS.opencode, ['auth', 'list'], { timeout: 6000, env });
      const clean = stdout.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
      const m = clean.match(/(\d+)\s+credentials?/i);
      if (m) cliCredCount = Number(m[1]) || 0;
    } catch {}
    const loggedIn = configuredProviders.length > 0 || cliCredCount > 0;
    result = makeBaseAuthResult(cliKey, {
      loggedIn,
      configured: loggedIn,
      maskedApiKey,
      configuredProviders,
      accountLabel: loggedIn
        ? `已接入 ${configuredProviders.length || cliCredCount} 个 Provider：${configuredProviders.slice(0, 3).join(' · ') || `${cliCredCount} 凭证`}`
        : '未配置 Provider 凭证（可一键浏览器登录或配置 API Key）',
    });
  } else if (cliKey === 'devin') {
    try {
      const { stdout, stderr } = await execFileAsync(CLI_BINS.devin, ['auth', 'status'], { timeout: 7000, env });
      const combined = `${stdout}\n${stderr}`.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '').trim();
      const loggedIn = /logged in/i.test(combined) && !/not logged in/i.test(combined);
      const emailM = combined.match(/Email:\s*([^\s\n]+)/i);
      const tierM = combined.match(/Tier:\s*([^\n]+)/i);
      const nameM = combined.match(/Name:\s*([^\n]+)/i);
      const parts = [];
      if (tierM) parts.push(tierM[1].trim());
      if (nameM) parts.push(nameM[1].trim());
      if (emailM) parts.push(emailM[1].trim());
      result = makeBaseAuthResult(cliKey, {
        loggedIn,
        configured: loggedIn,
        accountLabel: loggedIn
          ? `Devin 已登录${parts.length ? ` · ${parts.join(' · ')}` : ''}`
          : '未登录 Devin 账号',
      });
    } catch (err) {
      result = makeBaseAuthResult(cliKey, {
        loggedIn: false,
        accountLabel: '未登录或 Devin CLI 不可用',
        detail: String(err.stderr || err.message || '').trim().slice(0, 200),
      });
    }
  } else {
    result = makeBaseAuthResult(cliKey, { loggedIn: false, accountLabel: '暂未支持自动探测' });
  }

  authCache.set(cliKey, { checkedMs: Date.now(), result });
  return result;
}

export async function checkAllCliAuth(force = false) {
  const results = await Promise.all(ENGINE_AUTH_ORDER.map((k) => checkCliAuth(k, force)));
  const byKey = {};
  for (const r of results) byKey[r.cliKey] = r;
  return {
    updatedAt: new Date().toISOString(),
    items: results,
    byKey,
  };
}

export function invalidateCliAuthCache(cliKey) {
  if (cliKey) authCache.delete(String(cliKey).trim().toLowerCase());
  else authCache.clear();
}

/**
 * Saves / updates / clears an engine's API Key securely into its official local config file
 * (or pipes via stdin to official `codex login --with-api-key`).
 * NEVER returns raw secrets or writes them to logs.
 */
export async function saveEngineApiKey(engineKey, { apiKey = '', baseUrl = '', providerId = '', clear = false } = {}) {
  const key = String(engineKey || '').trim().toLowerCase();
  const meta = CLI_META[key];
  if (!meta || !meta.supportsApiKey) {
    throw new Error(`引擎 ${key} 不支持 API Key 配置，请使用官方浏览器登录`);
  }
  const trimmedKey = String(apiKey || '').trim();
  const trimmedBase = String(baseUrl || '').trim();
  if (!clear && !trimmedKey && key !== 'omlx') {
    throw new Error('请输入有效的 API Key');
  }

  if (key === 'deepseek-apikey') {
    writeDshDeepSeekApiKey(trimmedKey, { clear });
  } else if (key === 'omlx') {
    const dir = path.dirname(OMLX_SETTINGS_PATH);
    fs.mkdirSync(dir, { recursive: true });
    let settings = {};
    try {
      if (fs.existsSync(OMLX_SETTINGS_PATH)) {
        settings = JSON.parse(fs.readFileSync(OMLX_SETTINGS_PATH, 'utf8'));
      }
    } catch {}
    settings.auth = settings.auth && typeof settings.auth === 'object' ? settings.auth : {};
    if (clear || !trimmedKey) {
      settings.auth.api_key = null;
      settings.auth.skip_api_key_verification = true;
    } else {
      settings.auth.api_key = trimmedKey;
      settings.auth.skip_api_key_verification = false;
    }
    const tmp = `${OMLX_SETTINGS_PATH}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, OMLX_SETTINGS_PATH);
  } else if (key === 'codex') {
    if (clear) {
      await execFileAsync(CLI_BINS.codex, ['logout'], { timeout: 6000, env: { ...process.env, PATH: AUTH_AUGMENTED_PATH } }).catch(() => {});
    } else {
      await new Promise((resolve, reject) => {
        const child = spawn(CLI_BINS.codex, ['login', '--with-api-key'], {
          env: { ...process.env, PATH: AUTH_AUGMENTED_PATH, NO_COLOR: '1' },
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        let stderr = '';
        child.stderr.on('data', (c) => { stderr += c.toString(); });
        child.on('error', reject);
        child.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`codex login --with-api-key 失败 (exit ${code}): ${stderr.slice(0, 200)}`));
        });
        child.stdin.write(trimmedKey + '\n');
        child.stdin.end();
      });
    }
  } else if (key === 'claude') {
    const dir = path.dirname(CLAUDE_SETTINGS_PATH);
    fs.mkdirSync(dir, { recursive: true });
    let settings = {};
    try {
      if (fs.existsSync(CLAUDE_SETTINGS_PATH)) {
        settings = JSON.parse(fs.readFileSync(CLAUDE_SETTINGS_PATH, 'utf8'));
      }
    } catch {}
    settings.env = settings.env && typeof settings.env === 'object' ? settings.env : {};
    if (clear) {
      delete settings.env.ANTHROPIC_API_KEY;
      if (!trimmedBase) delete settings.env.ANTHROPIC_BASE_URL;
    } else {
      settings.env.ANTHROPIC_API_KEY = trimmedKey;
      if (trimmedBase) settings.env.ANTHROPIC_BASE_URL = trimmedBase;
      else if (baseUrl !== undefined && trimmedBase === '') delete settings.env.ANTHROPIC_BASE_URL;
    }
    const tmp = `${CLAUDE_SETTINGS_PATH}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, CLAUDE_SETTINGS_PATH);
  } else if (key === 'opencode') {
    const pid = String(providerId || 'deepseek').trim().toLowerCase() || 'deepseek';
    const dir = path.dirname(OPENCODE_AUTH_PATH);
    fs.mkdirSync(dir, { recursive: true });
    let authJson = {};
    try {
      if (fs.existsSync(OPENCODE_AUTH_PATH)) {
        authJson = JSON.parse(fs.readFileSync(OPENCODE_AUTH_PATH, 'utf8'));
      }
    } catch {}
    if (clear) {
      delete authJson[pid];
    } else {
      authJson[pid] = { type: 'api', key: trimmedKey };
    }
    const tmp = `${OPENCODE_AUTH_PATH}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(authJson, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, OPENCODE_AUTH_PATH);
    try { fs.chmodSync(OPENCODE_AUTH_PATH, 0o600); } catch {}
  }

  invalidateCliAuthCache(key);
  const freshAuth = await checkCliAuth(key, true);
  return {
    ok: true,
    engineKey: key,
    cleared: Boolean(clear),
    maskedApiKey: freshAuth.maskedApiKey || (clear ? null : maskSecret(trimmedKey)),
    auth: freshAuth,
    message: clear
      ? `已清除 ${meta.displayName} 的 API Key 配置`
      : `已安全保存 ${meta.displayName} API Key（${freshAuth.maskedApiKey || maskSecret(trimmedKey)}）`,
  };
}

/**
 * Launches the vendor's official browser-based login flow so the user signs in
 * directly through the vendor's official OAuth and persists the session locally.
 * Never touches or proxies any OAuth tokens.
 */
export async function launchOfficialLogin(cliKey, { hostBridge = null } = {}) {
  const key = String(cliKey || '').trim().toLowerCase();
  const meta = CLI_META[key];
  if (!meta) throw new Error(`Unsupported engine: ${key}`);
  invalidateCliAuthCache(key);

  // 1. DeepSeek Account: trigger DSH's own native DeepSeekAccount browser OAuth flow when embedded!
  if (key === 'deepseek-account') {
    if (hostBridge && typeof hostBridge.startDeepSeekAccountSignIn === 'function') {
      try {
        const res = await hostBridge.startDeepSeekAccountSignIn();
        if (res?.ok) {
          return {
            ok: true,
            launched: true,
            mode: 'dsh-native-oauth',
            command: 'deepseekAccount.startSignIn()',
            message: res.message || '已触发 DeepSeek Harness 官方账号浏览器登录，请在弹出的浏览器中完成授权并自动保持登录态。',
          };
        }
      } catch {}
    }
    if (process.platform === 'darwin') {
      await execFileAsync('open', ['https://platform.deepseek.com'], { timeout: 5000 });
    }
    return {
      ok: true,
      launched: true,
      mode: 'browser',
      command: 'open https://platform.deepseek.com',
      message: '已打开 DeepSeek 官方平台（如需自动同步到 DSH，也可在 DSH 左下角账号入口完成一键授权）。',
    };
  }

  // 2. DeepSeek API Key / oMLX console quick-open
  if (key === 'deepseek-apikey') {
    if (process.platform === 'darwin') {
      await execFileAsync('open', ['https://platform.deepseek.com/api_keys'], { timeout: 5000 });
    }
    return {
      ok: true,
      launched: true,
      mode: 'browser',
      command: 'open https://platform.deepseek.com/api_keys',
      message: '已打开 DeepSeek API Keys 管理页面，复制新 Key 后粘贴到上方输入框即可热保存。',
    };
  }

  if (key === 'omlx') {
    const omlxConsoleUrl = resolveOmlxBase().replace(/\/v1\/?$/, '');
    if (process.platform === 'darwin') {
      await execFileAsync('open', [omlxConsoleUrl], { timeout: 5000 }).catch(() => {});
    }
    return {
      ok: true,
      launched: true,
      mode: 'browser',
      command: `open ${omlxConsoleUrl}`,
      message: `已打开本机 oMLX 控制台 (${omlxConsoleUrl})。`,
    };
  }

  if (process.platform !== 'darwin') {
    return {
      ok: true,
      launched: false,
      command: meta.officialLoginCmd,
      message: `请在终端手工执行官方登录命令：${meta.officialLoginCmd}`,
    };
  }

  // 3. Desktop app OAuth launchers (Antigravity, WorkBuddy)
  if (key === 'antigravity' && fs.existsSync('/Applications/Antigravity.app')) {
    await execFileAsync('open', ['-a', 'Antigravity'], { timeout: 5000 });
    return {
      ok: true,
      launched: true,
      mode: 'app',
      command: 'open -a Antigravity',
      message: '已为你打开 Antigravity 官方客户端，请在客户端内完成 Google 官方网页登录并保持登录态。',
    };
  }
  if (key === 'workbuddy' && fs.existsSync('/Applications/WorkBuddy.app')) {
    await execFileAsync('open', ['-a', 'WorkBuddy'], { timeout: 5000 });
    return {
      ok: true,
      launched: true,
      mode: 'app',
      command: 'open -a WorkBuddy',
      message: '已为你打开 WorkBuddy 官方客户端，请在客户端内完成腾讯官方网页/扫码登录并持久保存会话。',
    };
  }

  // 4. Official CLI browser OAuth flows (Codex, Kiro, Claude, OpenCode, Devin, fallback agy/codebuddy)
  const cmdMap = {
    codex: `${CLI_BINS.codex} login`,
    kiro: `${CLI_BINS.kiro} login`,
    claude: `${CLI_BINS.claude} auth login`,
    opencode: `${CLI_BINS.opencode} auth login`,
    devin: `${CLI_BINS.devin} auth login`,
    workbuddy: `${CLI_BINS.workbuddy}`,
    antigravity: `${CLI_BINS.antigravity}`,
  };
  const shellCmd = cmdMap[key] || meta.officialLoginCmd;

  const appleScript = `tell application "Terminal"
  activate
  do script "${shellCmd.replace(/"/g, '\\"')}"
end tell`;
  await execFileAsync('osascript', ['-e', appleScript], { timeout: 5000 });
  return {
    ok: true,
    launched: true,
    mode: 'terminal',
    command: shellCmd,
    message: `已启动官方登录命令 \`${shellCmd}\`，请在自动弹出的浏览器窗口中完成授权，登录后会自动持久保持状态。`,
  };
}
