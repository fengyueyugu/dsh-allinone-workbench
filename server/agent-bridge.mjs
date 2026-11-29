import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AUGMENTED_PATH, OMLX_BASE, getOmlxApiKey, resolveOmlxBase } from './quota-engine.mjs';
import { readDshDeepSeekApiKeyInternal } from './project-map-engine.mjs';

const HOME = os.homedir();
const TEMP_MEDIA_DIR = path.join(os.tmpdir(), 'workbench-test-media');

function resolveBin(name) {
  for (const dir of AUGMENTED_PATH.split(':')) {
    if (!dir) continue;
    const p = path.join(dir, name);
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return p;
    } catch {}
  }
  return null;
}

function stripAnsi(s) {
  return String(s || '').replace(/\x1B\[[0-9;?]*[ -/]*[@-~]/g, '');
}

/**
 * Fast mixed CJK/ASCII BPE token estimator for live streaming tok/s feedback.
 * CJK ideographs average ~1.45 chars/token; ASCII words/code average ~3.8 chars/token.
 */
export function estimateTokenCount(text) {
  const s = String(text || '');
  if (!s) return 0;
  let cjk = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjk++;
    }
  }
  const nonCjk = s.length - cjk;
  return Math.max(1, Math.round(cjk / 1.45 + nonCjk / 3.8));
}

function parseDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(String(dataUrl || '').trim());
  if (!m) return null;
  return { mimeType: m[1].trim(), base64: m[2].replace(/\s+/g, '') };
}

function writeTempImages(images) {
  const paths = [];
  if (!Array.isArray(images) || images.length === 0) return paths;
  fs.mkdirSync(TEMP_MEDIA_DIR, { recursive: true });
  for (const img of images) {
    const parsed = parseDataUrl(img?.dataUrl);
    if (!parsed) continue;
    const ext = parsed.mimeType.includes('png')
      ? '.png'
      : parsed.mimeType.includes('webp')
        ? '.webp'
        : parsed.mimeType.includes('gif')
          ? '.gif'
          : '.jpg';
    const filePath = path.join(TEMP_MEDIA_DIR, `img-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
    fs.writeFileSync(filePath, Buffer.from(parsed.base64, 'base64'));
    paths.push(filePath);
  }
  return paths;
}

function cleanupTempFiles(paths) {
  for (const p of paths || []) {
    try { fs.unlinkSync(p); } catch {}
  }
}

function buildWorkspaceSystemHint(cwd) {
  const safeCwd = cwd && fs.existsSync(cwd) ? cwd : HOME;
  let entries = [];
  try {
    entries = fs
      .readdirSync(safeCwd, { withFileTypes: true })
      .filter((d) => !d.name.startsWith('.DS_Store'))
      .slice(0, 12)
      .map((d) => (d.isDirectory() ? `${d.name}/` : d.name));
  } catch {}
  return [
    '你正在接受 All-in-One Workbench 模型连通性与环境自检测试，请使用清晰易读的 Markdown 结构化作答。',
    `当前绑定的工作目录 (cwd): ${safeCwd}`,
    entries.length > 0 ? `该目录顶层内容（前 ${entries.length} 项）: ${entries.join(', ')}` : '该目录当前为空或无可读项。',
  ].join('\n');
}

function createSpeedTracker(startedAt) {
  let firstTokenAt = null;
  let totalEstTokens = 0;
  const samples = [];

  return {
    push(deltaText) {
      const now = Date.now();
      const dt = estimateTokenCount(deltaText);
      if (firstTokenAt === null) firstTokenAt = now;
      totalEstTokens += dt;
      samples.push({ ts: now, tokens: dt });
      const cutoff = now - 1500;
      while (samples.length > 1 && samples[0].ts < cutoff) samples.shift();

      const elapsedMs = Math.max(1, now - startedAt);
      const ttftMs = Math.max(0, firstTokenAt - startedAt);
      const decodeMs = Math.max(120, now - firstTokenAt);
      const avgTokensPerSec = Number((totalEstTokens / (decodeMs / 1000)).toFixed(1));

      let winTok = 0;
      for (const s of samples) winTok += s.tokens;
      const winSpanMs = Math.max(180, now - samples[0].ts);
      const instantTokensPerSec = Number((winTok / (winSpanMs / 1000)).toFixed(1));

      return {
        outputTokens: totalEstTokens,
        elapsedMs,
        ttftMs,
        avgTokensPerSec,
        instantTokensPerSec,
      };
    },
    finish(exactOutputTokens = null, overrides = {}) {
      const now = Date.now();
      const elapsedMs = Math.max(1, now - startedAt);
      const ttftMs =
        typeof overrides.ttftMs === 'number' && overrides.ttftMs > 0
          ? Math.round(overrides.ttftMs)
          : firstTokenAt !== null
            ? Math.max(0, firstTokenAt - startedAt)
            : elapsedMs;
      const finalTokens =
        typeof exactOutputTokens === 'number' && exactOutputTokens > 0
          ? exactOutputTokens
          : totalEstTokens;
      const decodeSec = Math.max(0.08, (now - (firstTokenAt ?? startedAt)) / 1000);
      const avgTokensPerSec =
        typeof overrides.avgTokensPerSec === 'number' && overrides.avgTokensPerSec > 0
          ? Number(overrides.avgTokensPerSec.toFixed(1))
          : finalTokens > 0
            ? Number((finalTokens / decodeSec).toFixed(1))
            : 0;
      return {
        outputTokens: finalTokens,
        elapsedMs,
        ttftMs,
        avgTokensPerSec,
      };
    },
  };
}

function runSubprocess(bin, args, { cwd, env, timeoutMs = 180000 }) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const outChunks = [];
    const errChunks = [];
    let totalBytes = 0;
    const MAX_BYTES = 8 * 1024 * 1024;
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 2000).unref();
      reject(new Error(`CLI timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stdout.on('data', (c) => {
      if (totalBytes < MAX_BYTES) { outChunks.push(c); totalBytes += c.length; }
    });
    child.stderr.on('data', (c) => {
      if (totalBytes < MAX_BYTES) { errChunks.push(c); totalBytes += c.length; }
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = stripAnsi(Buffer.concat(outChunks).toString('utf8')).trim();
      const stderr = stripAnsi(Buffer.concat(errChunks).toString('utf8')).trim();
      if (code !== 0 && !stdout) {
        return reject(new Error(`Exit ${code}: ${(stderr || 'no output').slice(0, 600)}`));
      }
      resolve({ code, stdout, stderr });
    });
  });
}

export const AGENT_SPECS = [
  { id: 'omlx',        name: 'oMLX Local (Qwen3.8 27B)',    bin: 'omlx',      acp: false, protocol: 'openai-api',  role: '本地隐私/初审/零成本算力' },
  { id: 'antigravity', name: 'Antigravity CLI (agy)',       bin: 'agy',       acp: true,  protocol: 'cli/acp',     role: 'Gemini/Claude 池全能工程代理' },
  { id: 'codex',       name: 'OpenAI Codex CLI',            bin: 'codex',     acp: true,  protocol: 'cli/acp',     role: '复杂重构与严谨单测' },
  { id: 'kiro',        name: 'AWS Kiro CLI',                bin: 'kiro-cli',  acp: true,  protocol: 'cli/acp',     role: 'Spec 驱动产品设计开发' },
  { id: 'claude',      name: 'Claude Code',                 bin: 'claude',    acp: true,  protocol: 'cli/acp',     role: '架构与复杂代码编辑' },
  { id: 'workbuddy',   name: 'Tencent WorkBuddy/CodeBuddy', bin: 'codebuddy', acp: true,  protocol: 'cli/acp',     role: '中文文档/汇报与编码' },
  { id: 'dsh',         name: 'DeepSeek Harness',            bin: 'dsh',       acp: true,  protocol: 'cordis/acp',  role: '个人 Harness 内核与长程任务' },
  { id: 'opencode',    name: 'OpenCode',                    bin: 'opencode',  acp: true,  protocol: 'cli/acp',     role: '多模型开源编程终端 (已接oMLX)' },
  { id: 'devin',       name: 'Cognition Devin CLI',         bin: 'devin',     acp: false, protocol: 'cli/mcp',     role: '云端异步无人值守任务' },
];

export async function probeAgentFleet() {
  let omlxOnline = false;
  let omlxModels = [];
  try {
    const c = new AbortController();
    setTimeout(() => c.abort(), 2000);
    const r = await fetch(`${OMLX_BASE}/models`, { signal: c.signal });
    if (r.ok) {
      const j = await r.json();
      omlxOnline = true;
      omlxModels = (j.data || []).map((m) => m.id);
    }
  } catch {}

  return AGENT_SPECS.map((spec) => {
    const resolved = resolveBin(spec.bin);
    return {
      ...spec,
      available: spec.id === 'omlx' ? omlxOnline : Boolean(resolved),
      resolvedPath: spec.id === 'omlx' ? OMLX_BASE : resolved,
      models: spec.id === 'omlx' ? omlxModels : undefined,
    };
  });
}

export async function callOmlxLocal({ prompt, systemPrompt = '', model = 'Qwen3.8-27B-oQ6', maxTokens = 2048, temperature = 0.2 }) {
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: prompt });

  const started = Date.now();
  const res = await fetch(`${OMLX_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getOmlxApiKey()}` },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature, stream: false }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`oMLX HTTP ${res.status}: ${txt.slice(0, 300)}`);
  }
  const data = await res.json();
  const msg = data.choices?.[0]?.message || {};
  return {
    agent: 'omlx',
    model: data.model || model,
    durationMs: Date.now() - started,
    usage: data.usage || null,
    output: msg.content || msg.reasoning_content || '',
  };
}

const VALID_WORKBUDDY_LEGACY_FALLBACK = new Set(['deepseek-v4', 'glm-5']);

function buildCliCommandSpec(agent, { prompt, cwd, model, effort, streamJson = false }) {
  let bin = null;
  let args = [];
  let parserMode = 'raw';

  switch (agent) {
    case 'codex':
      bin = resolveBin('codex');
      args = ['exec', '--skip-git-repo-check', '--dangerously-bypass-approvals-and-sandbox', '-C', cwd];
      if (streamJson) {
        args.push('--json');
        parserMode = 'codex-ndjson';
      }
      if (model) args.push('-m', model);
      if (effort) args.push('-c', `model_reasoning_effort=${effort}`);
      args.push('--', prompt);
      break;
    case 'antigravity':
    case 'agy':
      bin = resolveBin('agy') || path.join(HOME, '.gemini/bin/agy');
      args = ['--dangerously-skip-permissions'];
      if (streamJson) {
        args.push('--output-format', 'stream-json');
        parserMode = 'agy-ndjson';
      }
      if (model) args.push('--model', model);
      if (effort) args.push('--effort', effort);
      args.push(`--print=${prompt}`);
      break;
    case 'kiro':
      bin = resolveBin('kiro-cli');
      args = ['chat', '--no-interactive', '--trust-workspace', '--trust-all-tools'];
      if (model) args.push('--model', model);
      if (effort) args.push('--effort', effort);
      args.push('--', prompt);
      break;
    case 'claude':
      bin = resolveBin('claude');
      args = [];
      if (model) args.push('--model', model);
      if (effort) args.push('--effort', effort);
      if (streamJson) {
        args.push('-p', prompt, '--output-format', 'stream-json', '--verbose', '--include-partial-messages');
        parserMode = 'anthropic-ndjson';
      } else {
        args.push('-p', prompt);
      }
      break;
    case 'workbuddy': {
      bin = resolveBin('codebuddy');
      const safeModel = !model || VALID_WORKBUDDY_LEGACY_FALLBACK.has(model) ? 'auto' : model;
      args = ['-p', '-y', '--model', safeModel];
      if (effort) args.push('--effort', effort);
      if (streamJson) {
        args.push('--output-format', 'stream-json', '--include-partial-messages');
        parserMode = 'anthropic-ndjson';
      }
      args.push(prompt);
      break;
    }
    case 'opencode':
      bin = resolveBin('opencode');
      args = ['run'];
      if (model) args.push('-m', model);
      args.push(prompt);
      parserMode = 'opencode-raw';
      break;
    case 'devin':
      bin = resolveBin('devin');
      args = ['--permission-mode', 'auto', '--respect-workspace-trust', 'false'];
      if (model) args.push('--model', model);
      args.push('-p', prompt);
      break;
    default:
      throw new Error(`Unsupported dispatch agent: ${agent}`);
  }
  return { bin, args, parserMode };
}

export async function dispatchToAgent({ agent, prompt, cwd = process.cwd(), model = '', effort = '', timeoutMs = 180000 }) {
  if (!prompt || !String(prompt).trim()) throw new Error('prompt is required');

  if (agent === 'omlx') {
    return await callOmlxLocal({ prompt, systemPrompt: buildWorkspaceSystemHint(cwd), model: model || 'Qwen3.8-27B-oQ6' });
  }

  const started = Date.now();
  const effectiveCwd = cwd && fs.existsSync(cwd) ? cwd : HOME;
  const { bin, args } = buildCliCommandSpec(agent, { prompt, cwd: effectiveCwd, model, effort, streamJson: false });
  if (!bin) throw new Error(`CLI binary for '${agent}' not found on PATH`);

  const { stdout, stderr } = await runSubprocess(bin, args, {
    cwd: effectiveCwd,
    timeoutMs,
    env: { ...process.env, PATH: AUGMENTED_PATH },
  });

  return {
    agent,
    model: model || 'default',
    effort: effort || null,
    bin,
    cwd: effectiveCwd,
    durationMs: Date.now() - started,
    output: (stdout || stderr || '').trim().slice(0, 24000),
  };
}

/**
 * Real-time Streaming Model Test Dispatcher across ALL 10 supported engines
 * (supports Text Chat, Multimodal Vision, and OCR image uploads!).
 */
export async function dispatchToAgentStream({
  agent,
  prompt,
  cwd = process.cwd(),
  model = '',
  effort = '',
  images = [],
  testKind = 'chat',
  timeoutMs = 180000,
  signal = null,
  hostBridge = null,
  onEvent = () => {},
}) {
  const safeImages = Array.isArray(images) ? images.filter((x) => x && typeof x.dataUrl === 'string' && x.dataUrl.startsWith('data:image/')) : [];
  const effectivePrompt = String(prompt || '').trim() || (safeImages.length > 0 ? '请详细识别并提取图片中的所有内容。' : '');
  if (!effectivePrompt) throw new Error('prompt is required');

  const normAgent = String(agent || '').trim().toLowerCase();
  const effectiveCwd = cwd && fs.existsSync(cwd) ? cwd : HOME;
  const startedAt = Date.now();
  const speed = createSpeedTracker(startedAt);
  let accumulatedText = '';
  let accumulatedReasoning = '';
  let exactUsage = null;
  let hardwareSpeedOverrides = {};

  onEvent({
    type: 'start',
    agent: normAgent,
    model: model || 'default',
    effort: effort || null,
    cwd: effectiveCwd,
    testKind,
    imageCount: safeImages.length,
    startedAt,
  });

  const emitChunk = (channel, text) => {
    if (!text) return;
    if (channel === 'reasoning') accumulatedReasoning += text;
    else accumulatedText += text;
    const stats = speed.push(text);
    onEvent({
      type: 'delta',
      channel,
      text,
      ...stats,
    });
  };

  // 1. Local oMLX OpenAI-compatible SSE stream (supports Text + Vision + OCR!)
  if (normAgent === 'omlx') {
    const targetModel = model || 'Qwen3.8-27B-oQ6';
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const onParentAbort = () => ac.abort();
    signal?.addEventListener('abort', onParentAbort, { once: true });

    const messages = [];
    if (testKind !== 'ocr' && safeImages.length === 0) {
      messages.push({ role: 'system', content: buildWorkspaceSystemHint(effectiveCwd) });
    }
    if (safeImages.length > 0) {
      const parts = safeImages.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } }));
      parts.push({ type: 'text', text: effectivePrompt });
      messages.push({ role: 'user', content: parts });
    } else {
      messages.push({ role: 'user', content: effectivePrompt });
    }

    try {
      const res = await fetch(`${OMLX_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getOmlxApiKey()}`,
        },
        body: JSON.stringify({
          model: targetModel,
          messages,
          max_tokens: 2048,
          temperature: testKind === 'ocr' ? 0.05 : 0.2,
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const txt = await res.text().catch(() => '');
        throw new Error(`oMLX HTTP ${res.status}: ${txt.slice(0, 300)}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const j = JSON.parse(payload);
            const delta = j.choices?.[0]?.delta;
            if (delta?.reasoning_content) emitChunk('reasoning', delta.reasoning_content);
            if (delta?.content) emitChunk('text', delta.content);
            if (j.usage) {
              exactUsage = {
                inputTokens: j.usage.prompt_tokens || j.usage.input_tokens || 0,
                outputTokens: j.usage.completion_tokens || j.usage.output_tokens || 0,
              };
              if (typeof j.usage.generation_tokens_per_second === 'number' && j.usage.generation_tokens_per_second > 0) {
                hardwareSpeedOverrides.avgTokensPerSec = j.usage.generation_tokens_per_second;
              }
              if (typeof j.usage.time_to_first_token === 'number' && j.usage.time_to_first_token > 0) {
                hardwareSpeedOverrides.ttftMs = j.usage.time_to_first_token * 1000;
              }
            }
          } catch {}
        }
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onParentAbort);
    }

    const fin = speed.finish(exactUsage?.outputTokens || null, hardwareSpeedOverrides);
    const donePayload = {
      type: 'done',
      agent: 'omlx',
      model: targetModel,
      effort: effort || null,
      cwd: effectiveCwd,
      output: accumulatedText,
      reasoning: accumulatedReasoning,
      inputTokens: exactUsage?.inputTokens || estimateTokenCount(effectivePrompt),
      outputTokens: fin.outputTokens,
      durationMs: fin.elapsedMs,
      ttftMs: fin.ttftMs,
      avgTokensPerSec: fin.avgTokensPerSec,
      usage: exactUsage,
    };
    onEvent(donePayload);
    return donePayload;
  }

  // 2. Native DeepSeek routes (DS · API Key / DS · 账号, supports Text + Vision!)
  if (normAgent === 'deepseek-apikey' || normAgent === 'deepseek-account') {
    const providerId = normAgent === 'deepseek-account' ? 'deepseek-account' : 'deepseek-official';
    const targetModel = model || 'deepseek-flash';
    const systemPrompt = safeImages.length > 0 ? '' : buildWorkspaceSystemHint(effectiveCwd);

    if (hostBridge && typeof hostBridge.streamNativeProvider === 'function' && safeImages.length === 0) {
      const res = await hostBridge.streamNativeProvider({
        providerId,
        model: targetModel,
        effort,
        systemPrompt,
        prompt: effectivePrompt,
        signal,
        timeoutMs,
        onChunk: (channel, text) => emitChunk(channel, text),
      });
      if (res?.usage) exactUsage = res.usage;
    } else if (normAgent === 'deepseek-apikey') {
      const apiKey = readDshDeepSeekApiKeyInternal();
      if (!apiKey) throw new Error('尚未配置 DEEPSEEK_API_KEY，请在上方「账号与鉴权」卡片中输入 API Key');
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeoutMs);
      const onParentAbort = () => ac.abort();
      signal?.addEventListener('abort', onParentAbort, { once: true });

      const userContent =
        safeImages.length > 0
          ? [
              ...safeImages
                .map((img) => parseDataUrl(img.dataUrl))
                .filter(Boolean)
                .map((p) => ({
                  type: 'image',
                  source: { type: 'base64', media_type: p.mimeType, data: p.base64 },
                })),
              { type: 'text', text: effectivePrompt },
            ]
          : effectivePrompt;

      try {
        const res = await fetch('https://api.deepseek.com/anthropic/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: targetModel,
            max_tokens: 2048,
            ...(systemPrompt ? { system: systemPrompt } : {}),
            messages: [{ role: 'user', content: userContent }],
            stream: true,
          }),
          signal: ac.signal,
        });
        if (!res.ok || !res.body) {
          const txt = await res.text().catch(() => '');
          throw new Error(`DeepSeek API HTTP ${res.status}: ${txt.slice(0, 300)}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) !== -1) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const ev = JSON.parse(payload);
              if (ev.type === 'content_block_delta') {
                if (ev.delta?.type === 'thinking_delta' && ev.delta.thinking) emitChunk('reasoning', ev.delta.thinking);
                else if (ev.delta?.type === 'text_delta' && ev.delta.text) emitChunk('text', ev.delta.text);
              } else if (ev.type === 'message_delta' && ev.usage) {
                exactUsage = {
                  inputTokens: exactUsage?.inputTokens || 0,
                  outputTokens: ev.usage.output_tokens || 0,
                };
              } else if (ev.type === 'message_start' && ev.message?.usage) {
                exactUsage = {
                  inputTokens: ev.message.usage.input_tokens || 0,
                  outputTokens: exactUsage?.outputTokens || 0,
                };
              }
            } catch {}
          }
        }
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onParentAbort);
      }
    } else if (hostBridge && typeof hostBridge.streamNativeProvider === 'function') {
      // DeepSeek Account multimodal fallback via native bridge
      const tempPaths = writeTempImages(safeImages);
      try {
        const augmented = tempPaths.length > 0
          ? `用户上传了图片文件：${tempPaths.join(', ')}\n\n${effectivePrompt}`
          : effectivePrompt;
        const res = await hostBridge.streamNativeProvider({
          providerId,
          model: targetModel,
          effort,
          systemPrompt,
          prompt: augmented,
          signal,
          timeoutMs,
          onChunk: (channel, text) => emitChunk(channel, text),
        });
        if (res?.usage) exactUsage = res.usage;
      } finally {
        cleanupTempFiles(tempPaths);
      }
    } else {
      throw new Error('DS · 账号模式需在 DeepSeek Harness 客户端内运行测试（内嵌 DSH 账号通道）');
    }

    const fin = speed.finish(exactUsage?.outputTokens || null);
    const donePayload = {
      type: 'done',
      agent: normAgent,
      model: targetModel,
      effort: effort || null,
      cwd: effectiveCwd,
      output: accumulatedText,
      reasoning: accumulatedReasoning,
      inputTokens: exactUsage?.inputTokens || estimateTokenCount(effectivePrompt),
      outputTokens: fin.outputTokens,
      durationMs: fin.elapsedMs,
      ttftMs: fin.ttftMs,
      avgTokensPerSec: fin.avgTokensPerSec,
      usage: exactUsage,
    };
    onEvent(donePayload);
    return donePayload;
  }

  // 3. Official Local CLIs (Antigravity, Codex, Kiro, Claude, WorkBuddy, OpenCode, Devin)
  const tempImagePaths = writeTempImages(safeImages);
  const cliPrompt =
    tempImagePaths.length > 0
      ? `请读取并识别以下本地图片文件：${tempImagePaths.join(', ')}\n\n${effectivePrompt}`
      : effectivePrompt;

  const useStreamJson = ['antigravity', 'agy', 'claude', 'workbuddy', 'codex'].includes(normAgent);
  const { bin, args, parserMode } = buildCliCommandSpec(normAgent, {
    prompt: cliPrompt,
    cwd: effectiveCwd,
    model,
    effort,
    streamJson: useStreamJson,
  });
  if (!bin) {
    cleanupTempFiles(tempImagePaths);
    throw new Error(`未找到 ${normAgent} 官方 CLI 可执行文件`);
  }

  try {
    await new Promise((resolve, reject) => {
      const child = spawn(bin, args, {
        cwd: effectiveCwd,
        env: { ...process.env, PATH: AUGMENTED_PATH, NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stderrBuf = '';
      let lineBuf = '';
      let opencodeStrippedHeader = false;
      let settled = false;

      const killChild = () => {
        try { child.kill('SIGTERM'); } catch {}
        setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 1500).unref();
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        killChild();
        reject(new Error(`测试超时（>${Math.round(timeoutMs / 1000)}s）`));
      }, timeoutMs);

      const onParentAbort = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        killChild();
        reject(new Error('用户已停止测试'));
      };
      signal?.addEventListener('abort', onParentAbort, { once: true });

      const handleNdjsonLine = (rawLine) => {
        const trimmed = rawLine.trim();
        if (!trimmed || !trimmed.startsWith('{')) return;
        try {
          const ev = JSON.parse(trimmed);
          if (parserMode === 'agy-ndjson') {
            // Verified Antigravity `agy --output-format stream-json` schema
            if (ev.event === 'step_update' && ev.step_update) {
              const su = ev.step_update;
              if (su.thinking_delta) emitChunk('reasoning', su.thinking_delta);
              if (su.text_delta) emitChunk('text', su.text_delta);
              if (su.usage) {
                exactUsage = {
                  inputTokens: su.usage.input_tokens || 0,
                  outputTokens: (su.usage.output_tokens || 0) + (su.usage.thinking_tokens || 0),
                };
              }
            } else if (ev.event === 'result' && ev.result) {
              if (!accumulatedText && typeof ev.result.response === 'string') {
                emitChunk('text', ev.result.response);
              }
              if (ev.result.usage) {
                exactUsage = {
                  inputTokens: ev.result.usage.input_tokens || 0,
                  outputTokens: (ev.result.usage.output_tokens || 0) + (ev.result.usage.thinking_tokens || 0),
                };
              }
            }
          } else if (parserMode === 'anthropic-ndjson') {
            // Verified Claude Code & WorkBuddy/CodeBuddy `--output-format stream-json --include-partial-messages`
            if (ev.type === 'stream_event' && ev.event) {
              if (ev.event.type === 'content_block_delta') {
                const d = ev.event.delta;
                if (d?.type === 'thinking_delta' && d.thinking) emitChunk('reasoning', d.thinking);
                else if (d?.type === 'text_delta' && d.text) emitChunk('text', d.text);
              } else if (ev.event.type === 'message_delta' && ev.event.usage) {
                exactUsage = {
                  inputTokens: ev.event.usage.input_tokens || exactUsage?.inputTokens || 0,
                  outputTokens: ev.event.usage.output_tokens || exactUsage?.outputTokens || 0,
                };
              }
            } else if (ev.type === 'result') {
              if (ev.is_error && ev.result) {
                stderrBuf += `\n${ev.result}`;
              } else if (!accumulatedText && typeof ev.result === 'string') {
                emitChunk('text', ev.result);
              }
              if (ev.usage) {
                exactUsage = {
                  inputTokens: ev.usage.input_tokens || exactUsage?.inputTokens || 0,
                  outputTokens: ev.usage.output_tokens || exactUsage?.outputTokens || 0,
                };
              }
            }
          } else if (parserMode === 'codex-ndjson') {
            // Verified `codex exec --json` schema
            if (ev.type === 'item.completed' && ev.item) {
              if (ev.item.type === 'reasoning' && ev.item.text) emitChunk('reasoning', ev.item.text + '\n');
              else if (ev.item.type === 'agent_message' && ev.item.text) emitChunk('text', ev.item.text);
            } else if (ev.type === 'turn.completed' && ev.usage) {
              exactUsage = {
                inputTokens: ev.usage.input_tokens || 0,
                outputTokens: ev.usage.output_tokens || 0,
              };
            } else if (ev.type === 'error' && ev.message) {
              stderrBuf += `\n${ev.message}`;
            }
          }
        } catch {}
      };

      child.stdout.on('data', (chunk) => {
        let str = stripAnsi(chunk.toString('utf8'));
        if (parserMode === 'raw') {
          emitChunk('text', str);
        } else if (parserMode === 'opencode-raw') {
          if (!opencodeStrippedHeader) {
            str = str.replace(/^\s*>\s*build\s*·[^\n]*\n+/i, '');
            if (str.trim()) opencodeStrippedHeader = true;
          }
          if (str) emitChunk('text', str);
        } else {
          lineBuf += str;
          let nl;
          while ((nl = lineBuf.indexOf('\n')) !== -1) {
            handleNdjsonLine(lineBuf.slice(0, nl));
            lineBuf = lineBuf.slice(nl + 1);
          }
        }
      });

      child.stderr.on('data', (chunk) => {
        if (stderrBuf.length < 16000) stderrBuf += stripAnsi(chunk.toString('utf8'));
      });

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onParentAbort);
        reject(err);
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onParentAbort);
        if (parserMode !== 'raw' && parserMode !== 'opencode-raw' && lineBuf.trim()) handleNdjsonLine(lineBuf);
        if (code !== 0 && !accumulatedText.trim()) {
          reject(new Error(`CLI 退出码 ${code}: ${(stderrBuf || '无输出').trim().slice(0, 500)}`));
        } else {
          resolve();
        }
      });
    });
  } finally {
    cleanupTempFiles(tempImagePaths);
  }

  const fin = speed.finish(exactUsage?.outputTokens || null);
  const donePayload = {
    type: 'done',
    agent: normAgent,
    model: model || 'default',
    effort: effort || null,
    cwd: effectiveCwd,
    output: accumulatedText.trim(),
    reasoning: accumulatedReasoning.trim(),
    inputTokens: exactUsage?.inputTokens || estimateTokenCount(effectivePrompt),
    outputTokens: fin.outputTokens,
    durationMs: fin.elapsedMs,
    ttftMs: fin.ttftMs,
    avgTokensPerSec: fin.avgTokensPerSec,
    usage: exactUsage,
  };
  onEvent(donePayload);
  return donePayload;
}

// ============================================================================
// Dedicated Multimodal Model Test Executors (Embedding · TTS · ASR · Image Gen)
// ============================================================================
export async function runEmbeddingTest({ model, texts = [] }) {
  const cleanTexts = (Array.isArray(texts) ? texts : [texts]).map((t) => String(t || '').trim()).filter(Boolean);
  if (cleanTexts.length === 0) throw new Error('请输入至少一段待向量化的文本');
  const startedAt = Date.now();
  const res = await fetch(`${OMLX_BASE}/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getOmlxApiKey()}` },
    body: JSON.stringify({ model, input: cleanTexts }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Embedding HTTP ${res.status}: ${txt.slice(0, 300)}`);
  }
  const j = await res.json();
  const durationMs = Math.max(1, Date.now() - startedAt);
  const vecs = (j.data || []).map((d) => d.embedding || []);
  const dim = vecs[0]?.length || 0;
  let cosine = null;
  if (vecs.length >= 2 && vecs[0].length && vecs[1].length) {
    let dot = 0, n1 = 0, n2 = 0;
    const len = Math.min(vecs[0].length, vecs[1].length);
    for (let i = 0; i < len; i++) {
      dot += vecs[0][i] * vecs[1][i];
      n1 += vecs[0][i] * vecs[0][i];
      n2 += vecs[1][i] * vecs[1][i];
    }
    cosine = Number((dot / (Math.sqrt(n1) * Math.sqrt(n2) || 1)).toFixed(4));
  }
  const totalTokens = j.usage?.total_tokens || j.usage?.prompt_tokens || cleanTexts.reduce((s, t) => s + estimateTokenCount(t), 0);
  const tokensPerSec = Number((totalTokens / (durationMs / 1000)).toFixed(1));
  return {
    ok: true,
    model,
    dimensions: dim,
    count: vecs.length,
    cosineSimilarity: cosine,
    similarityPercent: cosine != null ? Number(((cosine + 1) * 50).toFixed(1)) : null,
    cosinePercent: cosine != null ? Number((Math.max(0, cosine) * 100).toFixed(1)) : null,
    vectorPreviews: vecs.map((v) => v.slice(0, 8).map((x) => Number(x.toFixed(4)))),
    totalTokens,
    durationMs,
    tokensPerSec,
  };
}

export async function listOmlxVoices() {
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 2500);
    const res = await fetch(`${OMLX_BASE}/audio/voices`, {
      headers: { Authorization: `Bearer ${getOmlxApiKey()}` },
      signal: ac.signal,
    });
    clearTimeout(t);
    if (res.ok) {
      const j = await res.json();
      const raw = Array.isArray(j) ? j : Array.isArray(j.voices) ? j.voices : Array.isArray(j.data) ? j.data : [];
      const mapped = raw.map((v) => (typeof v === 'string' ? { id: v, name: v } : { id: v.id || v.name || String(v), name: v.name || v.id || String(v) })).filter((v) => v.id);
      if (mapped.length > 0) return mapped;
    }
  } catch {}
  return [
    { id: 'alloy', name: 'Alloy (均衡)' },
    { id: 'nova', name: 'Nova (自然女声)' },
    { id: 'echo', name: 'Echo (清澈男声)' },
    { id: 'shimmer', name: 'Shimmer (柔和)' },
  ];
}

export async function runTtsTest({ model, text, voice = 'alloy', speed = 1.0, format = 'wav' }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) throw new Error('请输入待合成朗读的文本');
  const startedAt = Date.now();
  const res = await fetch(`${OMLX_BASE}/audio/speech`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getOmlxApiKey()}` },
    body: JSON.stringify({
      model,
      input: cleanText,
      voice: voice || 'alloy',
      speed: Math.max(0.5, Math.min(2.0, Number(speed) || 1.0)),
      response_format: format || 'wav',
    }),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`TTS HTTP ${res.status}: ${errTxt.slice(0, 300)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const mimeType = res.headers.get('content-type') || (format === 'mp3' ? 'audio/mpeg' : 'audio/wav');
  const durationMs = Math.max(1, Date.now() - startedAt);
  const charsPerSec = Number((cleanText.length / (durationMs / 1000)).toFixed(1));
  return {
    ok: true,
    model,
    voice,
    speed: Number(speed) || 1.0,
    mimeType,
    bytes: buf.length,
    audioDataUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
    charCount: cleanText.length,
    durationMs,
    charsPerSec,
  };
}

export async function runAsrTest({ model, audioDataUrl, fileName = 'audio.wav', language = '' }) {
  const parsed = parseDataUrl(audioDataUrl);
  if (!parsed) throw new Error('请先上传有效的音频文件（WAV / MP3 / M4A / OGG）');
  const startedAt = Date.now();
  const bytes = Buffer.from(parsed.base64, 'base64');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: parsed.mimeType }), fileName || 'audio.wav');
  form.append('model', model);
  if (language) form.append('language', language);

  const res = await fetch(`${OMLX_BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getOmlxApiKey()}` },
    body: form,
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`ASR HTTP ${res.status}: ${errTxt.slice(0, 300)}`);
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : { text: await res.text() };
  const text = String(data.text || '').trim();
  const durationMs = Math.max(1, Date.now() - startedAt);
  const charsPerSec = text ? Number((text.length / (durationMs / 1000)).toFixed(1)) : 0;
  return {
    ok: true,
    model,
    text,
    language: data.language || language || 'auto',
    durationMs,
    charsPerSec,
    tokenCount: estimateTokenCount(text),
  };
}

export async function runImageGenTest({ agent = 'omlx', model, prompt, size = '1024x1024', quality = 'standard' }) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('请输入生图提示词');
  const startedAt = Date.now();
  const endpoint = agent === 'omlx' ? `${OMLX_BASE}/images/generations` : null;
  if (!endpoint) {
    throw new Error(`当前引擎 ${agent} 未暴露本地 OpenAI Images API 端点；若使用 oMLX 生图模型或自定义 OpenAI-compatible 接口请先在对应服务启用 /v1/images/generations。`);
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getOmlxApiKey()}` },
    body: JSON.stringify({ model, prompt: cleanPrompt, size, quality, n: 1, response_format: 'b64_json' }),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`生图 HTTP ${res.status}: ${errTxt.slice(0, 320)}`);
  }
  const j = await res.json();
  const durationMs = Math.max(1, Date.now() - startedAt);
  const images = (j.data || []).map((item) => ({
    dataUrl: item.b64_json ? `data:image/png;base64,${item.b64_json}` : item.url,
    revisedPrompt: item.revised_prompt || null,
  })).filter((x) => x.dataUrl);
  return { ok: true, model, size, quality, durationMs, images };
}
