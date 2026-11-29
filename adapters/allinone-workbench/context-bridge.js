/**
 * Cross-Model Context Manager & Branch-Safe Session Bridge for allinone-workbench
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeDirPath } from '../../server/project-map-engine.mjs';
import { getOmlxApiKey, resolveOmlxBase } from '../../server/quota-engine.mjs';

const HOME = os.homedir();
const STATE_DIR = path.join(HOME, '.harness', 'state');
const SESSION_MAP_PATH = path.join(STATE_DIR, 'cli-session-map.json');
const OMLX_SUMMARY_MODEL = process.env.OMLX_SUMMARY_MODEL || 'Qwen3.8-27B-oQ6';

const REPLAY_KIND = 'dsh-cli-bridge';
const REPLAY_VERSION = 1;

function loadSessionMap() {
  try {
    if (fs.existsSync(SESSION_MAP_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SESSION_MAP_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object' && parsed.sessions) return parsed;
    }
  } catch {}
  return { version: 1, sessions: {} };
}

function saveSessionMap(state) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const keys = Object.keys(state.sessions);
  if (keys.length > 500) {
    keys
      .sort((a, b) => String(state.sessions[a]?.updatedAt || '').localeCompare(String(state.sessions[b]?.updatedAt || '')))
      .slice(0, keys.length - 400)
      .forEach((k) => delete state.sessions[k]);
  }
  const tmp = `${SESSION_MAP_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, SESSION_MAP_PATH);
}

const SYNTHETIC_DSH_USER_KINDS = new Set([
  'agent-instructions',
  'skill-catalog',
  'runtime-context',
  'time-context',
  'model-selection',
  'user-approval',
  'tool-goal',
]);

const SYNTHETIC_DSH_FORMS = new Set(['notice', 'snapshot', 'catalog', 'instructions']);

function stripDshSystemWrapper(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';
  if (/^Current working directory:\s*"[^"]+"\.?$/.test(trimmed)) return '';
  return trimmed;
}

function isSyntheticDshText(text) {
  const t = String(text || '').trim();
  if (!t) return true;
  if (/^<system-reminder>[\s\S]*<\/system-reminder>$/i.test(t)) return true;
  if (/^\[model changed:/i.test(t)) return true;
  if (/^Current working directory:\s*"/i.test(t)) return true;
  if (/^Time sampled while preparing turn\b/i.test(t)) return true;
  if (/^The user changed the approval policy\b/i.test(t)) return true;
  return false;
}

export function extractMessageText(message, { includeToolSummary = true, includeImageMarker = true, maxChars = 6000 } = {}) {
  if (!message) return '';
  if (typeof message.content === 'string') {
    const cleaned = stripDshSystemWrapper(message.content);
    if (cleaned.length <= maxChars) return cleaned;
    return `${cleaned.slice(0, maxChars)}\n...（已截断 ${cleaned.length - maxChars} 字符）`;
  }
  if (!Array.isArray(message.content)) return '';
  const parts = [];
  for (const block of message.content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') {
      const cleaned = stripDshSystemWrapper(block.text);
      if (cleaned) parts.push(cleaned);
    } else if (includeToolSummary && block.type === 'tool-call') {
      const argsPreview = typeof block.arguments === 'string' ? block.arguments.slice(0, 180) : '';
      parts.push(`[工具调用 ${block.name || 'tool'}(${argsPreview})]`);
    } else if (includeImageMarker && block.type === 'image') {
      parts.push('[附件图片]');
    }
  }
  const joined = parts.join('\n').trim();
  if (joined.length <= maxChars) return joined;
  return `${joined.slice(0, maxChars)}\n...（已截断 ${joined.length - maxChars} 字符）`;
}

export function extractDshWorkingDirectory(ctx, request) {
  try {
    const wdSvc = ctx?.get?.('workingDirectory') || ctx?.workingDirectory;
    const sessionsSvc = ctx?.get?.('sessions') || ctx?.sessions || ctx?.get?.('session') || ctx?.session;
    if (wdSvc && request?.sessionId && sessionsSvc && typeof sessionsSvc.get === 'function') {
      const sess = sessionsSvc.get(request.sessionId);
      if (sess) {
        const dir = wdSvc.get(sess);
        if (dir) return normalizeDirPath(dir);
      }
    }
  } catch {}

  const messages = Array.isArray(request?.messages) ? request.messages : [];
  const cwdRe = /Current working directory:\s*"((?:\\.|[^"\\])+)"/;
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg || !Array.isArray(msg.content)) continue;
    for (const block of msg.content) {
      if (block?.type === 'text' && typeof block.text === 'string') {
        const m = cwdRe.exec(block.text);
        if (m) {
          try {
            const parsed = JSON.parse(`"${m[1]}"`);
            if (parsed) return normalizeDirPath(parsed);
          } catch {
            return normalizeDirPath(m[1]);
          }
        }
      }
    }
  }

  return normalizeDirPath(process.cwd());
}

export function readCliReplay(message) {
  const rs = message?.source?.replayState;
  const resp = rs?.response;
  if (!resp || resp.kind !== REPLAY_KIND || resp.version !== REPLAY_VERSION) return null;
  if (typeof resp.externalSessionId !== 'string' || !resp.externalSessionId) return null;
  return resp;
}

export function extractDialogueTurns(messages) {
  const turns = [];
  if (!Array.isArray(messages)) return turns;

  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (!m || !m.role) continue;
    if (m.role === 'system' || m.role === 'developer') continue;

    if (m.role === 'user') {
      const kind = typeof m.source?.kind === 'string' ? m.source.kind : null;
      const form = typeof m.source?.form === 'string' ? m.source.form : null;

      // 1. Skip all DSH-injected synthetic user messages (runtime-context, model-selection,
      //    skill-catalog, agent-instructions, time-context, user-approval, etc.) so they
      //    NEVER steal `latestUserPrompt` or pollute handoff history!
      if (kind && SYNTHETIC_DSH_USER_KINDS.has(kind)) continue;

      // 2. Preserve DSH's own compact checkpoints as historical context (never as latest user prompt)
      if (kind === 'compact-checkpoint') {
        const text = extractMessageText(m, { includeToolSummary: false, includeImageMarker: false, maxChars: 6000 });
        if (text) turns.push({ index: i, role: 'checkpoint', text, message: m });
        continue;
      }

      // 3. Preserve completed background job notifications as tool summaries (never as latest user prompt)
      if (kind === 'tool-jobs') {
        const text = extractMessageText(m, { includeToolSummary: false, includeImageMarker: false, maxChars: 600 });
        if (text) turns.push({ index: i, role: 'tool', text, message: m });
        continue;
      }

      // 4. Future-proof guard: skip any other unknown DSH notice/snapshot/catalog/instructions injection
      if (kind && kind !== 'user' && kind !== 'goal' && form && SYNTHETIC_DSH_FORMS.has(form)) {
        continue;
      }

      const text = extractMessageText(m, { includeToolSummary: false, includeImageMarker: true, maxChars: 12000 });
      if (!text) continue;
      // Defense-in-depth: also filter synthetic DSH wrappers even if `source` metadata is absent
      if (kind !== 'user' && isSyntheticDshText(text)) continue;

      turns.push({ index: i, role: 'user', text, message: m });
    } else if (m.role === 'assistant') {
      const text = extractMessageText(m, { includeToolSummary: true, includeImageMarker: true, maxChars: 8000 });
      const replay = readCliReplay(m);
      turns.push({
        index: i,
        role: 'assistant',
        text: text || '(空回复)',
        provider: m.source?.provider || 'unknown',
        model: m.source?.model || 'unknown',
        replay,
        message: m,
      });
    } else if (m.role === 'tool') {
      const text = extractMessageText(m, { includeToolSummary: false, includeImageMarker: false, maxChars: 800 });
      if (text) turns.push({ index: i, role: 'tool', text, message: m });
    }
  }
  return turns;
}

export function computeTurnsHash(turns) {
  const h = crypto.createHash('sha256');
  for (const t of turns) {
    h.update(t.role);
    h.update('\0');
    h.update(t.text.slice(0, 1000));
    h.update('\n');
  }
  return h.digest('hex').slice(0, 16);
}

function formatSingleTurnEntry(t) {
  let header;
  if (t.role === 'user') header = '【用户】';
  else if (t.role === 'assistant') header = `【助手 · ${t.provider}/${t.model}】`;
  else if (t.role === 'checkpoint') header = '【早期会话检查点摘要】';
  else header = '【工具输出摘要】';

  const limit = t.role === 'tool' ? 350 : t.role === 'checkpoint' ? 3500 : 4200;
  const body = t.text.length > limit ? `${t.text.slice(0, limit)}…（截断）` : t.text;
  return `${header}\n${body}`;
}

/**
 * Recency-first context window builder:
 *   - ALWAYS walks backwards from the newest turn so recent user/assistant dialogue
 *     is preserved VERBATIM (never dropped in favor of stale early messages!).
 *   - Caps tool-result noise inside the recent window so tool dumps never squeeze out human dialogue.
 *   - Separates older turns before the recent window so only older turns are summarized if needed.
 */
function partitionHistoryByRecency(turns, recentCharBudget = 16000) {
  const recentIndices = [];
  let recentChars = 0;
  let toolCount = 0;
  const MAX_RECENT_TOOLS = 6;
  let earliestIncludedIdx = turns.length;

  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t.role === 'tool') {
      if (toolCount >= MAX_RECENT_TOOLS) continue;
    }
    const entry = formatSingleTurnEntry(t);
    if (recentIndices.length > 0 && recentChars + entry.length > recentCharBudget) {
      // Once the recent budget is full, stop walking backwards so recentTurns stays contiguous
      if (t.role !== 'tool') break;
      continue;
    }
    recentIndices.push({ idx: i, entry });
    recentChars += entry.length + 7;
    if (t.role === 'tool') toolCount++;
    earliestIncludedIdx = i;
  }

  recentIndices.reverse();
  const recentTranscript = recentIndices.map((x) => x.entry).join('\n\n---\n\n');
  const olderTurns = earliestIncludedIdx > 0 ? turns.slice(0, earliestIncludedIdx) : [];
  return { recentTranscript, recentCount: recentIndices.length, olderTurns };
}

function formatOlderTurnsForSummary(olderTurns, maxTotalChars = 22000) {
  if (!olderTurns || olderTurns.length === 0) return '';
  // Prioritize checkpoints + user/assistant dialogue; skip noisy raw tool dumps in old history
  const semantic = olderTurns.filter((t) => t.role !== 'tool');
  if (semantic.length === 0) return '';

  // Keep the very first user turn (initial task goal) + most recent older turns within budget
  const picked = [];
  let total = 0;
  const firstUserIdx = semantic.findIndex((t) => t.role === 'user' || t.role === 'checkpoint');
  if (firstUserIdx >= 0) {
    const firstEntry = formatSingleTurnEntry(semantic[firstUserIdx]);
    picked.push({ idx: firstUserIdx, entry: firstEntry });
    total += firstEntry.length + 7;
  }

  const tail = [];
  for (let i = semantic.length - 1; i >= 0; i--) {
    if (i === firstUserIdx) continue;
    const entry = formatSingleTurnEntry(semantic[i]);
    if (total + entry.length > maxTotalChars) break;
    tail.push({ idx: i, entry });
    total += entry.length + 7;
  }
  tail.reverse();

  return [...picked, ...tail].map((x) => x.entry).join('\n\n---\n\n');
}

async function maybeCompressWithLocalOmlx(rawTranscript, signal) {
  if (!rawTranscript || rawTranscript.length <= 4000) {
    return { text: rawTranscript, compressed: false };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const res = await fetch(`${resolveOmlxBase()}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getOmlxApiKey()}` },
        body: JSON.stringify({
          model: OMLX_SUMMARY_MODEL,
          temperature: 0.1,
          max_tokens: 1200,
          messages: [
            {
              role: 'system',
              content:
                '你是跨模型会话交接摘要器。请将下方早期历史对话提炼为高密度交接备忘（中文），严格包含四节：1) 原始目标；2) 已确认决策与约束；3) 涉及的关键文件路径与结论；4) 遗留事项。只陈述事实，不编造。',
            },
            { role: 'user', content: rawTranscript.slice(-22000) },
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) return { text: rawTranscript.slice(-5000), compressed: false };
      const data = await res.json();
      const summary = data?.choices?.[0]?.message?.content?.trim();
      if (summary && summary.length > 40) return { text: summary, compressed: true };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  } catch {}
  return { text: rawTranscript.slice(-5000), compressed: false };
}

async function buildStructuredHistoryBlock(turns, { recentCharBudget = 16000, signal }) {
  const { recentTranscript, olderTurns } = partitionHistoryByRecency(turns, recentCharBudget);
  let olderBlock = '';
  let compressed = false;

  if (olderTurns.length > 0) {
    const olderRaw = formatOlderTurnsForSummary(olderTurns, 22000);
    if (olderRaw) {
      const res = await maybeCompressWithLocalOmlx(olderRaw, signal);
      compressed = res.compressed;
      olderBlock = res.text;
    }
  }

  const sections = [];
  if (olderBlock) {
    sections.push(
      `=== 早期会话摘要（更早的 ${olderTurns.length} 条记录${compressed ? ' · 已由本地 oMLX 自动提炼' : ''}）===\n${olderBlock}`
    );
  }
  if (recentTranscript) {
    sections.push(`=== 最近完整对话（原样保留，紧邻当前请求）===\n${recentTranscript}`);
  }
  return { body: sections.join('\n\n'), compressed };
}

export async function buildCliTurnPlan({
  dshSessionId,
  providerId,
  cliKey,
  targetPath,
  messages,
  signal,
  forceFresh = false,
}) {
  const normTarget = normalizeDirPath(targetPath);
  const turns = extractDialogueTurns(messages);
  if (turns.length === 0) {
    return {
      mode: 'fresh-direct',
      externalSessionId: null,
      prompt: '',
      latestUserPrompt: '',
      priorTurnCount: 0,
      deltaTurnCount: 0,
      compressed: false,
      prefixHash: computeTurnsHash([]),
      turnsCount: 0,
    };
  }

  // Collect ALL trailing consecutive real `user` messages at the end of `turns`
  // so multi-message user inputs are never split or lost.
  let firstTrailingUserIdx = -1;
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].role === 'user') {
      firstTrailingUserIdx = i;
    } else {
      break;
    }
  }
  let latestUserPrompt = '';
  let priorTurns = [];
  if (firstTrailingUserIdx >= 0) {
    const trailingUsers = [];
    for (let i = firstTrailingUserIdx; i < turns.length; i++) {
      trailingUsers.push(turns[i].text);
    }
    latestUserPrompt = trailingUsers.join('\n\n').trim();
    priorTurns = turns.slice(0, firstTrailingUserIdx);
  } else {
    let lastUserIdx = -1;
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].role === 'user') { lastUserIdx = i; break; }
    }
    if (lastUserIdx >= 0) {
      latestUserPrompt = turns[lastUserIdx].text;
      priorTurns = [...turns.slice(0, lastUserIdx), ...turns.slice(lastUserIdx + 1)];
    } else {
      latestUserPrompt = turns[turns.length - 1].text;
      priorTurns = turns.slice(0, Math.max(0, turns.length - 1));
    }
  }

  let matchedIdx = -1;
  let matchedReplay = null;
  if (!forceFresh) {
    for (let i = priorTurns.length - 1; i >= 0; i--) {
      const t = priorTurns[i];
      if (t.role === 'assistant' && t.replay && t.replay.provider === providerId) {
        if (normalizeDirPath(t.replay.targetPath) === normTarget) {
          matchedIdx = i;
          matchedReplay = t.replay;
        }
        break;
      }
    }
  }

  let canResume = false;
  if (matchedReplay) {
    const state = loadSessionMap();
    const record = state.sessions[matchedReplay.externalSessionId];
    if (!record || !record.tipHash || record.tipHash === matchedReplay.tipHash) {
      canResume = true;
    }
  }

  const prefixHash = computeTurnsHash(turns);

  if (canResume && matchedIdx === priorTurns.length - 1) {
    return {
      mode: 'resume-direct',
      externalSessionId: matchedReplay.externalSessionId,
      prompt: latestUserPrompt,
      latestUserPrompt,
      priorTurnCount: priorTurns.length,
      deltaTurnCount: 0,
      compressed: false,
      prefixHash,
      turnsCount: turns.length,
    };
  }

  if (canResume && matchedIdx >= 0 && matchedIdx < priorTurns.length - 1) {
    const deltaTurns = priorTurns.slice(matchedIdx + 1);
    const { body: deltaBody, compressed } = await buildStructuredHistoryBlock(deltaTurns, {
      recentCharBudget: 16000,
      signal,
    });
    const prompt = [
      `[跨模型上下文增量同步 · 以下为你在上次回复之后，本会话中由其他模型完成的 ${deltaTurns.length} 条新增进展]`,
      deltaBody,
      '[增量同步结束 · 请直接结合你此前会话记忆与以上最新进展回答/执行下方用户请求，无需复述交接过程或反问下一步]',
      '=== 用户当前最新请求 ===',
      latestUserPrompt,
    ].join('\n\n');

    return {
      mode: 'resume-delta',
      externalSessionId: matchedReplay.externalSessionId,
      prompt,
      latestUserPrompt,
      priorTurnCount: priorTurns.length,
      deltaTurnCount: deltaTurns.length,
      compressed,
      prefixHash,
      turnsCount: turns.length,
    };
  }

  if (priorTurns.length === 0) {
    return {
      mode: 'fresh-direct',
      externalSessionId: null,
      prompt: latestUserPrompt,
      latestUserPrompt,
      priorTurnCount: 0,
      deltaTurnCount: 0,
      compressed: false,
      prefixHash,
      turnsCount: turns.length,
    };
  }

  const { body: historyBody, compressed } = await buildStructuredHistoryBlock(priorTurns, {
    recentCharBudget: 16000,
    signal,
  });
  const prompt = [
    `[跨模型会话上下文交接 · 本会话此前已有 ${priorTurns.length} 条记录，以下已原样保留最近关键对话]`,
    historyBody,
    '[历史交接结束 · 请直接承接上下文并回答/执行下方用户最新请求，无需复述交接过程或反问下一步]',
    '=== 用户当前最新请求 ===',
    latestUserPrompt,
  ].join('\n\n');

  return {
    mode: 'fresh-handoff',
    externalSessionId: null,
    prompt,
    latestUserPrompt,
    priorTurnCount: priorTurns.length,
    deltaTurnCount: priorTurns.length,
    compressed,
    prefixHash,
    turnsCount: turns.length,
  };
}

export function recordCompletedCliTurn({
  dshSessionId,
  providerId,
  cliKey,
  externalSessionId,
  targetPath,
  targetName,
  turnsBeforeReply,
  assistantReplyText,
}) {
  if (!externalSessionId) return undefined;
  const normTarget = normalizeDirPath(targetPath);
  const syntheticAfter = [
    ...(Array.isArray(turnsBeforeReply) ? turnsBeforeReply : []),
    { role: 'assistant', text: String(assistantReplyText || '').slice(0, 1000) },
  ];
  const tipHash = computeTurnsHash(syntheticAfter);

  try {
    const state = loadSessionMap();
    state.sessions[externalSessionId] = {
      dshSessionId: dshSessionId || null,
      provider: providerId,
      cliKey,
      targetPath: normTarget,
      targetName: targetName || path.basename(normTarget),
      tipHash,
      updatedAt: new Date().toISOString(),
    };
    saveSessionMap(state);
  } catch {}

  return {
    response: {
      kind: REPLAY_KIND,
      version: REPLAY_VERSION,
      provider: providerId,
      cliKey,
      externalSessionId,
      targetPath: normTarget,
      targetName: targetName || path.basename(normTarget),
      tipHash,
    },
  };
}
