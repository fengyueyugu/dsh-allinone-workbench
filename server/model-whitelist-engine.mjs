/**
 * Per-Engine Master Toggle & Model Whitelist Store (`~/.harness/state/enabled-models.json`)
 *
 * Allows the user to:
 *   1. Toggle an entire platform/engine ON or OFF (`enabledEngines`), hiding it across
 *      Quota Overview, View Usage popover, Token Analytics Dashboard, CLI Channels,
 *      Multi-Engine Dispatch, Platform Extensions panel, AND DSH's native model picker.
 *   2. Toggle off low-performance / redundant models per enabled engine (`engines`).
 *
 * Changes take effect immediately in BOTH DSH's native bottom-right model picker
 * (via fs.watch -> registration.replace) AND the Workbench UI.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const STATE_DIR = path.join(HOME, '.harness', 'state');
export const ENABLED_MODELS_PATH = path.join(STATE_DIR, 'enabled-models.json');

export const RECOMMENDED_PRESETS = {
  'deepseek-account': ['deepseek-flash', 'deepseek-v4-pro'],
  'deepseek-apikey': ['deepseek-flash', 'deepseek-v4-pro'],
  antigravity: ['gemini-4-neon', 'gemini-4-carbon', 'gemini-3.8-flash', 'claude-opus-5-5', 'claude-sonnet-5-5'],
  codex: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra'],
  kiro: ['auto', 'claude-opus-5.5', 'claude-sonnet-5.5', 'claude-haiku-5.5', 'gpt-5.6-sol'],
  omlx: ['Qwen3.8-27B-oQ6', 'Inkling-2-Mini-oQ4e-mtp'],
  claude: ['', 'claude-opus-4-6', 'claude-sonnet-4-6'],
  workbuddy: ['', 'deepseek-v4', 'glm-5'],
  opencode: null,
  devin: ['adaptive', 'swe-2.1', 'claude-fable-5.2', 'claude-opus-5.5', 'claude-sonnet-5.5', 'gpt-6.2-astra', 'gemini-4-carbon'],
};

function ensureStateDir() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
}

function writeConfigAtomic(cfg) {
  ensureStateDir();
  cfg.version = 1;
  cfg.updatedAt = new Date().toISOString();
  if (!cfg.engines || typeof cfg.engines !== 'object') cfg.engines = {};
  if (!cfg.enabledEngines || typeof cfg.enabledEngines !== 'object') cfg.enabledEngines = {};
  const tmp = `${ENABLED_MODELS_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, ENABLED_MODELS_PATH);
  return cfg;
}

export function loadEnabledModelsConfig() {
  try {
    if (fs.existsSync(ENABLED_MODELS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(ENABLED_MODELS_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        return {
          version: parsed.version || 1,
          updatedAt: parsed.updatedAt || null,
          engines: parsed.engines && typeof parsed.engines === 'object' ? parsed.engines : {},
          enabledEngines: parsed.enabledEngines && typeof parsed.enabledEngines === 'object' ? parsed.enabledEngines : {},
        };
      }
    }
  } catch {}
  return { version: 1, updatedAt: null, engines: {}, enabledEngines: {} };
}

/**
 * Maps any subscription ID, provider ID, or analytics platform ID to its canonical engine key.
 */
export function normalizeEngineKey(rawId) {
  const s = String(rawId || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'deepseek-account') return 'deepseek-account';
  if (s === 'deepseek-official' || s === 'deepseek-apikey' || s === 'deepseek-api-key') return 'deepseek-apikey';
  if (s === 'agy' || s.startsWith('antigravity')) return 'antigravity';
  if (s.startsWith('codex')) return 'codex';
  if (s.startsWith('kiro')) return 'kiro';
  if (s.startsWith('omlx') || s === 'mlx-local') return 'omlx';
  if (s.startsWith('claude')) return 'claude';
  if (s.startsWith('workbuddy') || s.startsWith('codebuddy')) return 'workbuddy';
  if (s.startsWith('opencode')) return 'opencode';
  if (s.startsWith('devin')) return 'devin';
  if (s.startsWith('deepseek') || s === 'dsh') return 'deepseek';
  return s;
}

export function isEngineEnabled(engineOrSubId, cfgOverride = null) {
  const key = normalizeEngineKey(engineOrSubId);
  if (!key) return true;
  const cfg = cfgOverride || loadEnabledModelsConfig();
  if (key === 'deepseek') {
    const accOn = cfg.enabledEngines?.['deepseek-account'] !== false;
    const apiOn = cfg.enabledEngines?.['deepseek-apikey'] !== false;
    if (cfg.enabledEngines?.deepseek === false) return false;
    return accOn || apiOn;
  }
  return cfg.enabledEngines?.[key] !== false;
}

export function getEnabledEnginesMap() {
  return { ...(loadEnabledModelsConfig().enabledEngines || {}) };
}

export function setEngineEnabled(engineKey, enabled) {
  const key = normalizeEngineKey(engineKey);
  if (!key) throw new Error('engineKey is required');
  const cfg = loadEnabledModelsConfig();
  cfg.enabledEngines[key] = Boolean(enabled);
  return writeConfigAtomic(cfg);
}

export function saveEnabledModelsForEngine(engineKey, enabledIds, enabled) {
  const key = normalizeEngineKey(engineKey);
  const cfg = loadEnabledModelsConfig();
  if (enabledIds !== undefined) {
    if (enabledIds === null) {
      delete cfg.engines[key];
    } else {
      const clean = [...new Set((Array.isArray(enabledIds) ? enabledIds : []).map((x) => String(x)))];
      cfg.engines[key] = clean;
    }
  }
  if (typeof enabled === 'boolean') {
    cfg.enabledEngines[key] = enabled;
  }
  return writeConfigAtomic(cfg);
}

export function saveAllEnabledModels(enginesMap, enabledEnginesMap) {
  const cfg = loadEnabledModelsConfig();
  for (const [k, list] of Object.entries(enginesMap || {})) {
    const key = normalizeEngineKey(k);
    if (list === null) delete cfg.engines[key];
    else if (Array.isArray(list)) cfg.engines[key] = [...new Set(list.map((x) => String(x)))];
  }
  if (enabledEnginesMap && typeof enabledEnginesMap === 'object') {
    for (const [k, flag] of Object.entries(enabledEnginesMap)) {
      const key = normalizeEngineKey(k);
      if (typeof flag === 'boolean') cfg.enabledEngines[key] = flag;
    }
  }
  return writeConfigAtomic(cfg);
}

/**
 * Filters a model list for `engineKey` according to `~/.harness/state/enabled-models.json`.
 * - If the engine master toggle is OFF (`enabledEngines[key] === false`), returns `[]`.
 * - If no whitelist is configured for `engineKey`, returns ALL models untouched.
 * - If a whitelist exists, keeps only models whose `id` is in the whitelist (preserving original order).
 *   If filtering would accidentally yield 0 models (e.g. upstream renamed IDs), falls back to the first model so UI never breaks.
 */
export function filterEnabledModels(engineKey, models) {
  if (!Array.isArray(models) || models.length === 0) return [];
  const key = normalizeEngineKey(engineKey);
  const cfg = loadEnabledModelsConfig();
  if (cfg.enabledEngines?.[key] === false) return [];
  const allowed = cfg.engines?.[key];
  if (!Array.isArray(allowed)) return models;
  if (allowed.length === 0) return [];
  const allowedSet = new Set(allowed);
  const filtered = models.filter((m) => allowedSet.has(String(m.id)));
  return filtered.length > 0 ? filtered : models.slice(0, 1);
}
