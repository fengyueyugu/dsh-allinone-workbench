/**
 * Official Local CLI Streaming Runners with Exact DSH Telemetry Normalization
 * (Zero API Proxy, Zero Token Interception)
 *
 * Ensures every official CLI (Antigravity / Codex / Kiro) produces accurate,
 * DSH-spec `usage` buckets (`inputTokens` = UNCACHED input, `cacheReadTokens`,
 * `cacheWriteTokens`, `outputTokens`, `reasoningTokens`, `totalTokens`) so DSH's
 * bottom status bar (tok/s, total tokens, cache hit %, dsh-cost-meter, context %)
 * refreshes dynamically across every model switch.
 */
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { CLI_BINS } from '../../server/project-map-engine.mjs';
import { AUGMENTED_PATH } from '../../server/quota-engine.mjs';

const HOME = os.homedir();

const AUTH_ERROR_PATTERNS = [
  /not logged in/i,
  /please (?:log ?in|sign ?in|authenticate)/i,
  /authentication (?:required|failed|error)/i,
  /unauthenticated/i,
  /unauthorized/i,
  /\b401\b/,
  /invalid_grant/i,
  /token (?:expired|invalid|revoked)/i,
  /session expired/i,
  /run [`'"]?(?:codex login|kiro-cli login|agy)/i,
  /login required/i,
  /no credentials/i,
  /missing credentials/i,
];

const RESUME_NOT_FOUND_PATTERNS = [
  /(?:session|conversation|thread)[^.\n]*(?:not found|does not exist|missing|unknown|invalid)/i,
  /could not find (?:session|conversation|thread)/i,
  /no such (?:session|conversation|thread)/i,
];

export function isAuthErrorText(text) {
  return AUTH_ERROR_PATTERNS.some((re) => re.test(String(text || '')));
}

export function isResumeNotFoundText(text) {
  return RESUME_NOT_FOUND_PATTERNS.some((re) => re.test(String(text || '')));
}

function buildSafeEnv() {
  return {
    ...process.env,
    PATH: AUGMENTED_PATH,
    NO_COLOR: '1',
    TERM: 'dumb',
  };
}

/**
 * Normalizes vendor token usage into DSH's exact `dsh-token-meter` & `dsh-cost-meter` contract:
 *   - `inputTokens` MUST be UNCACHED input (because DSH computes `totalInput = inputTokens + cacheReadTokens + cacheWriteTokens`).
 */
export function normalizeDshUsage({
  rawInput = 0,
  cacheRead = 0,
  cacheWrite = 0,
  output = 0,
  reasoning = 0,
  rawInputIncludesCache = true,
}) {
  const cr = Math.max(0, Math.round(Number(cacheRead) || 0));
  const cw = Math.max(0, Math.round(Number(cacheWrite) || 0));
  const ri = Math.max(0, Math.round(Number(rawInput) || 0));
  const uncachedInput = rawInputIncludesCache ? Math.max(0, ri - cr - cw) : ri;
  const out = Math.max(0, Math.round(Number(output) || 0));
  const reas = Math.max(0, Math.round(Number(reasoning) || 0));
  const totalTokens = uncachedInput + cr + cw + out;
  return {
    inputTokens: uncachedInput,
    outputTokens: out,
    totalTokens,
    ...(cr > 0 ? { cacheReadTokens: cr } : {}),
    ...(cw > 0 ? { cacheWriteTokens: cw } : {}),
    ...(reas > 0 ? { reasoningTokens: reas } : {}),
  };
}

export function parseAgyEvent(obj, state) {
  const events = [];
  if (!obj || typeof obj !== 'object') return events;

  const cid = obj.conversation_id || obj.step_update?.conversation_id || obj.result?.conversation_id;
  if (cid && cid !== state.sessionId) {
    state.sessionId = cid;
    events.push({ kind: 'session', sessionId: cid });
  }

  if (obj.event === 'step_update' && obj.step_update) {
    const su = obj.step_update;
    const stepType = String(su.step_type || '');
    const thoughtDelta = su.thought_delta || su.thinking_delta || su.reasoning_delta;
    if (typeof thoughtDelta === 'string' && thoughtDelta.length > 0) {
      events.push({ kind: 'reasoning', text: thoughtDelta });
    }
    if (stepType === 'agent_response') {
      if (typeof su.text_delta === 'string' && su.text_delta.length > 0) {
        state.emittedText = true;
        events.push({ kind: 'text', text: su.text_delta });
      }
    } else if (stepType && stepType !== 'user_input' && stepType !== 'thought') {
      const stepKey = `${su.step_index}:${stepType}`;
      if (!state.seenSteps.has(stepKey) && (su.state === 'ACTIVE' || su.state === 'DONE')) {
        state.seenSteps.add(stepKey);
        const label = su.tool_name || su.summary || stepType;
        events.push({ kind: 'reasoning', text: `\n🔧 [Antigravity] ${label}\n` });
      }
    }
    if (su.usage && typeof su.usage === 'object') {
      state.lastUsage = su.usage;
    }
  } else if (obj.event === 'result' && obj.result) {
    const r = obj.result;
    if (r.usage && typeof r.usage === 'object') state.lastUsage = r.usage;
    if (r.status && r.status !== 'SUCCESS') {
      const msg = r.error || r.message || r.response || `Antigravity CLI exited with status ${r.status}`;
      if (isAuthErrorText(msg)) events.push({ kind: 'auth-error', detail: msg });
      else if (isResumeNotFoundText(msg)) events.push({ kind: 'resume-not-found', detail: msg });
      else events.push({ kind: 'error', detail: msg });
    } else if (!state.emittedText && typeof r.response === 'string' && r.response.trim()) {
      state.emittedText = true;
      events.push({ kind: 'text', text: r.response });
    }
    if (state.lastUsage) {
      const u = state.lastUsage;
      const thinking = Number(u.thinking_tokens) || 0;
      const outTok = (Number(u.output_tokens) || 0) + thinking;
      events.push({
        kind: 'usage',
        usage: normalizeDshUsage({
          rawInput: Number(u.input_tokens) || 0,
          cacheRead: Number(u.cache_read_tokens) || 0,
          cacheWrite: Number(u.cache_write_tokens) || 0,
          output: outTok,
          reasoning: thinking,
          rawInputIncludesCache: true,
        }),
      });
    }
  } else if (obj.event === 'error' || obj.error) {
    const msg = typeof obj.error === 'string' ? obj.error : obj.error?.message || obj.message || JSON.stringify(obj);
    if (isAuthErrorText(msg)) events.push({ kind: 'auth-error', detail: msg });
    else if (isResumeNotFoundText(msg)) events.push({ kind: 'resume-not-found', detail: msg });
    else events.push({ kind: 'error', detail: msg });
  }

  return events;
}

export function parseCodexEvent(obj, state) {
  const events = [];
  if (!obj || typeof obj !== 'object') return events;

  if (obj.type === 'thread.started' && obj.thread_id) {
    state.sessionId = obj.thread_id;
    events.push({ kind: 'session', sessionId: obj.thread_id });
    return events;
  }

  if (obj.type === 'item.delta' && obj.delta) {
    const itemId = obj.item_id || obj.id || 'default';
    if (obj.item_type === 'reasoning' || obj.delta.type === 'reasoning') {
      const text = obj.delta.text || obj.delta;
      if (typeof text === 'string' && text) {
        state.streamedItems.add(itemId);
        events.push({ kind: 'reasoning', text });
      }
    } else if (obj.item_type === 'agent_message' || obj.delta.type === 'text') {
      const text = obj.delta.text || obj.delta;
      if (typeof text === 'string' && text) {
        state.streamedItems.add(itemId);
        state.emittedText = true;
        events.push({ kind: 'text', text });
      }
    }
    return events;
  }

  if ((obj.type === 'item.started' || obj.type === 'item.updated' || obj.type === 'item.completed') && obj.item) {
    const it = obj.item;
    const itemId = it.id || `${it.type}:${state.seenSteps.size}`;

    if (it.type === 'error') {
      const msg = String(it.message || '');
      if (/suppress_unstable_features_warning/i.test(msg)) return events;
      if (isAuthErrorText(msg)) events.push({ kind: 'auth-error', detail: msg });
      else if (isResumeNotFoundText(msg)) events.push({ kind: 'resume-not-found', detail: msg });
      else events.push({ kind: 'reasoning', text: `\n⚠️ [Codex 提示] ${msg}\n` });
      return events;
    }

    if (it.type === 'reasoning' && obj.type === 'item.completed' && !state.streamedItems.has(itemId)) {
      const text = it.text || it.summary;
      if (typeof text === 'string' && text.trim()) {
        events.push({ kind: 'reasoning', text: `${text.trim()}\n` });
      }
      return events;
    }

    if (it.type === 'command_execution') {
      const key = `cmd:${itemId}`;
      if (!state.seenSteps.has(key) && it.command) {
        state.seenSteps.add(key);
        events.push({ kind: 'reasoning', text: `\n🔧 [Codex] 执行命令: \`${String(it.command).slice(0, 140)}\`\n` });
      }
      return events;
    }

    if (it.type === 'file_change' && obj.type === 'item.completed') {
      const files = Array.isArray(it.changes) ? it.changes.map((c) => c.path).filter(Boolean).slice(0, 6) : [];
      if (files.length > 0) {
        events.push({ kind: 'reasoning', text: `\n📝 [Codex] 修改文件: ${files.join(', ')}\n` });
      }
      return events;
    }

    if (it.type === 'mcp_tool_call' && obj.type === 'item.started') {
      events.push({ kind: 'reasoning', text: `\n🔌 [Codex] MCP 工具: ${it.server || ''}/${it.tool || ''}\n` });
      return events;
    }

    if (it.type === 'agent_message' && obj.type === 'item.completed' && !state.streamedItems.has(itemId)) {
      const text = typeof it.text === 'string' ? it.text : '';
      if (text) {
        const prefix = state.emittedText ? '\n\n' : '';
        state.emittedText = true;
        events.push({ kind: 'text', text: prefix + text });
      }
      return events;
    }
  }

  if (obj.type === 'turn.completed' && obj.usage) {
    const u = obj.usage;
    events.push({
      kind: 'usage',
      usage: normalizeDshUsage({
        rawInput: Number(u.input_tokens) || 0,
        cacheRead: Number(u.cached_input_tokens) || 0,
        cacheWrite: Number(u.cache_write_input_tokens) || 0,
        output: Number(u.output_tokens) || 0,
        reasoning: Number(u.reasoning_output_tokens) || 0,
        rawInputIncludesCache: true,
      }),
    });
    return events;
  }

  if (obj.type === 'turn.failed' || obj.type === 'error') {
    const msg = obj.error?.message || obj.message || JSON.stringify(obj);
    if (isAuthErrorText(msg)) events.push({ kind: 'auth-error', detail: msg });
    else if (isResumeNotFoundText(msg)) events.push({ kind: 'resume-not-found', detail: msg });
    else events.push({ kind: 'error', detail: msg });
  }

  return events;
}

export function parseKiroEvent(obj, state) {
  const events = [];
  if (!obj || typeof obj !== 'object') return events;
  const data = obj.data || {};

  if (data.sessionId && data.sessionId !== state.sessionId) {
    state.sessionId = data.sessionId;
    events.push({ kind: 'session', sessionId: data.sessionId });
  }

  if (obj.type === 'metadata') {
    if (typeof data.contextUsagePercentage === 'number' && Number.isFinite(data.contextUsagePercentage)) {
      events.push({ kind: 'context-percent', percent: data.contextUsagePercentage });
    }
    if (Array.isArray(data.meteringUsage) && data.meteringUsage.length > 0) {
      const m = data.meteringUsage[0];
      if (m && typeof m.value === 'number') {
        events.push({ kind: 'credit', value: m.value, unit: m.unitPlural || m.unit || 'credits' });
      }
    }
    return events;
  }

  if (obj.type === 'sessionUpdate' && data.update) {
    const u = data.update;
    if (u.sessionUpdate === 'agent_thought_chunk') {
      const text = u.content?.text || u.text || '';
      if (text) events.push({ kind: 'reasoning', text });
    } else if (u.sessionUpdate === 'agent_message_chunk') {
      const text = u.content?.text || u.text || '';
      if (text) {
        state.emittedText = true;
        events.push({ kind: 'text', text });
      }
    } else if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
      const key = `${u.toolCallId || u.title || u.name}:${u.status || ''}`;
      if (!state.seenSteps.has(key)) {
        state.seenSteps.add(key);
        const label = u.title || u.name || u.toolName || 'tool';
        if (u.sessionUpdate === 'tool_call') {
          events.push({ kind: 'reasoning', text: `\n🔧 [Kiro] 调用工具: ${label}\n` });
        }
      }
    }
    return events;
  }

  if (obj.type === 'runFinished') {
    if (data.status && data.status !== 'success') {
      const msg = data.error || data.message || `Kiro CLI finished with status ${data.status}`;
      if (isAuthErrorText(msg)) events.push({ kind: 'auth-error', detail: msg });
      else if (isResumeNotFoundText(msg)) events.push({ kind: 'resume-not-found', detail: msg });
      else events.push({ kind: 'error', detail: msg });
    } else if (!state.emittedText && typeof data.finalText === 'string' && data.finalText.trim()) {
      state.emittedText = true;
      events.push({ kind: 'text', text: data.finalText });
    }
    return events;
  }

  if (obj.type === 'error' || obj.type === 'runFailed') {
    const msg = data.message || data.error || obj.message || JSON.stringify(obj);
    if (isAuthErrorText(msg)) events.push({ kind: 'auth-error', detail: msg });
    else if (isResumeNotFoundText(msg)) events.push({ kind: 'resume-not-found', detail: msg });
    else events.push({ kind: 'error', detail: msg });
  }

  return events;
}

export function buildCliCommand({
  cliKey,
  cliModelArg,
  reasoningEffort,
  prompt,
  targetPath,
  dshPath,
  externalSessionId,
}) {
  if (cliKey === 'antigravity') {
    const args = [
      '--output-format', 'stream-json',
      '--mode', 'auto',
      '--dangerously-skip-permissions',
      '--model', cliModelArg,
    ];
    if (reasoningEffort) args.push('--effort', reasoningEffort);
    if (externalSessionId) args.push('-r', externalSessionId);
    if (dshPath && targetPath && dshPath !== targetPath) args.push('--add-dir', dshPath);
    args.push(`--print=${prompt}`);
    return { bin: CLI_BINS.antigravity, args, cwd: targetPath };
  }

  if (cliKey === 'codex') {
    const commonFlags = [
      '--skip-git-repo-check',
      '--dangerously-bypass-approvals-and-sandbox',
      '--json',
      '-m', cliModelArg,
    ];
    if (reasoningEffort) commonFlags.push('-c', `model_reasoning_effort=${reasoningEffort}`);
    if (externalSessionId) {
      return {
        bin: CLI_BINS.codex,
        args: ['exec', 'resume', ...commonFlags, '--', externalSessionId, prompt],
        cwd: targetPath,
      };
    }
    return {
      bin: CLI_BINS.codex,
      args: ['exec', ...commonFlags, '-C', targetPath, '--', prompt],
      cwd: targetPath,
    };
  }

  if (cliKey === 'kiro') {
    const args = [
      'chat',
      '--output-format', 'stream-json',
      '--trust-workspace',
      '--trust-all-tools',
      '--model', cliModelArg,
    ];
    if (reasoningEffort) args.push('--effort', reasoningEffort);
    if (externalSessionId) args.push('--resume-id', externalSessionId);
    args.push('--', prompt);
    return { bin: CLI_BINS.kiro, args, cwd: targetPath };
  }

  throw new Error(`Unsupported CLI key: ${cliKey}`);
}

export async function* runOfficialCliStream({
  cliKey,
  cliModelArg,
  reasoningEffort,
  prompt,
  targetPath,
  dshPath,
  externalSessionId,
  signal,
  timeoutMs = 600_000,
}) {
  const { bin, args, cwd } = buildCliCommand({
    cliKey,
    cliModelArg,
    reasoningEffort,
    prompt,
    targetPath,
    dshPath,
    externalSessionId,
  });

  const child = spawn(bin, args, {
    cwd,
    env: buildSafeEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const stderrChunks = [];
  child.stderr.on('data', (d) => stderrChunks.push(d.toString('utf8')));

  let killedByAbort = false;
  let killedByTimeout = false;
  let forceKillTimer = null;

  const terminateChild = () => {
    if (child.exitCode !== null || child.killed) return;
    try { child.kill('SIGTERM'); } catch {}
    forceKillTimer = setTimeout(() => {
      if (child.exitCode === null) {
        try { child.kill('SIGKILL'); } catch {}
      }
    }, 2000);
  };

  const onAbort = () => {
    killedByAbort = true;
    terminateChild();
  };
  if (signal?.aborted) onAbort();
  else signal?.addEventListener('abort', onAbort, { once: true });

  const timer = setTimeout(() => {
    killedByTimeout = true;
    terminateChild();
  }, timeoutMs);

  const exitPromise = new Promise((resolve) => {
    child.once('close', (code, sig) => resolve({ code, sig }));
    child.once('error', (err) => resolve({ code: -1, error: err }));
  });

  const parseFn =
    cliKey === 'antigravity'
      ? parseAgyEvent
      : cliKey === 'codex'
        ? parseCodexEvent
        : parseKiroEvent;

  const state = {
    sessionId: externalSessionId || null,
    emittedText: false,
    seenSteps: new Set(),
    streamedItems: new Set(),
    lastUsage: null,
  };

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  const rawNonJsonLines = [];

  try {
    for await (const rawLine of rl) {
      if (signal?.aborted) break;
      const line = rawLine.trim();
      if (!line) continue;
      if (!line.startsWith('{')) {
        rawNonJsonLines.push(line);
        continue;
      }
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        rawNonJsonLines.push(line);
        continue;
      }
      for (const ev of parseFn(parsed, state)) {
        yield ev;
      }
    }

    const exit = await exitPromise;
    const stderrText = stderrChunks.join('').trim();
    const combinedDiag = [stderrText, rawNonJsonLines.join('\n')].filter(Boolean).join('\n').trim();

    if (killedByAbort || signal?.aborted) {
      yield { kind: 'aborted' };
      return;
    }
    if (exit.error) {
      yield { kind: 'error', detail: `无法启动官方 CLI (${bin}): ${exit.error.message}` };
      return;
    }
    if (killedByTimeout) {
      yield { kind: 'error', detail: `官方 CLI 执行超时（超过 ${Math.round(timeoutMs / 1000)} 秒）` };
      return;
    }
    if (exit.code !== 0) {
      if (isAuthErrorText(combinedDiag)) {
        yield { kind: 'auth-error', detail: combinedDiag.slice(0, 500) };
      } else if (externalSessionId && isResumeNotFoundText(combinedDiag)) {
        yield { kind: 'resume-not-found', detail: combinedDiag.slice(0, 500) };
      } else if (!state.emittedText) {
        yield { kind: 'error', detail: combinedDiag ? combinedDiag.slice(0, 800) : `官方 CLI 退出码 ${exit.code}` };
      }
    } else if (!state.emittedText && rawNonJsonLines.length > 0) {
      const fallbackText = rawNonJsonLines.join('\n').trim();
      if (isAuthErrorText(fallbackText)) yield { kind: 'auth-error', detail: fallbackText.slice(0, 500) };
      else if (fallbackText) yield { kind: 'text', text: fallbackText };
    }
  } finally {
    rl.close();
    clearTimeout(timer);
    if (forceKillTimer) clearTimeout(forceKillTimer);
    signal?.removeEventListener('abort', onAbort);
  }
}
