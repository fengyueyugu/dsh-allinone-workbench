/**
 * Official CLI & Local Engine Model + Reasoning Effort Catalog Discovery
 * (Zero API Proxy, Real Local Discovery Only)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CLI_BINS, checkCliAuth } from '../../server/project-map-engine.mjs';
import { getOmlxApiKey, resolveOmlxBase } from '../../server/quota-engine.mjs';
import { filterEnabledModels, isEngineEnabled, loadEnabledModelsConfig } from '../../server/model-whitelist-engine.mjs';

const execFileAsync = promisify(execFile);
const HOME = os.homedir();
const CODEX_MODELS_CACHE = path.join(HOME, '.codex', 'models_cache.json');
const OPENCODE_CONFIG = path.join(HOME, '.config', 'opencode', 'opencode.json');
const DEVIN_MODELS_DISK_CACHE = path.join(HOME, '.harness', 'state', 'devin-models-cache.json');
const DEVIN_BIN = fs.existsSync(path.join(HOME, '.local', 'bin', 'devin'))
  ? path.join(HOME, '.local', 'bin', 'devin')
  : 'devin';

export const PROVIDERS = {
  'antigravity-cli': {
    id: 'antigravity-cli',
    cliKey: 'antigravity',
    name: 'Antigravity (CLI)',
  },
  'codex-cli': {
    id: 'codex-cli',
    cliKey: 'codex',
    name: 'Codex (CLI)',
  },
  'kiro-cli': {
    id: 'kiro-cli',
    cliKey: 'kiro',
    name: 'Kiro (CLI)',
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDERS);

export function getActiveProviderIds() {
  const cfg = loadEnabledModelsConfig();
  return PROVIDER_IDS.filter((pid) => isEngineEnabled(PROVIDERS[pid].cliKey, cfg));
}

const EFFORT_LABELS = {
  low: { name: 'Low', description: '快速响应，轻量思考，适合常规任务。' },
  medium: { name: 'Medium', description: '速度与思考深度均衡，适合日常开发。' },
  high: { name: 'High', description: '深度推理，适合复杂架构设计与疑难排错。' },
  xhigh: { name: 'XHigh', description: '超深推理，适合高难度重构与严谨论证。' },
  max: { name: 'Max', description: '最高思考预算，适合最棘手的问题。' },
  ultra: { name: 'Ultra', description: '极限深度思考（含自动子任务拆解）。' },
};

const EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];

function makeEffortEntries(ids, descMap = {}) {
  const unique = [...new Set(ids)].sort((a, b) => {
    const ia = EFFORT_ORDER.indexOf(a);
    const ib = EFFORT_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  return unique.map((id) => ({
    id,
    name: EFFORT_LABELS[id]?.name || id.charAt(0).toUpperCase() + id.slice(1),
    description: descMap[id] || EFFORT_LABELS[id]?.description || `Reasoning effort: ${id}`,
  }));
}

function stripAnsi(str) {
  return String(str || '').replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '').replace(/\r/g, '\n');
}

// ============================================================================
// 1. Antigravity (`agy models`)
// ============================================================================
const FALLBACK_AGY_MODELS = [
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    contextWindow: 1048576,
    efforts: ['low', 'medium', 'high', 'xhigh'],
    defaultEffort: 'high',
    variantMap: { low: 'gemini-4-neon-low', medium: 'gemini-4-neon-medium', high: 'gemini-4-neon-high', xhigh: 'gemini-4-neon-xhigh' },
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    contextWindow: 1048576,
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'high',
    variantMap: { low: 'gemini-4-carbon-low', medium: 'gemini-4-carbon-medium', high: 'gemini-4-carbon-high' },
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    contextWindow: 1048576,
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium',
    variantMap: { low: 'gemini-3.8-flash-low', medium: 'gemini-3.8-flash-medium', high: 'gemini-3.8-flash-high' },
  },
  {
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    contextWindow: 1000000,
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'high',
    variantMap: { low: 'claude-opus-5-5-low', medium: 'claude-opus-5-5-medium', high: 'claude-opus-5-5-high' },
  },
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    contextWindow: 1000000,
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium',
    variantMap: { low: 'claude-sonnet-5-5-low', medium: 'claude-sonnet-5-5-medium', high: 'claude-sonnet-5-5-high' },
  },
];

export function parseAgyModelsOutput(rawOutput) {
  const clean = stripAnsi(rawOutput);
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  const grouped = new Map();
  const effortSuffixRe = /^(.*)-(low|medium|high|xhigh|max)$/i;

  for (const line of lines) {
    const m = /^([a-z0-9][a-z0-9._-]+)(?:\t+|\s{2,})(.+)$/i.exec(line);
    if (!m) continue;
    const rawId = m[1].trim();
    const rawLabel = m[2].trim();
    const sm = effortSuffixRe.exec(rawId);
    if (sm) {
      const baseId = sm[1];
      const eff = sm[2].toLowerCase();
      const baseLabel = rawLabel.replace(/\s*\((Low|Medium|High|XHigh|Max)\)\s*$/i, '').trim() || baseId;
      let entry = grouped.get(baseId);
      if (!entry) {
        entry = {
          id: baseId,
          name: baseLabel,
          description: `Antigravity 官方 CLI · ${baseLabel}`,
          contextWindow: baseId.startsWith('claude-') ? 1000000 : 1048576,
          efforts: [],
          variantMap: {},
        };
        grouped.set(baseId, entry);
      }
      if (!entry.efforts.includes(eff)) entry.efforts.push(eff);
      entry.variantMap[eff] = rawId;
    } else if (!grouped.has(rawId)) {
      grouped.set(rawId, {
        id: rawId,
        name: rawLabel,
        description: `Antigravity 官方 CLI · ${rawLabel}`,
        contextWindow: 1048576,
        efforts: ['low', 'medium', 'high', 'xhigh'],
        variantMap: {},
      });
    }
  }

  const out = [];
  for (const item of grouped.values()) {
    const sorted = [...item.efforts].sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b));
    const defaultEffort = sorted.includes('high') ? 'high' : sorted.includes('medium') ? 'medium' : sorted[0] || 'medium';
    out.push({ ...item, efforts: sorted, defaultEffort });
  }
  return out;
}

async function loadAgyCatalog() {
  try {
    const { stdout } = await execFileAsync(CLI_BINS.antigravity, ['models'], {
      timeout: 15000,
      env: { ...process.env, NO_COLOR: '1' },
    });
    const parsed = parseAgyModelsOutput(stdout);
    if (parsed.length > 0) return parsed;
  } catch {}
  return FALLBACK_AGY_MODELS;
}

// ============================================================================
// 2. Codex (`~/.codex/models_cache.json`)
// ============================================================================
const FALLBACK_CODEX_MODELS = [
  {
    id: 'gpt-6.2-sol',
    name: 'GPT-6.2-Sol',
    description: 'Codex 官方 CLI 主力编码模型',
    contextWindow: 872000,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
    defaultEffort: 'medium',
    effortDescriptions: {},
  },
  {
    id: 'gpt-6.2-astra',
    name: 'GPT-6.2-Astra',
    description: 'Codex 官方 CLI 深度推理模型',
    contextWindow: 872000,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
    defaultEffort: 'high',
    effortDescriptions: {},
  },
];

export function parseCodexModelsCache(data) {
  const models = Array.isArray(data?.models) ? data.models : [];
  const visible = models
    .filter((m) => m && typeof m.slug === 'string' && m.visibility !== 'hide')
    .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));

  return visible.map((m) => {
    const levels = Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels : [];
    const efforts = levels.map((l) => String(l.effort || '').toLowerCase()).filter(Boolean);
    const effortDescriptions = {};
    for (const l of levels) {
      if (l.effort && l.description) effortDescriptions[String(l.effort).toLowerCase()] = String(l.description);
    }
    const finalEfforts = efforts.length > 0 ? efforts : ['low', 'medium', 'high', 'xhigh'];
    const def = String(m.default_reasoning_level || '').toLowerCase();
    const defaultEffort = finalEfforts.includes(def)
      ? def
      : finalEfforts.includes('medium')
        ? 'medium'
        : finalEfforts[0];
    return {
      id: m.slug,
      name: m.display_name || m.slug,
      description: m.description ? `Codex CLI · ${m.description}` : `Codex 官方 CLI · ${m.display_name || m.slug}`,
      contextWindow: Number(m.context_window) > 0 ? Number(m.context_window) : 872000,
      efforts: finalEfforts,
      defaultEffort,
      effortDescriptions,
    };
  });
}

async function loadCodexCatalog() {
  try {
    if (fs.existsSync(CODEX_MODELS_CACHE)) {
      const parsed = parseCodexModelsCache(JSON.parse(fs.readFileSync(CODEX_MODELS_CACHE, 'utf8')));
      if (parsed.length > 0) return parsed;
    }
  } catch {}
  return FALLBACK_CODEX_MODELS;
}

// ============================================================================
// 3. Kiro (`kiro-cli chat --list-models`)
// ============================================================================
const FALLBACK_KIRO_MODELS = [
  { id: 'auto', name: 'Auto (1.00x)', description: '1.00x credits · 按任务自动匹配最优模型', contextWindow: 1000000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'medium' },
  { id: 'claude-opus-5.5', name: 'Claude Opus 5.5 (2.00x)', description: '2.00x credits · 1M 上下文', contextWindow: 1000000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'high' },
  { id: 'claude-sonnet-5.5', name: 'Claude Sonnet 5.5 (1.30x)', description: '1.30x credits · 1M 上下文', contextWindow: 1000000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'medium' },
  { id: 'claude-haiku-5.5', name: 'Claude Haiku 5.5 (0.06x)', description: '0.06x credits · 轻量快速', contextWindow: 1000000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'low' },
  { id: 'gpt-5.6-sol', name: 'GPT 5.6 Sol (4.40x)', description: '4.40x credits · 1M 上下文', contextWindow: 1000000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'medium' },
];

function prettifyKiroModelName(id) {
  if (id === 'auto') return 'Auto (智能路由)';
  return id
    .split('-')
    .map((part) => {
      if (part === 'gpt') return 'GPT';
      if (part === 'glm') return 'GLM';
      if (/^[0-9.]+$/.test(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
}

export function parseKiroModelsOutput(rawOutput) {
  const clean = stripAnsi(rawOutput);
  const lines = clean.split('\n');
  const out = [];
  for (const line of lines) {
    const m = /^\s*\*?\s+([a-z0-9][a-z0-9._-]+)\s+([0-9.]+x\s+credits)\s+(.+)$/i.exec(line);
    if (!m) continue;
    const id = m[1].trim();
    const credit = m[2].trim();
    const desc = m[3].trim();
    const is1M = /1M\s+context/i.test(desc);
    out.push({
      id,
      name: `${prettifyKiroModelName(id)} (${credit.replace(/\s+credits/i, '')})`,
      description: `Kiro CLI · ${credit} · ${desc}`,
      contextWindow: is1M ? 1000000 : 256000,
      efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
      defaultEffort: id.includes('haiku') ? 'low' : id.includes('opus') ? 'high' : 'medium',
    });
  }
  return out;
}

async function loadKiroCatalog() {
  try {
    const { stdout } = await execFileAsync(CLI_BINS.kiro, ['chat', '--list-models'], {
      timeout: 8000,
      env: { ...process.env, NO_COLOR: '1' },
    });
    const parsed = parseKiroModelsOutput(stdout);
    if (parsed.length > 0) return parsed;
  } catch {}
  return FALLBACK_KIRO_MODELS;
}

export function inferModelModality(model, engineKey = '') {
  const id = String(model?.id || '').toLowerCase();
  const name = String(model?.name || '').toLowerCase();
  const desc = String(model?.description || '').toLowerCase();
  const mType = String(model?.modelType || model?.model_type || '').toLowerCase();
  const hay = `${id} ${name} ${desc}`;

  if (mType === 'embedding' || /embed|bge-|e5-|gte-|nomic-embed/.test(hay)) {
    return { testKind: 'embedding', modalityLabel: '向量 Embedding' };
  }
  if (mType === 'tts' || mType === 'audio-tts' || mType === 'speech' || /\btts\b|kokoro|cosyvoice|chattts|f5-tts|orpheus|parler|sesame|fish-speech/.test(hay)) {
    return { testKind: 'tts', modalityLabel: '语音合成 TTS' };
  }
  if (mType === 'asr' || mType === 'stt' || mType === 'whisper' || mType === 'transcription' || /whisper|\basr\b|\bstt\b|sensevoice|paraformer|funasr|parakeet/.test(hay)) {
    return { testKind: 'asr', modalityLabel: '语音识别 ASR' };
  }
  if (mType === 'image' || mType === 'image-gen' || mType === 'diffusion' || /gpt-image|imagen|flux|sdxl|sd3|stable-diffusion|dall-e|qwen-image|z-image|kolors|recraft|ideogram|text-to-image/.test(hay)) {
    return { testKind: 'image-gen', modalityLabel: '生图模型' };
  }
  if (/\bocr\b|paddleocr|glm-ocr|got-ocr|dots-ocr|deepseek-ocr/.test(hay)) {
    return { testKind: 'ocr', modalityLabel: 'OCR 识图' };
  }
  if (
    mType === 'vlm' ||
    /\bvl\b|vision|glm-5v|deepseek-flash|gemini-|claude-|gpt-5|gpt-6|qwen3\.8|inkling/.test(hay) ||
    ['antigravity', 'codex', 'claude'].includes(String(engineKey || '').toLowerCase())
  ) {
    return { testKind: 'vision', modalityLabel: '问答 · 识图' };
  }
  return { testKind: 'chat', modalityLabel: '问答 · 推理' };
}

function annotateModelModalities(models, engineKey) {
  return (models || []).map((m) => {
    const info = inferModelModality(m, engineKey);
    return {
      ...m,
      testKind: m.testKind || info.testKind,
      modalityLabel: m.modalityLabel || info.modalityLabel,
    };
  });
}

async function loadOmlxModels() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2200);
    const key = getOmlxApiKey();
    const res = await fetch(`${resolveOmlxBase()}/models`, {
      headers: key ? { Authorization: `Bearer ${key}` } : undefined,
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (res.ok) {
      const json = await res.json();
      const models = (json.data || []).map((m) => {
        const base = {
          id: m.id,
          name: `${m.id} (${m.model_type || 'llm'})`,
          modelType: m.model_type || 'llm',
          description: `oMLX Local · ${m.model_type || 'llm'} · context ${m.max_model_len || 'default'}`,
          contextWindow: Number(m.max_model_len) || 262144,
          efforts: [],
          defaultEffort: null,
        };
        const info = inferModelModality(base, 'omlx');
        return { ...base, ...info };
      });
      if (models.length > 0) return models;
    }
  } catch {}
  return annotateModelModalities([
    { id: 'Qwen3.8-27B-oQ6', name: 'Qwen3.8-27B-oQ6 (本地 6-bit)', modelType: 'vlm', description: '256K 上下文 · 零成本', contextWindow: 262144, efforts: [], defaultEffort: null },
    { id: 'Inkling-2-Mini-oQ4e-mtp', name: 'Inkling-2-Mini-oQ4e-mtp (本地 1M)', modelType: 'vlm', description: '1M 上下文 · 零成本', contextWindow: 1048576, efforts: [], defaultEffort: null },
  ], 'omlx');
}

const FALLBACK_WORKBUDDY_MODELS = [
  { id: 'auto', name: 'Auto (智能路由)', description: 'CodeBuddy / WorkBuddy 自动选择最优模型', efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'medium' },
  { id: 'glm-5v-turbo', name: 'GLM-5V Turbo (多模态识图)', description: '支持视觉识图与图文理解', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium', testKind: 'vision', modalityLabel: '问答 · 识图' },
  { id: 'glm-5.1', name: 'GLM-5.1', description: '智谱旗舰通用与编码模型', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'high' },
  { id: 'glm-5.0-turbo', name: 'GLM-5.0 Turbo', description: '高吞吐快速响应模型', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
  { id: 'glm-5.0', name: 'GLM-5.0', description: '智谱标准主力模型', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
  { id: 'glm-4.7', name: 'GLM-4.7', description: '轻量均衡模型', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
  { id: 'kimi-k2.5', name: 'Kimi K2.5', description: '月之暗面长上下文与编码模型', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
  { id: 'minimax-m2.7', name: 'MiniMax M2.7', description: '高性价比中文与多轮对话模型', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
  { id: 'deepseek-v3-2-volc', name: 'DeepSeek V3.2 (火山版)', description: 'DeepSeek V3.2 火山引擎通道', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
];

async function loadWorkbuddyModels(force = false) {
  const cached = catalogCache.get('workbuddy-cli');
  if (!force && cached && Date.now() - cached.at < CATALOG_TTL_MS) return cached.items;
  try {
    const { stdout } = await execFileAsync(CLI_BINS.workbuddy, ['--help'], {
      timeout: 5000,
      env: { ...process.env, NO_COLOR: '1' },
    });
    const m = /Currently supported:\s*\(([^)]+)\)/i.exec(stdout || '');
    if (m) {
      const ids = m[1].split(',').map((s) => s.trim()).filter(Boolean);
      const fbMap = new Map(FALLBACK_WORKBUDDY_MODELS.map((x) => [x.id, x]));
      const items = ids.map((id) => fbMap.get(id) || {
        id,
        name: id === 'auto' ? 'Auto (智能路由)' : id,
        description: `WorkBuddy / CodeBuddy · ${id}`,
        efforts: ['low', 'medium', 'high'],
        defaultEffort: 'medium',
      });
      if (items.length > 0) {
        catalogCache.set('workbuddy-cli', { at: Date.now(), items });
        return items;
      }
    }
  } catch {}
  return FALLBACK_WORKBUDDY_MODELS;
}

function loadOpencodeModels() {
  const out = [];
  try {
    if (fs.existsSync(OPENCODE_CONFIG)) {
      const cfg = JSON.parse(fs.readFileSync(OPENCODE_CONFIG, 'utf8'));
      const providers = cfg?.provider || {};
      for (const [pKey, pVal] of Object.entries(providers)) {
        const models = pVal?.models || {};
        for (const [mKey, mVal] of Object.entries(models)) {
          out.push({
            id: `${pKey}/${mKey}`,
            name: mVal?.name || `${pKey}/${mKey}`,
            description: `OpenCode · ${pKey}`,
            efforts: [],
            defaultEffort: null,
          });
        }
      }
    }
  } catch {}
  if (out.length === 0) {
    out.push({ id: '', name: 'OpenCode 默认模型', description: '使用 OpenCode 当前配置', efforts: [], defaultEffort: null });
  }
  return out;
}

// ============================================================================
// 4. Devin (`devin models`) — 56+ real model families with effort grouping
// ============================================================================
const FALLBACK_DEVIN_MODELS = [
  { id: 'adaptive', name: 'Adaptive', description: 'Devin CLI · 自适应智能路由', contextWindow: 262144, efforts: [], defaultEffort: null },
  { id: 'swe-2.1', name: 'SWE-2.1', description: 'Devin CLI · 262K context · Free', contextWindow: 262144, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'high' },
  { id: 'claude-fable-5.2', name: 'Claude Fable 5.2', description: 'Devin CLI · 1M context', contextWindow: 1000000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'high' },
  { id: 'claude-opus-5.5', name: 'Claude Opus 5.5', description: 'Devin CLI · 1M context', contextWindow: 1000000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'high' },
  { id: 'claude-sonnet-5.5', name: 'Claude Sonnet 5.5', description: 'Devin CLI · 1M context', contextWindow: 1000000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'medium' },
  { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra', description: 'Devin CLI · 深度推理', contextWindow: 500000, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'high' },
  { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', description: 'Devin CLI · 1M context', contextWindow: 1048576, efforts: ['low', 'medium', 'high'], defaultEffort: 'high' },
];

export function parseDevinModelsOutput(rawOutput) {
  const clean = stripAnsi(rawOutput);
  const lines = clean.split('\n');
  const families = [];
  let current = null;

  for (const rawLine of lines) {
    const famMatch = /^([A-Za-z0-9][^(\n]+?)\s+\(([a-z0-9._-]+)\)\s*$/.exec(rawLine);
    if (famMatch) {
      current = {
        id: famMatch[2].trim(),
        name: famMatch[1].trim(),
        description: 'Devin CLI',
        contextWindow: 262144,
        efforts: [],
        defaultEffort: null,
        metaTag: '',
      };
      families.push(current);
      continue;
    }
    if (!current || !rawLine.startsWith('  ')) continue;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('aliases:')) continue;
    const varMatch = /^([a-z0-9._-]+)\s{2,}(.+?)(?:\s+\[(.+)\])?\s*$/.exec(trimmed);
    if (!varMatch) continue;
    const varId = varMatch[1].trim();
    const bracket = (varMatch[3] || '').trim();
    if (bracket && !current.metaTag) {
      current.metaTag = bracket;
      const cm = /(\d+(?:\.\d+)?)\s*(M|K)\s+context/i.exec(bracket);
      if (cm) {
        const num = Number(cm[1]);
        current.contextWindow = cm[2].toUpperCase() === 'M' ? Math.round(num * 1000000) : Math.round(num * 1024);
      }
      const isFree = /\bFree\b/i.test(bracket);
      current.description = `Devin CLI · ${bracket.length > 56 ? bracket.slice(0, 56) + '…' : bracket}`;
      if (isFree && !current.name.includes('Free')) current.name = `${current.name} (Free)`;
    }
    const efMatch = /-(low|medium|high|xhigh|max)(?:-(?:fast|lightning))?$/i.exec(varId);
    if (efMatch) {
      const ef = efMatch[1].toLowerCase();
      if (!current.efforts.includes(ef)) current.efforts.push(ef);
    }
  }

  return families.map((f) => {
    const sorted = [...f.efforts].sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b));
    const defaultEffort = sorted.includes('high') ? 'high' : sorted.includes('medium') ? 'medium' : sorted[0] || null;
    return {
      id: f.id,
      name: f.name,
      description: f.description,
      contextWindow: f.contextWindow,
      efforts: sorted,
      defaultEffort,
    };
  });
}

async function loadDevinModels(force = false) {
  const cached = catalogCache.get('devin-cli');
  if (!force && cached && Date.now() - cached.at < CATALOG_TTL_MS) {
    return cached.items;
  }
  if (!force && fs.existsSync(DEVIN_MODELS_DISK_CACHE)) {
    try {
      const disk = JSON.parse(fs.readFileSync(DEVIN_MODELS_DISK_CACHE, 'utf8'));
      if (Array.isArray(disk?.items) && disk.items.length > 0 && Date.now() - (disk.at || 0) < 24 * 3600_000) {
        catalogCache.set('devin-cli', { at: Date.now(), items: disk.items });
        return disk.items;
      }
    } catch {}
  }
  try {
    const { stdout } = await execFileAsync(DEVIN_BIN, ['models'], {
      timeout: 12000,
      maxBuffer: 4 * 1024 * 1024,
      env: {
        ...process.env,
        PATH: `${path.join(HOME, '.local', 'bin')}:${process.env.PATH || ''}`,
        NO_COLOR: '1',
      },
    });
    const parsed = parseDevinModelsOutput(stdout);
    if (parsed.length > 0) {
      catalogCache.set('devin-cli', { at: Date.now(), items: parsed });
      try {
        fs.mkdirSync(path.dirname(DEVIN_MODELS_DISK_CACHE), { recursive: true });
        fs.writeFileSync(DEVIN_MODELS_DISK_CACHE, JSON.stringify({ at: Date.now(), items: parsed }), 'utf8');
      } catch {}
      return parsed;
    }
  } catch {}
  return FALLBACK_DEVIN_MODELS;
}

// ============================================================================
// Unified Cached Catalog Manager
// ============================================================================
const CATALOG_TTL_MS = 5 * 60_000;
const catalogCache = new Map();

export async function getRawCatalog(providerId, force = false) {
  const cached = catalogCache.get(providerId);
  if (!force && cached && Date.now() - cached.at < CATALOG_TTL_MS) {
    return cached.items;
  }
  let items = [];
  if (providerId === 'antigravity-cli') items = await loadAgyCatalog();
  else if (providerId === 'codex-cli') items = await loadCodexCatalog();
  else if (providerId === 'kiro-cli') items = await loadKiroCatalog();
  catalogCache.set(providerId, { at: Date.now(), items });
  return items;
}

export function clearCatalogCache(providerId) {
  if (providerId) catalogCache.delete(providerId);
  else catalogCache.clear();
}

export async function listProviderModels(providerId) {
  const meta = PROVIDERS[providerId];
  if (!meta) return [];
  if (!isEngineEnabled(meta.cliKey)) return [];
  const [rawItems, auth] = await Promise.all([
    getRawCatalog(providerId),
    checkCliAuth(meta.cliKey, false).catch(() => ({ loggedIn: true })),
  ]);
  const items = filterEnabledModels(meta.cliKey, rawItems);

  const unauthBadge =
    auth && auth.loggedIn === false
      ? { text: { zh: '需登录', en: 'Sign in' }, tone: 'warning' }
      : undefined;

  return items.map((m) => ({
    provider: providerId,
    id: m.id,
    name: m.name,
    description: m.description,
    inputModalities: ['text'],
    ...(unauthBadge ? { badge: unauthBadge } : {}),
  }));
}

export async function resolveProviderModel(providerId, modelId) {
  const meta = PROVIDERS[providerId];
  const items = await getRawCatalog(providerId);
  const found = items.find((m) => m.id === modelId);

  const efforts = makeEffortEntries(
    found?.efforts || ['low', 'medium', 'high', 'xhigh'],
    found?.effortDescriptions || {}
  );
  const defaultEffort = found?.defaultEffort || (efforts.some((e) => e.id === 'medium') ? 'medium' : efforts[0].id);

  return {
    provider: providerId,
    id: modelId,
    name: found?.name || modelId,
    ...(found?.description ? { description: found.description } : {}),
    inputModalities: ['text'],
    context: {
      contextWindow: found?.contextWindow || (meta?.cliKey === 'codex' ? 872000 : 1000000),
    },
    reasoning: {
      efforts,
      defaultEffort,
    },
  };
}

export async function resolveCliModelArg(providerId, modelId, reasoningEffort) {
  if (providerId !== 'antigravity-cli') return modelId;
  const items = await getRawCatalog(providerId);
  const found = items.find((m) => m.id === modelId);
  if (found && found.variantMap && reasoningEffort && found.variantMap[reasoningEffort]) {
    return found.variantMap[reasoningEffort];
  }
  if (found && found.variantMap && found.defaultEffort && found.variantMap[found.defaultEffort]) {
    return found.variantMap[found.defaultEffort];
  }
  return modelId;
}

/**
 * Returns live cascading engine -> models -> efforts catalog for Multi-Agent Dispatch UI.
 * Respects `~/.harness/state/enabled-models.json` unless `includeDisabled` is true.
 */
export async function getAllDispatchModels(force = false, { includeDisabled = false } = {}) {
  if (force) clearCatalogCache();
  const [omlx, antigravity, codex, kiro, devin, workbuddy] = await Promise.all([
    loadOmlxModels(),
    getRawCatalog('antigravity-cli', force),
    getRawCatalog('codex-cli', force),
    getRawCatalog('kiro-cli', force),
    loadDevinModels(force),
    loadWorkbuddyModels(force),
  ]);

  const maybeFilter = (key, list) => (includeDisabled ? list : filterEnabledModels(key, list));

  const deepseekModels = [
    {
      id: 'deepseek-flash',
      name: 'DeepSeek-V4.1-Flash',
      description: 'DeepSeek 官方主力高速编码模型 · 1M 上下文',
      contextWindow: 1048576,
      efforts: ['low', 'medium', 'high'],
      defaultEffort: 'high',
    },
    {
      id: 'deepseek-v4-pro',
      name: 'DeepSeek-V4-Pro',
      description: 'DeepSeek 官方旗舰深度推理模型 · 1M 上下文',
      contextWindow: 1048576,
      efforts: ['low', 'medium', 'high'],
      defaultEffort: 'high',
    },
  ];

  const rawEngines = {
    'deepseek-apikey': {
      label: 'DeepSeek · API Key 模式',
      shortLabel: 'DS · API Key',
      supportsEffort: true,
      dshNativeOnly: true,
      models: deepseekModels,
    },
    'deepseek-account': {
      label: 'DeepSeek · 账号模式',
      shortLabel: 'DS · 账号',
      supportsEffort: true,
      dshNativeOnly: true,
      models: deepseekModels,
    },
    omlx: {
      label: 'oMLX Local (Apple Silicon · 零成本)',
      supportsEffort: false,
      models: omlx,
    },
    antigravity: {
      label: 'Antigravity CLI (agy)',
      supportsEffort: true,
      models: antigravity.map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description,
        contextWindow: m.contextWindow,
        efforts: m.efforts,
        defaultEffort: m.defaultEffort,
      })),
    },
    codex: {
      label: 'OpenAI Codex CLI (GPT-6)',
      supportsEffort: true,
      models: codex.map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description,
        contextWindow: m.contextWindow,
        efforts: m.efforts,
        defaultEffort: m.defaultEffort,
      })),
    },
    kiro: {
      label: 'AWS Kiro CLI (Pro)',
      supportsEffort: true,
      models: kiro.map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description,
        contextWindow: m.contextWindow,
        efforts: m.efforts,
        defaultEffort: m.defaultEffort,
      })),
    },
    claude: {
      label: 'Claude Code CLI',
      supportsEffort: false,
      models: [
        { id: '', name: 'Claude Code 默认模型', description: '使用 CLI 当前配置', efforts: [] },
        { id: 'claude-opus-4-6', name: 'Claude Opus 4.6', description: '旗舰深度推理', efforts: [] },
        { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', description: '均衡主力编码', efforts: [] },
        { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', description: '轻量快速', efforts: [] },
      ],
    },
    workbuddy: {
      label: 'Tencent WorkBuddy / CodeBuddy',
      supportsEffort: true,
      models: workbuddy,
    },
    opencode: {
      label: 'OpenCode CLI',
      supportsEffort: false,
      models: loadOpencodeModels(),
    },
    devin: {
      label: 'Cognition Devin CLI',
      supportsEffort: true,
      models: devin,
    },
  };

  const wlCfg = loadEnabledModelsConfig();
  const engines = {};
  for (const [k, v] of Object.entries(rawEngines)) {
    const enabled = isEngineEnabled(k, wlCfg);
    if (!includeDisabled && (!enabled || v.dshNativeOnly)) continue;
    const annotated = annotateModelModalities(v.models, k);
    engines[k] = {
      ...v,
      enabled,
      totalCount: annotated.length,
      models: maybeFilter(k, annotated),
    };
  }

  return {
    updatedAt: new Date().toISOString(),
    engines,
  };
}
