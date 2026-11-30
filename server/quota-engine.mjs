import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { isEngineEnabled, loadEnabledModelsConfig, normalizeEngineKey } from './model-whitelist-engine.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOME = os.homedir();

export const SUBSCRIPTIONS_FILE = path.resolve(__dirname, '../harness/quota/subscriptions.json');
export const SUBSCRIPTIONS_TEMPLATE_FILE = path.resolve(__dirname, '../harness/quota/subscriptions.example.json');
const OMLX_SETTINGS_PATH = path.join(HOME, '.omlx', 'settings.json');

function readOmlxSettingsSafe() {
  try {
    if (fs.existsSync(OMLX_SETTINGS_PATH)) {
      return JSON.parse(fs.readFileSync(OMLX_SETTINGS_PATH, 'utf8'));
    }
  } catch {}
  return null;
}

export function resolveOmlxBase() {
  if (process.env.OMLX_BASE_URL) return process.env.OMLX_BASE_URL.replace(/\/+$/, '');
  const s = readOmlxSettingsSafe();
  const host = s?.server?.host && s.server.host !== '0.0.0.0' ? s.server.host : '127.0.0.1';
  const port = Number(s?.server?.port) || 8001;
  return `http://${host}:${port}/v1`;
}

export function getOmlxApiKey() {
  if (process.env.OMLX_API_KEY) return String(process.env.OMLX_API_KEY).trim();
  const s = readOmlxSettingsSafe();
  if (s?.auth?.api_key) return String(s.auth.api_key).trim();
  return 'omlx-local';
}

export const OMLX_BASE = resolveOmlxBase();

function discoverNvmBins() {
  const nvmDir = path.join(HOME, '.nvm', 'versions', 'node');
  try {
    if (!fs.existsSync(nvmDir)) return [];
    return fs
      .readdirSync(nvmDir)
      .filter((v) => v.startsWith('v'))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map((v) => path.join(nvmDir, v, 'bin'));
  } catch {
    return [];
  }
}

export const AUGMENTED_PATH = [
  ...new Set(
    [
      path.dirname(process.execPath),
      path.join(HOME, '.local/bin'),
      path.join(HOME, '.gemini/bin'),
      path.join(HOME, '.volta/bin'),
      path.join(HOME, '.fnm/current/bin'),
      path.join(HOME, '.cargo/bin'),
      ...discoverNvmBins(),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      ...(process.env.PATH || '').split(':'),
    ].filter(Boolean)
  ),
].join(':');

function loadSubscriptionsConfig() {
  try {
    if (!fs.existsSync(SUBSCRIPTIONS_FILE) && fs.existsSync(SUBSCRIPTIONS_TEMPLATE_FILE)) {
      fs.mkdirSync(path.dirname(SUBSCRIPTIONS_FILE), { recursive: true });
      fs.copyFileSync(SUBSCRIPTIONS_TEMPLATE_FILE, SUBSCRIPTIONS_FILE);
    }
    return JSON.parse(fs.readFileSync(SUBSCRIPTIONS_FILE, 'utf8'));
  } catch {
    try {
      return JSON.parse(fs.readFileSync(SUBSCRIPTIONS_TEMPLATE_FILE, 'utf8'));
    } catch {
      return { version: 2, subscriptions: [] };
    }
  }
}

function writeSubscriptionsConfig(cfg) {
  cfg.updatedAt = new Date().toISOString();
  fs.writeFileSync(SUBSCRIPTIONS_FILE, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
}

export function formatResetCountdown(resetAtIso) {
  if (!resetAtIso) return null;
  const diffMs = new Date(resetAtIso).getTime() - Date.now();
  if (!Number.isFinite(diffMs)) return null;
  if (diffMs <= 0) return '即将重置';
  const totalMin = Math.round(diffMs / 60_000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `Resets in ${days}d ${hours}h`;
  if (hours > 0) return `Resets in ${hours}h ${mins}m`;
  return `Resets in ${mins}m`;
}

export function saveManualQuota(id, { remainingPercent, resetAt, windowHours, monthlyCostUsd, windowId, resetInHours }) {
  const cfg = loadSubscriptionsConfig();
  const item = cfg.subscriptions.find((s) => s.id === id);
  if (!item) throw new Error(`Unknown subscription id: ${id}`);
  item.manual = item.manual || {};

  let computedResetAt = resetAt;
  if (resetInHours !== undefined && resetInHours !== null && resetInHours !== '') {
    const hrs = Number(resetInHours);
    if (Number.isFinite(hrs) && hrs > 0) {
      computedResetAt = new Date(Date.now() + hrs * 3600_000).toISOString();
    }
  }

  if (windowId && Array.isArray(item.manual.windows)) {
    const w = item.manual.windows.find((x) => x.id === windowId);
    if (w) {
      if (remainingPercent !== undefined && remainingPercent !== null && remainingPercent !== '') {
        w.remainingPercent = Math.max(0, Math.min(100, Number(remainingPercent)));
      }
      if (computedResetAt !== undefined) w.resetAt = computedResetAt || null;
      if (windowHours !== undefined && windowHours !== null && windowHours !== '') {
        w.windowHours = Math.max(1, Number(windowHours));
      }
      // Sync primary item summary with weekly/first window
      const primary = item.manual.windows.find((x) => x.id === 'weekly') || item.manual.windows[0];
      if (primary) {
        item.manual.remainingPercent = primary.remainingPercent;
        item.manual.resetAt = primary.resetAt || null;
        item.manual.windowHours = primary.windowHours || 168;
      }
      writeSubscriptionsConfig(cfg);
      return item;
    }
  }

  if (remainingPercent !== undefined && remainingPercent !== null && remainingPercent !== '') {
    item.manual.remainingPercent = Math.max(0, Math.min(100, Number(remainingPercent)));
    if (Array.isArray(item.manual.windows) && item.manual.windows[0]) {
      item.manual.windows[0].remainingPercent = item.manual.remainingPercent;
    }
  }
  if (computedResetAt !== undefined) {
    item.manual.resetAt = computedResetAt || null;
    if (Array.isArray(item.manual.windows) && item.manual.windows[0]) {
      item.manual.windows[0].resetAt = item.manual.resetAt;
    }
  }
  if (windowHours !== undefined && windowHours !== null && windowHours !== '') {
    item.manual.windowHours = Math.max(1, Number(windowHours));
  }
  if (monthlyCostUsd !== undefined && monthlyCostUsd !== null && monthlyCostUsd !== '') {
    item.monthlyCostUsd = Math.max(0, Number(monthlyCostUsd));
  }
  writeSubscriptionsConfig(cfg);
  return item;
}

async function runCodexBar(provider, source = 'auto', timeoutMs = 8000) {
  try {
    const args = ['usage', '--provider', provider, '--json'];
    if (source && source !== 'auto') args.push('--source', source);
    const { stdout } = await execFileAsync('codexbar', args, {
      timeout: timeoutMs,
      env: { ...process.env, PATH: AUGMENTED_PATH },
      maxBuffer: 2 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout);
    const entry = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!entry || entry.error) return { ok: false, error: entry?.error?.message || 'no data' };
    return { ok: true, data: entry };
  } catch (err) {
    return { ok: false, error: err.killed ? 'timeout' : (err.message || 'exec failed').slice(0, 140) };
  }
}

async function probeOmlx() {
  const base = resolveOmlxBase();
  const out = { online: false, endpoint: base, models: [], stats: null };
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 2200);
    const key = getOmlxApiKey();
    const res = await fetch(`${base}/models`, {
      headers: key ? { Authorization: `Bearer ${key}` } : undefined,
      signal: controller.signal,
    });
    clearTimeout(t);
    if (res.ok) {
      const json = await res.json();
      out.online = true;
      out.models = (json.data || []).map((m) => ({
        id: m.id,
        type: m.model_type || 'llm',
        maxModelLen: m.max_model_len || null,
      }));
    }
  } catch {
    out.online = false;
  }
  try {
    const statsPath = path.join(HOME, '.omlx', 'stats.json');
    if (fs.existsSync(statsPath)) {
      const st = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
      const totalPrompt = st.total_prompt_tokens || 0;
      const totalCached = st.total_cached_tokens || 0;
      out.stats = {
        totalRequests: st.total_requests || 0,
        totalPromptTokens: totalPrompt,
        totalCompletionTokens: st.total_completion_tokens || 0,
        totalCachedTokens: totalCached,
        cacheHitRate: totalPrompt > 0 ? Number(((totalCached / totalPrompt) * 100).toFixed(1)) : 0,
      };
    }
  } catch {}
  return out;
}

function readDshCostMeterSummary() {
  try {
    const p = path.join(HOME, '.dsh', 'storages', 'cost-meter', 'ledger.json');
    if (!fs.existsSync(p)) return null;
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    const days = raw.days || {};
    const dayKeys = Object.keys(days).sort();
    const latestDay = dayKeys.length ? dayKeys[dayKeys.length - 1] : null;
    const latest = latestDay ? days[latestDay] : null;
    const input = Number(latest?.input || 0);
    const cacheRead = Number(latest?.cacheRead || 0);
    const output = Number(latest?.output || 0);
    const totalIn = input + cacheRead;
    const cacheHitRate = totalIn > 0 ? Number(((cacheRead / totalIn) * 100).toFixed(1)) : 0;
    const bal = raw.balanceRef || raw.config?.balance || null;
    return {
      latestDay,
      daysTracked: dayKeys.length,
      balance: bal && typeof bal.total === 'number' ? { total: bal.total, currency: bal.currency || 'CNY' } : null,
      latestSummary: latest
        ? {
            costUsd: Number(latest.cost || 0),
            costCny: Number(latest.costCny ?? (Number(latest.cost || 0) * (raw.config?.exchangeRate || 7.2))),
            calls: Number(latest.calls || 0),
            input,
            cacheRead,
            output,
            totalTokens: input + cacheRead + output,
            cacheHitRate,
          }
        : null,
    };
  } catch {
    return null;
  }
}

function computeUrgency(remainingPercent, resetAtIso, windowHours) {
  if (remainingPercent === null || remainingPercent === undefined) {
    return { urgency: null, hoursLeft: null, status: 'unknown', label: '待校准' };
  }
  let hoursLeft = null;
  if (resetAtIso) {
    const diffMs = new Date(resetAtIso).getTime() - Date.now();
    hoursLeft = Math.max(0, Number((diffMs / 3600000).toFixed(1)));
  }
  const win = windowHours || 168;
  const leftRatio = hoursLeft !== null ? Math.max(0.05, Math.min(1, hoursLeft / win)) : 0.5;
  const urgency = Number(((remainingPercent / 100) / leftRatio).toFixed(2));
  let status = 'healthy';
  let label = '余量健康';
  if (remainingPercent <= 5) {
    status = 'exhausted';
    label = '已耗尽 / 建议切换';
  } else if (remainingPercent < 15 || urgency < 0.35) {
    status = 'conserve';
    label = '临近限流 / 保护中';
  } else if (urgency >= 1.3 && remainingPercent >= 25) {
    status = 'priority_burn';
    label = '优先消耗（防浪费）';
  }
  return { urgency, hoursLeft, status, label };
}

function formatCompactTokens(n) {
  if (!n || n <= 0) return '0';
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

let cachedSnapshot = null;
let refreshInFlight = null;

const lastLiveProviderData = new Map();

function applyEnabledEngineFilter(rawSnap) {
  if (!rawSnap) return rawSnap;
  const wlCfg = loadEnabledModelsConfig();
  const enabledItems = (rawSnap.items || []).filter((it) => {
    const normKey = normalizeEngineKey(it.id);
    // Antigravity is strictly local read-only manual quota tracking (no executable toggle in Model Management)
    if (normKey === 'antigravity') return true;
    return isEngineEnabled(normKey, wlCfg);
  });
  const burnCandidates = enabledItems
    .filter((i) => i.id !== 'omlx' && i.remainingPercent !== null && i.remainingPercent >= 15)
    .sort((a, b) => (b.urgency ?? 0) - (a.urgency ?? 0));

  const fallbackName = burnCandidates[0]?.name || enabledItems[0]?.name || '暂无已启用平台';
  const omlxEnabled = isEngineEnabled('omlx', wlCfg);
  const recommendations = [
    {
      workflow: '产品调研与报告',
      primary: burnCandidates.find((x) => ['antigravity-gemini', 'deepseek', 'workbuddy'].includes(x.id))?.name || fallbackName,
      reason: '长上下文调研 + 多模态原型 + 离线 HTML 交付',
    },
    {
      workflow: '产品设计与原型',
      primary: burnCandidates.find((x) => ['antigravity-claude', 'claude', 'kiro'].includes(x.id))?.name || fallbackName,
      reason: '高保真架构/SVG 原型 + Spec 拆解',
    },
    {
      workflow: '软件开发与重构',
      primary: burnCandidates[0]
        ? `${burnCandidates[0].name} (余量 ${burnCandidates[0].remainingPercent}% · 紧迫度 ${burnCandidates[0].urgency ?? '-'})`
        : fallbackName,
      reason: '优先消耗即将重置的高剩余订阅窗口，避免月费浪费',
    },
    ...(omlxEnabled
      ? [{
          workflow: '涉密代码与 Diff 初审',
          primary: rawSnap.omlx?.online
            ? `oMLX · ${(rawSnap.omlx.models?.find((m) => m.type !== 'embedding')?.id || rawSnap.omlx.models?.[0]?.id || '本地模型')} (本地零成本)`
            : 'oMLX 未运行（请启动 omlx）',
          reason: '本地 Apple Silicon 算力 + SSD 分层 KV Cache，隐私不出本机',
        }]
      : []),
  ];

  return {
    ...rawSnap,
    items: enabledItems,
    topPriorityBurn: burnCandidates[0] || null,
    recommendations,
  };
}

export async function refreshQuotaSnapshot() {
  const cfg = loadSubscriptionsConfig();
  const wlCfg = loadEnabledModelsConfig();
  const [omlx, codexResRaw, kiroResRaw] = await Promise.all([
    isEngineEnabled('omlx', wlCfg) ? probeOmlx() : Promise.resolve({ online: false, endpoint: OMLX_BASE, models: [], stats: null }),
    isEngineEnabled('codex', wlCfg) ? runCodexBar('codex', 'oauth', 12000) : Promise.resolve({ ok: false, error: 'disabled' }),
    isEngineEnabled('kiro', wlCfg) ? runCodexBar('kiro', 'cli', 16000) : Promise.resolve({ ok: false, error: 'disabled' }),
  ]);
  if (codexResRaw.ok) lastLiveProviderData.set('codex', codexResRaw);
  if (kiroResRaw.ok) lastLiveProviderData.set('kiro', kiroResRaw);
  const codexRes = codexResRaw.ok ? codexResRaw : (lastLiveProviderData.get('codex') || codexResRaw);
  const kiroRes = kiroResRaw.ok ? kiroResRaw : (lastLiveProviderData.get('kiro') || kiroResRaw);
  const dshMeter = readDshCostMeterSummary();

  const items = cfg.subscriptions.map((sub) => {
    let remainingPercent = sub.manual?.remainingPercent ?? null;
    let usedPercent = remainingPercent !== null ? Number((100 - remainingPercent).toFixed(1)) : null;
    let resetAt = sub.manual?.resetAt || null;
    let windowHours = sub.manual?.windowHours || 168;
    let dataSource = 'manual';
    let detail = '';
    let windows = Array.isArray(sub.manual?.windows)
      ? sub.manual.windows.map((w) => ({
          id: w.id,
          label: w.label,
          remainingPercent: w.remainingPercent,
          resetsAt: w.resetAt || null,
          resetText: formatResetCountdown(w.resetAt),
          windowHours: w.windowHours || 168,
          source: 'manual',
        }))
      : [];

    if (sub.id === 'omlx') {
      remainingPercent = omlx.online ? 100 : 0;
      usedPercent = 0;
      dataSource = 'live-omlx';
      detail = omlx.online
        ? `在线 · ${omlx.models.length} 模型 · KV命中率 ${omlx.stats?.cacheHitRate ?? 0}% · 累计 ${formatCompactTokens((omlx.stats?.totalPromptTokens || 0) + (omlx.stats?.totalCompletionTokens || 0))} tok`
        : `离线（未检测到 ${omlx.endpoint.replace(/^https?:\/\//, '').replace(/\/v1$/, '')}）`;
      windows = [
        {
          id: 'local',
          label: omlx.online ? `${omlx.models.length} 本地模型在线` : '本地服务离线',
          remainingPercent: omlx.online ? 100 : 0,
          resetsAt: null,
          resetText: omlx.online ? 'Unlimited · 零边际成本' : '请启动 omlx',
          windowHours: 24,
          source: 'live-omlx',
        },
      ];
      return {
        ...sub,
        dataSource,
        remainingPercent,
        usedPercent,
        resetAt: null,
        resetText: 'Unlimited',
        hoursLeft: null,
        urgency: 0,
        status: omlx.online ? 'local_free' : 'offline',
        statusLabel: omlx.online ? '本地无限算力' : '本地服务离线',
        detail,
        windows,
        liveRaw: { models: omlx.models, stats: omlx.stats },
      };
    }

    if (sub.id === 'codex' && codexRes.ok) {
      const u = codexRes.data.usage || {};
      const liveWins = [];
      if (u.secondary && typeof u.secondary.usedPercent === 'number') {
        const rem = Number((100 - u.secondary.usedPercent).toFixed(1));
        liveWins.push({
          id: 'weekly',
          label: 'Weekly limit',
          remainingPercent: rem,
          resetsAt: u.secondary.resetsAt || null,
          resetText: formatResetCountdown(u.secondary.resetsAt) || u.secondary.resetDescription || null,
          windowHours: u.secondary.windowMinutes ? Number((u.secondary.windowMinutes / 60).toFixed(1)) : 168,
          source: 'live-codexbar',
        });
      }
      if (u.primary && typeof u.primary.usedPercent === 'number') {
        const rem = Number((100 - u.primary.usedPercent).toFixed(1));
        liveWins.push({
          id: '5h',
          label: '5h limit',
          remainingPercent: rem,
          resetsAt: u.primary.resetsAt || null,
          resetText: formatResetCountdown(u.primary.resetsAt) || u.primary.resetDescription || null,
          windowHours: u.primary.windowMinutes ? Number((u.primary.windowMinutes / 60).toFixed(1)) : 5,
          source: 'live-codexbar',
        });
      }
      if (liveWins.length > 0) {
        windows = liveWins;
        const mainWin = liveWins[0];
        remainingPercent = mainWin.remainingPercent;
        usedPercent = Number((100 - remainingPercent).toFixed(1));
        resetAt = mainWin.resetsAt;
        windowHours = mainWin.windowHours;
        dataSource = 'live-codexbar';
        detail = `${u.loginMethod ? `ChatGPT ${u.loginMethod.toUpperCase()} · ` : ''}${liveWins.map((w) => `${w.label} ${w.remainingPercent}% left`).join(' · ')}`;
      }
    } else if (sub.id === 'kiro' && kiroRes.ok) {
      const u = kiroRes.data.usage || {};
      const ku = u.kiroUsage || {};
      const pri = u.primary || {};
      if (typeof ku.creditsTotal === 'number' && ku.creditsTotal > 0) {
        remainingPercent = Number(((ku.creditsRemaining / ku.creditsTotal) * 100).toFixed(1));
        usedPercent = Number((100 - remainingPercent).toFixed(1));
        resetAt = pri.resetsAt || null;
        windowHours = 720;
        dataSource = 'live-codexbar';
        detail = `${ku.displayPlanName || 'Kiro'} · 剩余 ${ku.creditsRemaining}/${ku.creditsTotal} Credits${ku.bonusExpiryDays ? ` (Bonus ${ku.bonusExpiryDays}天)` : ''}`;
        windows = [
          {
            id: 'monthly',
            label: `Monthly Credits (${ku.creditsRemaining}/${ku.creditsTotal})`,
            remainingPercent,
            resetsAt: resetAt,
            resetText: formatResetCountdown(resetAt),
            windowHours: 720,
            source: 'live-codexbar',
          },
        ];
      }
    } else if (sub.id === 'deepseek' && dshMeter) {
      dataSource = 'live-ledger';
      const ls = dshMeter.latestSummary;
      if (ls) {
        detail = `${dshMeter.latestDay} · ${ls.calls}次调用 · ¥${ls.costCny.toFixed(4)} · ${formatCompactTokens(ls.totalTokens)} tok (命中 ${ls.cacheHitRate}%)`;
        windows = [
          {
            id: 'daily',
            label: `今日消耗 ¥${ls.costCny.toFixed(4)} (${ls.calls} calls)`,
            remainingPercent: remainingPercent ?? 90,
            resetsAt: null,
            resetText: `缓存命中 ${ls.cacheHitRate}% · ${formatCompactTokens(ls.totalTokens)} tok`,
            windowHours: 24,
            source: 'live-ledger',
          },
        ];
      } else {
        detail = `DSH Cost Meter 已追踪 ${dshMeter.daysTracked} 天`;
      }
    }

    if (windows.length === 0 && remainingPercent !== null) {
      windows = [
        {
          id: 'primary',
          label: sub.billingCycle || 'Quota',
          remainingPercent,
          resetsAt: resetAt,
          resetText: formatResetCountdown(resetAt),
          windowHours,
          source: dataSource,
        },
      ];
    }

    const isAutoLive = dataSource.startsWith('live');
    const autoUnavailableReason =
      isAutoLive
        ? null
        : sub.id.startsWith('antigravity')
          ? 'Antigravity 处于纯本地只读统计模式（零 CLI 探测），仅支持手工校准官方客户端余量'
          : sub.id === 'claude'
            ? '未检测到 Claude 官方 OAuth 凭证（运行 `claude` 登录后即可自动同步）'
            : sub.id === 'devin'
              ? '未检测到 Devin 浏览器会话（登录 app.devin.ai 后即可自动同步）'
              : '该平台暂无公开本地额度接口（仅此情况允许手动补录）';

    const calc = computeUrgency(remainingPercent, resetAt, windowHours);
    return {
      ...sub,
      dataSource,
      autoFetched: isAutoLive,
      autoUnavailableReason,
      remainingPercent,
      usedPercent,
      resetAt,
      resetText: formatResetCountdown(resetAt),
      windowHours,
      hoursLeft: calc.hoursLeft,
      urgency: calc.urgency,
      status: calc.status,
      statusLabel: calc.label,
      windows,
      detail: detail || (dataSource === 'manual' ? autoUnavailableReason : ''),
    };
  });

  const burnCandidates = items
    .filter((i) => i.id !== 'omlx' && i.remainingPercent !== null && i.remainingPercent >= 15)
    .sort((a, b) => (b.urgency ?? 0) - (a.urgency ?? 0));

  const recommendations = [
    {
      workflow: '产品调研与报告',
      primary: burnCandidates.find((x) => ['antigravity-gemini', 'deepseek', 'workbuddy'].includes(x.id))?.name || 'Antigravity · Gemini Models',
      reason: '长上下文调研 + 多模态原型 + 离线 HTML 交付',
    },
    {
      workflow: '产品设计与原型',
      primary: burnCandidates.find((x) => ['antigravity-claude', 'claude', 'kiro'].includes(x.id))?.name || 'Antigravity · Claude & GPT',
      reason: '高保真架构/SVG 原型 + Spec 拆解',
    },
    {
      workflow: '软件开发与重构',
      primary: burnCandidates[0] ? `${burnCandidates[0].name} (余量 ${burnCandidates[0].remainingPercent}% · 紧迫度 ${burnCandidates[0].urgency ?? '-'})` : 'OpenAI Codex / DeepSeek',
      reason: '优先消耗即将重置的高剩余订阅窗口，避免月费浪费',
    },
    {
      workflow: '涉密代码与 Diff 初审',
      primary: omlx.online ? 'oMLX · Qwen3.8-27B-oQ6 (本地零成本)' : 'oMLX 未运行（请启动 omlx）',
      reason: '256K 上下文 + SSD 分层 KV Cache，隐私不出本机',
    },
  ];

  cachedSnapshot = {
    updatedAt: new Date().toISOString(),
    omlx,
    dshCostMeter: dshMeter,
    items,
    topPriorityBurn: burnCandidates[0] || null,
    recommendations,
  };
  return applyEnabledEngineFilter(cachedSnapshot);
}

export function getCachedQuotaSnapshot() {
  if (!cachedSnapshot) {
    if (!refreshInFlight) {
      refreshInFlight = refreshQuotaSnapshot().finally(() => { refreshInFlight = null; });
    }
    return null;
  }
  return applyEnabledEngineFilter(cachedSnapshot);
}

export async function getQuotaSnapshot(forceRefresh = false) {
  const maxAgeMs = 4 * 60 * 1000;
  const stale = !cachedSnapshot || (Date.now() - new Date(cachedSnapshot.updatedAt).getTime() > maxAgeMs);
  if (forceRefresh || !cachedSnapshot) {
    if (!refreshInFlight) {
      refreshInFlight = refreshQuotaSnapshot().finally(() => { refreshInFlight = null; });
    }
    await refreshInFlight;
    return applyEnabledEngineFilter(cachedSnapshot);
  }
  if (stale && !refreshInFlight) {
    refreshInFlight = refreshQuotaSnapshot().finally(() => { refreshInFlight = null; });
  }
  return applyEnabledEngineFilter(cachedSnapshot);
}

/**
 * Automatic calibration entry point (`POST /api/quota/auto-calibrate`):
 * Always probes official live sources first; never forces manual input when live data is obtainable.
 */
export async function autoCalibrateProvider(id = 'all') {
  if (!id || id === 'all') {
    const snapshot = await getQuotaSnapshot(true);
    return {
      ok: true,
      id: 'all',
      autoFetched: true,
      message: '已完成全平台官方接口自动校准',
      snapshot,
    };
  }

  // Probe optional providers when specifically requested
  let probeNote = null;
  if (id === 'claude') {
    const res = await runCodexBar('claude', 'oauth', 7000);
    probeNote = res.ok ? '已从 Claude OAuth 自动同步' : `暂无法自动获取：${res.error || '未检测到 Claude OAuth 登录'}`;
  } else if (id === 'devin') {
    const res = await runCodexBar('devin', 'auto', 7000);
    probeNote = res.ok ? '已从 Devin 会话自动同步' : `暂无法自动获取：${res.error || '未检测到 Devin 浏览器会话'}`;
  } else if (id.startsWith('antigravity')) {
    probeNote = 'Antigravity 已配置为纯本地只读统计模式（不执行外部 CLI/进程探测），请直接手动记录官方客户端余额';
  }

  const snapshot = await getQuotaSnapshot(true);
  const item = snapshot.items.find((x) => x.id === id) || null;
  return {
    ok: true,
    id,
    autoFetched: Boolean(item?.autoFetched),
    message: item?.autoFetched
      ? `✓ ${item.name} 已通过官方数据源自动校准（剩余 ${item.remainingPercent}%）`
      : probeNote || item?.autoUnavailableReason || '已刷新当前状态',
    item,
    snapshot,
  };
}
