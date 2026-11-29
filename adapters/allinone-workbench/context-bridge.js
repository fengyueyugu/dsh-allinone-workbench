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

function stripDshSystemWrapper(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';
  if (/^Current working directory:\s*"[^"]+"\.?$/.test(trimmed)) return '';
  return trimmed;
}

export function extractMessageText(message, { includeToolSummary = true, maxChars = 6000 } = {}) {
  if (!message || !Array.isArray(message.content)) return '';
  const parts = [];
  for (const block of message.content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') {
      const cleaned = stripDshSystemWrapper(block.text);
      if (cleaned) parts.push(cleaned);
    } else if (includeToolSummary && block.type === 'tool-call') {
      const argsPreview = typeof block.arguments === 'string' ? block.arguments.slice(0, 180) : '';
      parts.push(`[工具调用 ${block.name || 'tool'}(${argsPreview})]`);
    } else if (includeToolSummary && block.type === 'image') {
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

    if (m.role === 'user' && m.source && m.source.kind && m.source.kind !== 'user') {
      const text = extractMessageText(m, { includeToolSummary: false });
      if (!text || /^Current working directory:/i.test(text)) continue;
    }

    if (m.role === 'user') {
      const text = extractMessageText(m, { includeToolSummary: false, maxChars: 12000 });
      if (text) turns.push({ index: i, role: 'user', text, message: m });
    } else if (m.role === 'assistant') {
      const text = extractMessageText(m, { includeToolSummary: true, maxChars: 8000 });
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
      const text = extractMessageText(m, { includeToolSummary: false, maxChars: 800 });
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

function formatTurnsTranscript(turns, maxTotalChars = 14000) {
  const lines = [];
  let total = 0;
  for (const t of turns) {
    let header;
    if (t.role === 'user') header = '【用户】';
    else if (t.role === 'assistant') header = `【助手 · ${t.provider}/${t.model}】`;
    else header = '【工具输出摘要】';

    const snippet = t.role === 'tool' ? t.text.slice(0, 500) : t.text.slice(0, 3500);
    const entry = `${header}\n${snippet}`;
    if (total + entry.length > maxTotalChars) break;
    lines.push(entry);
    total += entry.length;
  }
  return lines.join('\n\n---\n\n');
}

async function maybeCompressWithLocalOmlx(rawTranscript, signal) {
  if (rawTranscript.length <= 9500) {
    return { text: rawTranscript, compressed: false };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const res = await fetch(`${resolveOmlxBase()}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getOmlxApiKey()}` },
        body: JSON.stringify({
          model: OMLX_SUMMARY_MODEL,
          temperature: 0.1,
          max_tokens: 1400,
          messages: [
            {
              role: 'system',
              content:
                '你是跨模型会话交接摘要器。请将下方历史对话提炼为高密度交接备忘（中文），严格包含四节：1) 当前目标；2) 已确认决策与约束；3) 已修改/涉及的关键文件与命令结果；4) 当前未完成事项。只陈述事实，不编造。',
            },
            { role: 'user', content: rawTranscript.slice(-28000) },
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) return { text: rawTranscript.slice(-12000), compressed: false };
      const data = await res.json();
      const summary = data?.choices?.[0]?.message?.content?.trim();
      if (summary && summary.length > 40) return { text: summary, compressed: true };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  } catch {}
  return { text: rawTranscript.slice(-12000), compressed: false };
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

  let lastUserIdx = -1;
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  const latestUserPrompt = lastUserIdx >= 0 ? turns[lastUserIdx].text : turns[turns.length - 1].text;
  const priorTurns = lastUserIdx > 0 ? turns.slice(0, lastUserIdx) : [];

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
    const rawDelta = formatTurnsTranscript(deltaTurns, 16000);
    const { text: deltaBody, compressed } = await maybeCompressWithLocalOmlx(rawDelta, signal);
    const prompt = [
      `[跨模型上下文增量同步 · 以下为你在上次回复之后，本会话中由其他模型完成的 ${deltaTurns.length} 条进展${compressed ? '（已由本地 oMLX 压缩摘要）' : ''}]`,
      deltaBody,
      '[增量同步结束，请结合你此前会话记忆与以上新增进展，直接响应用户最新请求]',
      '',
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

  const rawHistory = formatTurnsTranscript(priorTurns, 20000);
  const { text: historyBody, compressed } = await maybeCompressWithLocalOmlx(rawHistory, signal);
  const prompt = [
    `[来自 DeepSeek Harness 当前会话的跨模型上下文交接 · 共 ${priorTurns.length} 条前置记录${compressed ? '（已由本地 oMLX 自动提炼）' : ''}]`,
    historyBody,
    '[历史交接结束，请直接承接上下文并响应以下用户最新请求]',
    '',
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
