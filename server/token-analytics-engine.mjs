/**
 * Multi-Platform Token Analytics Engine (Real Local Data Only)
 *
 * Aggregates genuine token usage across:
 *   1. DeepSeek Harness Ledger (`~/.dsh/storages/cost-meter/ledger.json`)
 *   2. Antigravity IDE + CLI Transcripts (`~/.gemini/antigravity{,-cli}/brain/<id>/.system_generated/logs/transcript.jsonl`)
 *   3. OpenAI Codex Native Sessions (`~/.codex/sessions/<yyyy>/<mm>/<dd>/<id>.jsonl`)
 *   4. Apple Silicon oMLX Local Engine (`~/.omlx/stats.json`)
 *   5. All-in-One CLI Telemetry Journal (`~/.harness/state/token-telemetry.jsonl`)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isEngineEnabled, loadEnabledModelsConfig } from './model-whitelist-engine.mjs';

const HOME = os.homedir();
const STATE_DIR = path.join(HOME, '.harness', 'state');
export const TELEMETRY_JOURNAL_PATH = path.join(STATE_DIR, 'token-telemetry.jsonl');
const AGY_TRANSCRIPT_CACHE_PATH = path.join(STATE_DIR, 'agy-transcript-cache.json');
const CODEX_SESSIONS_CACHE_PATH = path.join(STATE_DIR, 'codex-sessions-cache.json');
const DSH_LEDGER_PATH = path.join(HOME, '.dsh', 'storages', 'cost-meter', 'ledger.json');
const OMLX_STATS_PATH = path.join(HOME, '.omlx', 'stats.json');
const CODEX_SESSIONS_DIR = path.join(HOME, '.codex', 'sessions');
const AGY_BRAIN_DIRS = [
  path.join(HOME, '.gemini', 'antigravity', 'brain'),
  path.join(HOME, '.gemini', 'antigravity-cli', 'brain'),
];

function toLocalDateKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const PLATFORM_STYLES = {
  deepseek: { id: 'deepseek', name: 'DeepSeek', color: '#6366f1' },
  codex: { id: 'codex', name: 'OpenAI Codex', color: '#10b981' },
  antigravity: { id: 'antigravity', name: 'Antigravity', color: '#0ea5e9' },
  kiro: { id: 'kiro', name: 'AWS Kiro', color: '#f59e0b' },
  omlx: { id: 'omlx', name: 'oMLX / MLX Local', color: '#8b5cf6' },
  other: { id: 'other', name: 'Other', color: '#94a3b8' },
};

export function appendTelemetryRecord(record) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const now = new Date();
    const entry = {
      ts: now.toISOString(),
      date: now.toISOString().slice(0, 10),
      ...record,
    };
    fs.appendFileSync(TELEMETRY_JOURNAL_PATH, JSON.stringify(entry) + '\n', 'utf8');
  } catch {
    // Non-fatal
  }
}

function classifyDshProvider(providerKey) {
  const p = String(providerKey || '').toLowerCase();
  if (p.includes('deepseek')) return 'deepseek';
  if (p.includes('omlx') || p.includes('mlx-local') || p.includes('ollama') || p.includes('local')) return 'omlx';
  if (p.includes('antigravity') || p.includes('agy')) return 'antigravity';
  if (p.includes('codex') || p.includes('openai')) return 'codex';
  if (p.includes('kiro')) return 'kiro';
  return 'other';
}

function walkJsonlFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkJsonlFiles(full, out);
    else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(full);
  }
  return out;
}

function readCodexSessionsUsage() {
  const files = walkJsonlFiles(CODEX_SESSIONS_DIR);
  const byDay = new Map();
  const byModel = new Map();
  const total = { input: 0, cacheRead: 0, output: 0, reasoning: 0, calls: 0 };

  let cache = {};
  try {
    if (fs.existsSync(CODEX_SESSIONS_CACHE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CODEX_SESSIONS_CACHE_PATH, 'utf8'));
      if (parsed && parsed.version === 1 && parsed.files && typeof parsed.files === 'object') {
        cache = parsed.files;
      }
    }
  } catch {
    cache = {};
  }

  let cacheDirty = false;
  const activePaths = new Set();

  for (const f of files) {
    let st;
    try {
      st = fs.statSync(f);
      if (!st.isFile()) continue;
    } catch {
      continue;
    }
    activePaths.add(f);

    let entry = cache[f];
    if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
      const base = path.basename(f);
      const dm = /(\d{4}-\d{2}-\d{2})/.exec(base);
      const dateKey = dm ? dm[1] : toLocalDateKey(st.mtimeMs);

      let model = 'gpt-6.2-sol';
      let maxUsage = null;
      let turnCount = 0;

      try {
        const lines = fs.readFileSync(f, 'utf8').split('\n');
        for (const line of lines) {
          if (!line || line[0] !== '{') continue;
          if (!line.includes('turn_context') && !line.includes('token_count')) continue;
          try {
            const obj = JSON.parse(line);
            if (obj.type === 'turn_context' && obj.payload?.model) {
              model = String(obj.payload.model);
            } else if (obj.type === 'event_msg' && obj.payload?.type === 'token_count') {
              const tu = obj.payload?.info?.total_token_usage;
              if (tu && typeof tu.total_tokens === 'number') {
                if (!maxUsage || tu.total_tokens >= maxUsage.total_tokens) {
                  maxUsage = tu;
                }
                turnCount++;
              }
            }
          } catch {}
        }
      } catch {
        continue;
      }

      if (maxUsage) {
        const cacheRead = Math.max(0, Number(maxUsage.cached_input_tokens) || 0);
        const rawIn = Math.max(0, Number(maxUsage.input_tokens) || 0);
        entry = {
          mtimeMs: st.mtimeMs,
          size: st.size,
          dateKey,
          model,
          input: Math.max(0, rawIn - cacheRead),
          cacheRead,
          output: Math.max(0, Number(maxUsage.output_tokens) || 0),
          reasoning: Math.max(0, Number(maxUsage.reasoning_output_tokens) || 0),
          calls: Math.max(1, turnCount),
        };
      } else {
        entry = { mtimeMs: st.mtimeMs, size: st.size, empty: true };
      }
      cache[f] = entry;
      cacheDirty = true;
    }

    if (entry.empty) continue;

    total.input += entry.input;
    total.cacheRead += entry.cacheRead;
    total.output += entry.output;
    total.reasoning += entry.reasoning;
    total.calls += entry.calls;

    const dEntry = byDay.get(entry.dateKey) || { input: 0, cacheRead: 0, output: 0, calls: 0 };
    dEntry.input += entry.input;
    dEntry.cacheRead += entry.cacheRead;
    dEntry.output += entry.output;
    dEntry.calls += entry.calls;
    byDay.set(entry.dateKey, dEntry);

    const mKey = `codex::${entry.model}`;
    const mEntry = byModel.get(mKey) || { platform: 'codex', model: entry.model, input: 0, cacheRead: 0, output: 0, calls: 0, costCny: 0 };
    mEntry.input += entry.input;
    mEntry.cacheRead += entry.cacheRead;
    mEntry.output += entry.output;
    mEntry.calls += entry.calls;
    byModel.set(mKey, mEntry);
  }

  for (const cachedPath of Object.keys(cache)) {
    if (!activePaths.has(cachedPath)) {
      delete cache[cachedPath];
      cacheDirty = true;
    }
  }

  if (cacheDirty) {
    try {
      fs.mkdirSync(STATE_DIR, { recursive: true });
      fs.writeFileSync(
        CODEX_SESSIONS_CACHE_PATH,
        JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), files: cache }),
        'utf8',
      );
    } catch {}
  }

  return { total, byDay, byModel, sessionCount: files.length };
}

function readAntigravityTranscriptsUsage() {
  const byDay = new Map();
  const byModel = new Map();
  const total = { input: 0, cacheRead: 0, output: 0, calls: 0 };

  let cache = {};
  try {
    if (fs.existsSync(AGY_TRANSCRIPT_CACHE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(AGY_TRANSCRIPT_CACHE_PATH, 'utf8'));
      if (parsed && parsed.version === 1 && parsed.files && typeof parsed.files === 'object') {
        cache = parsed.files;
      }
    }
  } catch {
    cache = {};
  }

  let cacheDirty = false;
  const activePaths = new Set();
  let fileCount = 0;

  for (const root of AGY_BRAIN_DIRS) {
    if (!fs.existsSync(root)) continue;
    let convDirs = [];
    try {
      convDirs = fs.readdirSync(root);
    } catch {
      continue;
    }
    for (const convId of convDirs) {
      const fPath = path.join(root, convId, '.system_generated', 'logs', 'transcript.jsonl');
      let st;
      try {
        st = fs.statSync(fPath);
        if (!st.isFile()) continue;
      } catch {
        continue;
      }
      fileCount++;
      activePaths.add(fPath);

      let entry = cache[fPath];
      if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
        const fDays = {};
        const fModels = {};
        let lastModel = '';
        try {
          const lines = fs.readFileSync(fPath, 'utf8').split('\n');
          for (const line of lines) {
            if (!line || line[0] !== '{' || !line.includes('input_tokens')) continue;
            try {
              const obj = JSON.parse(line);
              if (obj.type !== 'PLANNER_RESPONSE' && obj.type !== 'CHECKPOINT') continue;
              // Antigravity transcript `input_tokens` is ALREADY uncached (disjoint from `cache_read_tokens`).
              const uncachedIn = Math.max(0, Number(obj.input_tokens) || 0);
              const cacheRead = Math.max(0, Number(obj.cache_read_tokens) || 0);
              const output = Math.max(0, Number(obj.output_tokens) || 0);
              if (uncachedIn + cacheRead + output <= 0) continue;

              const dateKey = obj.created_at ? toLocalDateKey(obj.created_at) : toLocalDateKey(st.mtimeMs);
              if (obj.model) lastModel = String(obj.model);
              const modelName = obj.model
                ? String(obj.model)
                : obj.type === 'CHECKPOINT'
                  ? (lastModel || 'antigravity-checkpoint')
                  : (lastModel || 'antigravity-default');

              const dCur = fDays[dateKey] || (fDays[dateKey] = { input: 0, cacheRead: 0, output: 0, calls: 0 });
              dCur.input += uncachedIn;
              dCur.cacheRead += cacheRead;
              dCur.output += output;
              dCur.calls += 1;

              const mCur = fModels[modelName] || (fModels[modelName] = { input: 0, cacheRead: 0, output: 0, calls: 0 });
              mCur.input += uncachedIn;
              mCur.cacheRead += cacheRead;
              mCur.output += output;
              mCur.calls += 1;
            } catch {}
          }
        } catch {}

        entry = { mtimeMs: st.mtimeMs, size: st.size, byDay: fDays, byModel: fModels };
        cache[fPath] = entry;
        cacheDirty = true;
      }

      for (const [dateKey, dv] of Object.entries(entry.byDay || {})) {
        total.input += dv.input || 0;
        total.cacheRead += dv.cacheRead || 0;
        total.output += dv.output || 0;
        total.calls += dv.calls || 0;
        const cur = byDay.get(dateKey) || { input: 0, cacheRead: 0, output: 0, calls: 0 };
        cur.input += dv.input || 0;
        cur.cacheRead += dv.cacheRead || 0;
        cur.output += dv.output || 0;
        cur.calls += dv.calls || 0;
        byDay.set(dateKey, cur);
      }

      for (const [modelName, mv] of Object.entries(entry.byModel || {})) {
        const mKey = `antigravity::${modelName}`;
        const cur = byModel.get(mKey) || {
          platform: 'antigravity',
          model: modelName,
          input: 0,
          cacheRead: 0,
          output: 0,
          calls: 0,
          costCny: 0,
        };
        cur.input += mv.input || 0;
        cur.cacheRead += mv.cacheRead || 0;
        cur.output += mv.output || 0;
        cur.calls += mv.calls || 0;
        byModel.set(mKey, cur);
      }
    }
  }

  for (const cachedPath of Object.keys(cache)) {
    if (!activePaths.has(cachedPath)) {
      delete cache[cachedPath];
      cacheDirty = true;
    }
  }

  if (cacheDirty) {
    try {
      fs.mkdirSync(STATE_DIR, { recursive: true });
      fs.writeFileSync(
        AGY_TRANSCRIPT_CACHE_PATH,
        JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), files: cache }),
        'utf8',
      );
    } catch {}
  }

  return { total, byDay, byModel, fileCount };
}

function readOmlxUsage() {
  const out = {
    input: 0,
    cacheRead: 0,
    output: 0,
    calls: 0,
    avgTps: 0,
    byModel: new Map(),
  };
  try {
    if (!fs.existsSync(OMLX_STATS_PATH)) return out;
    const st = JSON.parse(fs.readFileSync(OMLX_STATS_PATH, 'utf8'));
    const rawPrompt = Math.max(0, Number(st.total_prompt_tokens) || 0);
    const cached = Math.max(0, Number(st.total_cached_tokens) || 0);
    const comp = Math.max(0, Number(st.total_completion_tokens) || 0);
    const genSec = Number(st.total_generation_duration) || 0;
    out.input = Math.max(0, rawPrompt - cached);
    out.cacheRead = cached;
    out.output = comp;
    out.calls = Math.max(0, Number(st.total_requests) || 0);
    out.avgTps = genSec > 0 ? Number((comp / genSec).toFixed(1)) : 0;

    for (const [mName, mv] of Object.entries(st.per_model || {})) {
      const rp = Math.max(0, Number(mv.prompt_tokens) || 0);
      const rc = Math.max(0, Number(mv.cached_tokens) || 0);
      const co = Math.max(0, Number(mv.completion_tokens) || 0);
      const reqs = Math.max(0, Number(mv.requests) || 0);
      out.byModel.set(`omlx::${mName}`, {
        platform: 'omlx',
        model: mName,
        input: Math.max(0, rp - rc),
        cacheRead: rc,
        output: co,
        calls: reqs,
        costCny: 0,
      });
    }
  } catch {}
  return out;
}

function readTelemetryJournal() {
  const rows = [];
  try {
    if (!fs.existsSync(TELEMETRY_JOURNAL_PATH)) return rows;
    const lines = fs.readFileSync(TELEMETRY_JOURNAL_PATH, 'utf8').split('\n');
    for (const line of lines) {
      if (!line.trim()) continue;
      try { rows.push(JSON.parse(line)); } catch {}
    }
  } catch {}
  return rows;
}

function addToBucket(map, key, template, delta) {
  const cur = map.get(key) || { ...template, input: 0, cacheRead: 0, output: 0, calls: 0, costCny: 0 };
  cur.input += delta.input || 0;
  cur.cacheRead += delta.cacheRead || 0;
  cur.output += delta.output || 0;
  cur.calls += delta.calls || 0;
  cur.costCny += delta.costCny || 0;
  map.set(key, cur);
}

const analyticsMemo = new Map();
const ANALYTICS_MEMO_TTL_MS = 12_000;

export function getTokenAnalytics(daysRange = 14, force = false) {
  const wlCfg = loadEnabledModelsConfig();
  const memoKey = `${daysRange}::${wlCfg.updatedAt || ''}`;
  const memoHit = analyticsMemo.get(memoKey);
  if (!force && memoHit && Date.now() - memoHit.at < ANALYTICS_MEMO_TTL_MS) {
    return memoHit.data;
  }
  // Antigravity is strictly local read-only transcript observability (zero CLI execution),
  // so its local transcript stats remain visible even without an executable engine toggle.
  const platEnabled = (p) => (p === 'antigravity' ? true : isEngineEnabled(p, wlCfg));
  const platformMap = new Map();
  const dailyMap = new Map();
  const modelMap = new Map();

  const ensureDay = (dateKey) => {
    let d = dailyMap.get(dateKey);
    if (!d) {
      d = { date: dateKey, totalTokens: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, calls: 0, costCny: 0, byPlatform: {} };
      dailyMap.set(dateKey, d);
    }
    return d;
  };

  const recordDayPlatform = (dateKey, platform, { input = 0, cacheRead = 0, output = 0, calls = 0, costCny = 0 }) => {
    if (!platEnabled(platform)) return;
    const tok = input + cacheRead + output;
    if (tok <= 0 && calls <= 0) return;
    const d = ensureDay(dateKey);
    d.totalTokens += tok;
    d.inputTokens += input;
    d.cacheReadTokens += cacheRead;
    d.outputTokens += output;
    d.calls += calls;
    d.costCny += costCny;
    d.byPlatform[platform] = (d.byPlatform[platform] || 0) + tok;
  };

  // 1. DeepSeek Harness Cost-Meter Ledger (multi-day ground truth)
  const dshHasPlatforms = new Set();
  try {
    if (fs.existsSync(DSH_LEDGER_PATH)) {
      const led = JSON.parse(fs.readFileSync(DSH_LEDGER_PATH, 'utf8'));
      const fx = Number(led?.config?.exchangeRate) || 7.2;
      const days = led.days || {};
      for (const [dateKey, dv] of Object.entries(days)) {
        const byPM = dv.byProviderModel || {};
        const entries = Object.entries(byPM);
        if (entries.length > 0) {
          for (const [pmKey, mv] of entries) {
            const [rawProv, ...rest] = pmKey.split(':');
            const modelName = rest.join(':') || rawProv;
            const plat = classifyDshProvider(rawProv);
            if (!platEnabled(plat)) continue;
            dshHasPlatforms.add(plat);
            const delta = {
              input: Math.max(0, Number(mv.input) || 0),
              cacheRead: Math.max(0, Number(mv.cacheRead) || 0),
              output: Math.max(0, Number(mv.output) || 0),
              calls: Math.max(0, Number(mv.calls) || 0),
              costCny: Math.max(0, Number(mv.costCny ?? (Number(mv.cost || 0) * fx)) || 0),
            };
            addToBucket(platformMap, plat, PLATFORM_STYLES[plat] || PLATFORM_STYLES.other, delta);
            addToBucket(modelMap, `${plat}::${modelName}`, { platform: plat, model: modelName }, delta);
            recordDayPlatform(dateKey, plat, delta);
          }
        } else if ((dv.input || 0) + (dv.cacheRead || 0) + (dv.output || 0) > 0 && platEnabled('deepseek')) {
          const delta = {
            input: Math.max(0, Number(dv.input) || 0),
            cacheRead: Math.max(0, Number(dv.cacheRead) || 0),
            output: Math.max(0, Number(dv.output) || 0),
            calls: Math.max(0, Number(dv.calls) || 0),
            costCny: Math.max(0, Number(dv.costCny ?? (Number(dv.cost || 0) * fx)) || 0),
          };
          addToBucket(platformMap, 'deepseek', PLATFORM_STYLES.deepseek, delta);
          recordDayPlatform(dateKey, 'deepseek', delta);
        }
      }
    }
  } catch {}

  // 2. Antigravity IDE + CLI Transcripts (`~/.gemini/antigravity{,-cli}/brain/*/transcript.jsonl`)
  const agy = platEnabled('antigravity')
    ? readAntigravityTranscriptsUsage()
    : { total: { input: 0, cacheRead: 0, output: 0, calls: 0 }, byDay: new Map(), byModel: new Map(), fileCount: 0 };
  if (platEnabled('antigravity') && agy.total.input + agy.total.cacheRead + agy.total.output > 0) {
    addToBucket(platformMap, 'antigravity', PLATFORM_STYLES.antigravity, { ...agy.total, costCny: 0 });
    for (const [dateKey, dv] of agy.byDay.entries()) {
      recordDayPlatform(dateKey, 'antigravity', { ...dv, costCny: 0 });
    }
    for (const [mKey, mv] of agy.byModel.entries()) {
      addToBucket(modelMap, mKey, { platform: 'antigravity', model: mv.model }, mv);
    }
  }

  // 3. Codex Native Sessions (`~/.codex/sessions/**/*.jsonl`)
  const codex = platEnabled('codex')
    ? readCodexSessionsUsage()
    : { total: { input: 0, cacheRead: 0, output: 0, reasoning: 0, calls: 0 }, byDay: new Map(), byModel: new Map(), sessionCount: 0 };
  if (platEnabled('codex') && codex.total.input + codex.total.cacheRead + codex.total.output > 0) {
    addToBucket(platformMap, 'codex', PLATFORM_STYLES.codex, { ...codex.total, costCny: 0 });
    for (const [dateKey, dv] of codex.byDay.entries()) {
      recordDayPlatform(dateKey, 'codex', { ...dv, costCny: 0 });
    }
    for (const [mKey, mv] of codex.byModel.entries()) {
      addToBucket(modelMap, mKey, { platform: 'codex', model: mv.model }, mv);
    }
  }

  // 4. oMLX Local Engine (`~/.omlx/stats.json`)
  const omlx = platEnabled('omlx')
    ? readOmlxUsage()
    : { input: 0, cacheRead: 0, output: 0, calls: 0, avgTps: 0, byModel: new Map() };
  if (platEnabled('omlx') && omlx.input + omlx.cacheRead + omlx.output > 0) {
    addToBucket(platformMap, 'omlx', PLATFORM_STYLES.omlx, {
      input: omlx.input,
      cacheRead: omlx.cacheRead,
      output: omlx.output,
      calls: omlx.calls,
      costCny: 0,
    });
    const todayKey = toLocalDateKey(new Date());
    recordDayPlatform(todayKey, 'omlx', {
      input: omlx.input,
      cacheRead: omlx.cacheRead,
      output: omlx.output,
      calls: omlx.calls,
      costCny: 0,
    });
    for (const [mKey, mv] of omlx.byModel.entries()) {
      addToBucket(modelMap, mKey, { platform: 'omlx', model: mv.model }, mv);
    }
  }

  // 5. All-in-One CLI Telemetry Journal (Kiro & Dispatch turns not already captured in native transcripts)
  const journalRows = readTelemetryJournal();
  for (const r of journalRows) {
    const plat = r.platform || classifyDshProvider(r.provider);
    if (!platEnabled(plat)) continue;
    if (plat === 'codex' && r.source === 'dsh-adapter') continue; // Codex sessions JSONL already counts Codex turns
    if (plat === 'antigravity' && agy.fileCount > 0 && (r.source === 'dsh-adapter' || r.source === 'dispatch')) continue; // Antigravity transcripts already capture CLI runs
    const delta = {
      input: Math.max(0, Number(r.inputTokens) || 0),
      cacheRead: Math.max(0, Number(r.cacheReadTokens) || 0),
      output: Math.max(0, Number(r.outputTokens) || 0),
      calls: 1,
      costCny: 0,
    };
    addToBucket(platformMap, plat, PLATFORM_STYLES[plat] || PLATFORM_STYLES.other, delta);
    if (r.model) {
      addToBucket(modelMap, `${plat}::${r.model}`, { platform: plat, model: r.model }, delta);
    }
    recordDayPlatform(r.date || toLocalDateKey(new Date()), plat, delta);
  }

  // Assemble summary & rankings
  let grandTotal = 0;
  let grandInput = 0;
  let grandCacheRead = 0;
  let grandOutput = 0;
  let grandCalls = 0;
  let grandCostCny = 0;
  let localFreeTokens = 0;

  const byPlatform = [...platformMap.values()]
    .map((p) => {
      const totalTokens = p.input + p.cacheRead + p.output;
      const inTotal = p.input + p.cacheRead;
      const cacheHitRate = inTotal > 0 ? Number(((p.cacheRead / inTotal) * 100).toFixed(1)) : 0;
      grandTotal += totalTokens;
      grandInput += p.input;
      grandCacheRead += p.cacheRead;
      grandOutput += p.output;
      grandCalls += p.calls;
      grandCostCny += p.costCny;
      if (p.id === 'omlx') localFreeTokens += totalTokens;
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        inputTokens: p.input,
        cacheReadTokens: p.cacheRead,
        outputTokens: p.output,
        totalTokens,
        calls: p.calls,
        cacheHitRate,
        costCny: Number(p.costCny.toFixed(4)),
      };
    })
    .filter((p) => p.totalTokens > 0 || p.calls > 0)
    .sort((a, b) => b.totalTokens - a.totalTokens)
    .map((p) => ({
      ...p,
      sharePercent: grandTotal > 0 ? Number(((p.totalTokens / grandTotal) * 100).toFixed(1)) : 0,
    }));

  const topModels = [...modelMap.values()]
    .map((m) => {
      const totalTokens = m.input + m.cacheRead + m.output;
      const inTotal = m.input + m.cacheRead;
      return {
        platform: m.platform,
        platformName: PLATFORM_STYLES[m.platform]?.name || m.platform,
        platformColor: PLATFORM_STYLES[m.platform]?.color || '#94a3b8',
        model: m.model,
        calls: m.calls,
        inputTokens: m.input,
        cacheReadTokens: m.cacheRead,
        outputTokens: m.output,
        totalTokens,
        cacheHitRate: inTotal > 0 ? Number(((m.cacheRead / inTotal) * 100).toFixed(1)) : 0,
        costCny: Number((m.costCny || 0).toFixed(4)),
      };
    })
    .filter((m) => m.totalTokens > 0 || m.calls > 0)
    .sort((a, b) => b.totalTokens - a.totalTokens)
    .slice(0, 15);

  const allSortedDays = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  const limit = Number(daysRange);
  const dailyTrend = limit > 0 && allSortedDays.length > limit ? allSortedDays.slice(-limit) : allSortedDays;

  const todayKey = toLocalDateKey(new Date());
  const latestDayEntry = dailyMap.get(todayKey) || allSortedDays[allSortedDays.length - 1] || null;
  const totalInAll = grandInput + grandCacheRead;

  const result = {
    updatedAt: new Date().toISOString(),
    sources: {
      dshLedgerDays: allSortedDays.length,
      antigravityTranscripts: agy.fileCount,
      codexSessions: codex.sessionCount,
      omlxRequests: omlx.calls,
      journalRecords: journalRows.length,
    },
    summary: {
      totalTokens: grandTotal,
      totalInput: grandInput,
      totalCacheRead: grandCacheRead,
      totalOutput: grandOutput,
      totalCalls: grandCalls,
      overallCacheHitRate: totalInAll > 0 ? Number(((grandCacheRead / totalInAll) * 100).toFixed(1)) : 0,
      latestActiveDate: latestDayEntry?.date || todayKey,
      latestDayTokens: latestDayEntry?.totalTokens || 0,
      latestDayCalls: latestDayEntry?.calls || 0,
      localFreeTokens,
      localSharePercent: grandTotal > 0 ? Number(((localFreeTokens / grandTotal) * 100).toFixed(2)) : 0,
      totalCostCny: Number(grandCostCny.toFixed(2)),
      omlxAvgTps: omlx.avgTps,
    },
    byPlatform,
    dailyTrend,
    topModels,
  };
  analyticsMemo.set(memoKey, { at: Date.now(), data: result });
  if (analyticsMemo.size > 16) analyticsMemo.clear();
  return result;
}
