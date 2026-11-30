/**
 * allinone-workbench — Unified Host Plugin for DeepSeek Harness (Zero Fork, Zero API Proxy)
 *
 * Combines ALL capabilities into a single DSH Cordis plugin:
 *   1. Native LlmAdapter extending DSH's bottom-right Model & Reasoning Effort selector
 *      with official local CLIs: Codex (`codex`), Kiro (`kiro-cli`).
 *      (Antigravity is strictly read-only local transcript telemetry — zero `agy` invocation.)
 *   2. Zero-fork live Provider & Model Whitelist filtering on `ctx.llm` covering BOTH
 *      built-in DSH providers (`deepseek-account`, `deepseek-official`, `omlx-local`) AND
 *      CLI providers, plus exact DSH-spec normalized `usage` buckets for all 3 CLIs.
 *   3. DSH-embedded Workbench Hub lifecycle (auto-starts with DSH, auto-stops on DSH quit).
 *   4. Cross-model context bridge (`resume-direct` / `resume-delta` / `fresh-handoff`).
 *   5. Same-name auto project mapping + official CLI login detection + `/quota` & `/cli-login`.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  CLI_META,
  checkCliAuth,
  invalidateCliAuthCache,
  lookupDshWorkspaceMeta,
  resolveProjectMappingAuto,
} from '../../server/project-map-engine.mjs';
import {
  ENABLED_MODELS_PATH,
  filterEnabledModels,
  isEngineEnabled,
  normalizeEngineKey,
} from '../../server/model-whitelist-engine.mjs';
import { appendTelemetryRecord } from '../../server/token-analytics-engine.mjs';
import { startWorkbenchHubServer } from '../../server/web-server.mjs';
import {
  PROVIDERS,
  PROVIDER_IDS,
  clearCatalogCache,
  getActiveProviderIds,
  listProviderModels,
  resolveCliModelArg,
  resolveProviderModel,
} from './catalog.js';
import {
  buildCliTurnPlan,
  extractDialogueTurns,
  extractDshWorkingDirectory,
  recordCompletedCliTurn,
} from './context-bridge.js';
import { normalizeDshUsage, runOfficialCliStream } from './cli-runners.js';

export const name = 'allinone-workbench';
export const inject = ['llm'];

const HUB_URL = process.env.WORKBENCH_HUB_URL || 'http://127.0.0.1:4310';

const CLI_ALIASES = {
  codex: 'codex',
  kiro: 'kiro',
};

function formatAuthGuidanceMarkdown(cliKey, detail) {
  const meta = CLI_META[cliKey] || { displayName: cliKey, officialLoginCmd: cliKey, officialLoginSummary: '' };
  const lines = [
    `### 🔐 需要先完成 ${meta.displayName} 官方登录`,
    '',
    `检测到本机 **${meta.displayName}** 当前尚未登录或登录会话已过期。`,
    '',
    '> **合规与防封号保障**：`allinone-workbench` 严格通过本机官方 CLI 直接执行，**绝不代理第三方 API 或转发 OAuth Token**，请通过官方网页 OAuth 完成登录。',
    '',
    '#### 官方登录方式（任选其一）',
    `1. **一键拉起官方网页登录**：在输入框发送 \`/cli-login ${cliKey}\`，或点击右上角 **All-in-One 工作台 → CLI 渠道** 卡片中的登录按钮。`,
    `2. **终端手动执行官方命令**：`,
    '```bash',
    meta.officialLoginCmd,
    '```',
    '',
    meta.officialLoginSummary,
  ];
  if (detail) {
    lines.push('', `<details><summary>CLI 诊断信息</summary>\n\n\`\`\`text\n${String(detail).slice(0, 400)}\n\`\`\`\n</details>`);
  }
  return lines.join('\n');
}

function describeContextMode(plan) {
  switch (plan.mode) {
    case 'resume-direct':
      return '原生续聊（命中缓存，零重复上下文）';
    case 'resume-delta':
      return `原生续聊 + 增量同步 ${plan.deltaTurnCount} 条跨模型进展${plan.compressed ? '（本地 oMLX 压缩）' : ''}`;
    case 'fresh-handoff':
      return `新建 CLI 会话 + 交接前 ${plan.priorTurnCount} 条历史${plan.compressed ? '（本地 oMLX 提炼）' : ''}`;
    default:
      return '新建 CLI 会话';
  }
}

function describeMappingSource(source) {
  switch (source) {
    case 'saved': return '已保存映射';
    case 'auto-path': return '精确匹配同目录（自动选中）';
    case 'auto-name': return '同名自动映射';
    case 'auto-created': return '自动创建同名项目并绑定同目录';
    case 'user-mapped': return '用户指定映射';
    case 'user-created': return '用户新建映射';
    default: return '自动绑定当前目录';
  }
}

class OfficialCliLlmAdapter {
  constructor(ctx) {
    this.ctx = ctx;
  }

  providerInfo(provider) {
    const meta = PROVIDERS[provider];
    return meta ? { id: meta.id, name: meta.name } : { id: provider, name: provider };
  }

  providerRetryPolicy(_provider) {
    return { maxRetries: 0, baseDelayMs: 0, maxDelayMs: 0, retryableCodes: [] };
  }

  imageRequestPricing(_provider, _model) {
    return undefined;
  }

  imageRequestTarget(_provider, _model, image) {
    return { width: image.width, height: image.height, maxBytes: image.bytes };
  }

  async listModels(provider) {
    return listProviderModels(provider);
  }

  async resolveModel(provider, model, _signal) {
    return resolveProviderModel(provider, model);
  }

  async prepareCall(provider, model, signal) {
    return {
      model: await this.resolveModel(provider, model, signal),
      stream: (options) => this.stream(options),
    };
  }

  async *stream(options) {
    const providerId = options.provider;
    const providerMeta = PROVIDERS[providerId];
    const cliKey = providerMeta?.cliKey;
    if (!cliKey) {
      yield {
        type: 'finish',
        reason: { kind: 'error', failure: { code: 'NO_ADAPTER', message: `Unknown CLI provider: ${providerId}` } },
      };
      return;
    }

    const signal = options.signal;
    const reasoningIndex = 0;
    const textIndex = 1;
    let reasoningStarted = false;
    let textStarted = false;
    let accumulatedReasoning = '';
    let accumulatedText = '';

    const emitReasoning = function* (chunkText) {
      if (!chunkText) return;
      if (!reasoningStarted) {
        reasoningStarted = true;
        yield { type: 'block-start', index: reasoningIndex, blockType: 'reasoning' };
      }
      accumulatedReasoning += chunkText;
      yield { type: 'reasoning-delta', index: reasoningIndex, text: chunkText };
    };

    const emitText = function* (chunkText) {
      if (!chunkText) return;
      if (reasoningStarted) {
        yield { type: 'block-end', index: reasoningIndex, block: { type: 'reasoning', text: accumulatedReasoning } };
        reasoningStarted = false;
      }
      if (!textStarted) {
        textStarted = true;
        yield { type: 'block-start', index: textIndex, blockType: 'text' };
      }
      accumulatedText += chunkText;
      yield { type: 'text-delta', index: textIndex, text: chunkText };
    };

    const closeOpenBlocks = function* () {
      if (reasoningStarted) {
        yield { type: 'block-end', index: reasoningIndex, block: { type: 'reasoning', text: accumulatedReasoning } };
        reasoningStarted = false;
      }
      if (textStarted) {
        yield { type: 'block-end', index: textIndex, block: { type: 'text', text: accumulatedText } };
        textStarted = false;
      }
    };

    // 1. Official CLI Login Preflight
    const auth = await checkCliAuth(cliKey, false);
    if (signal?.aborted) {
      yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: '已取消' } } };
      return;
    }
    if (!auth.loggedIn) {
      invalidateCliAuthCache(cliKey);
      yield* emitText(formatAuthGuidanceMarkdown(cliKey, auth.detail));
      yield* closeOpenBlocks();
      yield { type: 'finish', reason: { kind: 'stop' } };
      return;
    }

    // 2. Zero-Friction Automatic Project Mapping:
    //    - Exact directory / same name -> auto-selected automatically.
    //    - No match -> automatically creates same-name project bound to the same local directory.
    const dshPath = extractDshWorkingDirectory(this.ctx, options);
    const wsMeta = lookupDshWorkspaceMeta(dshPath);
    const mappingOutcome = await resolveProjectMappingAuto({
      dshPath: wsMeta.normalizedPath,
      dshTitle: wsMeta.title,
      cliKey,
    });

    if (signal?.aborted) {
      yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: '已取消' } } };
      return;
    }

    const mapping = mappingOutcome.mapping;
    const targetPath = mapping.targetPath;
    const targetName = mapping.targetName;

    // 3. Cross-Model Context Plan
    const turnsBeforeReply = extractDialogueTurns(options.messages);
    let plan = await buildCliTurnPlan({
      dshSessionId: options.sessionId,
      providerId,
      cliKey,
      targetPath,
      messages: options.messages,
      signal,
      forceFresh: false,
    });

    const [cliModelArg, resolvedInfo] = await Promise.all([
      resolveCliModelArg(providerId, options.model, options.reasoningEffort),
      resolveProviderModel(providerId, options.model),
    ]);
    const contextWindow = resolvedInfo?.context?.contextWindow || 1000000;
    const effortLabel = options.reasoningEffort || resolvedInfo?.reasoning?.defaultEffort || 'default';

    yield* emitReasoning(
      `🧭 [${providerMeta.name} · ${options.model} · effort=${effortLabel}]\n` +
        `📁 项目映射：DSH「${mappingOutcome.dshTitle}」→「${targetName}」（${describeMappingSource(mappingOutcome.source)} · ${targetPath}）\n` +
        `🧠 上下文策略：${describeContextMode(plan)}\n\n`
    );

    // 4. Execute Official CLI Stream (with 1x auto-retry on expired resume session)
    let capturedSessionId = plan.externalSessionId || null;
    let finalUsage = null;
    let kiroContextPercent = null;
    let creditInfo = null;
    let authFailureDetail = null;
    let fatalErrorDetail = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      let resumeNotFound = false;
      authFailureDetail = null;
      fatalErrorDetail = null;

      const cliStream = runOfficialCliStream({
        cliKey,
        cliModelArg,
        reasoningEffort: options.reasoningEffort,
        prompt: plan.prompt,
        targetPath,
        dshPath: mappingOutcome.dshPath,
        externalSessionId: plan.externalSessionId,
        signal,
      });

      for await (const ev of cliStream) {
        if (ev.kind === 'session' && ev.sessionId) capturedSessionId = ev.sessionId;
        else if (ev.kind === 'reasoning') yield* emitReasoning(ev.text);
        else if (ev.kind === 'text') yield* emitText(ev.text);
        else if (ev.kind === 'usage') finalUsage = ev.usage;
        else if (ev.kind === 'context-percent') kiroContextPercent = ev.percent;
        else if (ev.kind === 'credit') creditInfo = ev;
        else if (ev.kind === 'auth-error') authFailureDetail = ev.detail;
        else if (ev.kind === 'resume-not-found') resumeNotFound = true;
        else if (ev.kind === 'aborted') {
          yield* closeOpenBlocks();
          yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: '用户已停止执行' } } };
          return;
        } else if (ev.kind === 'error') {
          fatalErrorDetail = ev.detail;
        }
      }

      if (resumeNotFound && attempt === 0 && plan.externalSessionId) {
        yield* emitReasoning('\n↻ 原生 CLI 会话已失效，自动切换为完整跨模型上下文新建会话重试...\n');
        plan = await buildCliTurnPlan({
          dshSessionId: options.sessionId,
          providerId,
          cliKey,
          targetPath,
          messages: options.messages,
          signal,
          forceFresh: true,
        });
        capturedSessionId = null;
        continue;
      }
      break;
    }

    if (authFailureDetail) {
      invalidateCliAuthCache(cliKey);
      yield* emitText(formatAuthGuidanceMarkdown(cliKey, authFailureDetail));
      yield* closeOpenBlocks();
      yield { type: 'finish', reason: { kind: 'stop' } };
      return;
    }

    if (fatalErrorDetail && !accumulatedText.trim()) {
      yield* closeOpenBlocks();
      yield {
        type: 'finish',
        reason: { kind: 'error', failure: { code: 'TRANSPORT', message: `[${providerMeta.name}] ${fatalErrorDetail}` } },
      };
      return;
    }

    if (!accumulatedText.trim()) {
      yield* emitText(`（${providerMeta.name} 已完成执行，未返回额外文本输出。）`);
    }

    if (creditInfo && reasoningStarted) {
      yield* emitReasoning(`\n💳 本轮消耗：${creditInfo.value.toFixed(4)} ${creditInfo.unit}\n`);
    }

    yield* closeOpenBlocks();

    // Synthesize accurate DSH usage when CLI (e.g. Kiro) reports contextUsagePercentage instead of raw token counts,
    // ensuring bottom telemetry bar (tok/s, total tokens, context %, dsh-cost-meter) refreshes dynamically on EVERY model!
    if (!finalUsage) {
      const estInput =
        kiroContextPercent !== null && kiroContextPercent > 0
          ? Math.max(1, Math.round((kiroContextPercent / 100) * contextWindow))
          : Math.max(1, Math.ceil((plan.prompt.length || 4) / 3.5));
      const estOutput = Math.max(1, Math.ceil((accumulatedText.length + accumulatedReasoning.length) / 3.5));
      finalUsage = normalizeDshUsage({
        rawInput: estInput,
        output: estOutput,
        rawInputIncludesCache: false,
      });
    }

    yield { type: 'usage', usage: finalUsage };

    // Record to cross-platform Token Analytics journal
    appendTelemetryRecord({
      source: 'dsh-adapter',
      platform: cliKey,
      provider: providerId,
      model: options.model,
      effort: options.reasoningEffort || null,
      inputTokens: finalUsage.inputTokens,
      cacheReadTokens: finalUsage.cacheReadTokens || 0,
      outputTokens: finalUsage.outputTokens,
      totalTokens: finalUsage.totalTokens,
      ...(creditInfo ? { credits: creditInfo.value } : {}),
    });

    const replayState = recordCompletedCliTurn({
      dshSessionId: options.sessionId,
      providerId,
      cliKey,
      externalSessionId: capturedSessionId,
      targetPath,
      targetName,
      turnsBeforeReply,
      assistantReplyText: accumulatedText,
    });

    yield {
      type: 'finish',
      reason: { kind: 'stop' },
      ...(replayState ? { replayState } : {}),
    };
  }
}

// ============================================================================
// Zero-Fork Live Provider & Model Whitelist Filter on DSH `ctx.llm`
//
// Filters DSH's native bottom-right model selector in real time for BOTH
// built-in providers (`deepseek-account`, `deepseek-official`, `omlx-local`,
// `mlx-local`) AND our CLI providers (`codex-cli`, `kiro-cli`).
// Cleanly restores original methods on plugin dispose.
//
// IMPORTANT: Never append `request/context` on `model/selection` outside an
// open turn — DSH strictly validates `SessionFormatError: request/context is
// outside an open turn` when reloading persisted session logs.
// ============================================================================
function installLiveProviderWhitelistFilter(ctx) {
  const llm = ctx?.llm;
  if (!llm || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') {
    return () => {};
  }
  const origListProviders = llm.listProviders.bind(llm);
  const origListModels = llm.listModels.bind(llm);

  const mapProviderToEngineKey = (providerId) => {
    const p = String(providerId || '').toLowerCase();
    if (p === 'deepseek-account') return 'deepseek-account';
    if (p === 'deepseek-official') return 'deepseek-apikey';
    if (p === 'omlx-local' || p === 'mlx-local') return 'omlx';
    if (p === 'codex-cli') return 'codex';
    if (p === 'kiro-cli') return 'kiro';
    return normalizeEngineKey(p);
  };

  llm.listProviders = () => {
    const all = origListProviders();
    return all.filter((entry) => {
      const id = String(entry?.id || '').toLowerCase();
      if (id === 'antigravity-cli') return false;
      return isEngineEnabled(mapProviderToEngineKey(id));
    });
  };

  llm.listModels = async (providerId) => {
    if (String(providerId || '').toLowerCase() === 'antigravity-cli') return [];
    const engineKey = mapProviderToEngineKey(providerId);
    if (!isEngineEnabled(engineKey)) return [];
    const models = await origListModels(providerId);
    if (['deepseek-account', 'deepseek-apikey', 'omlx'].includes(engineKey)) {
      return filterEnabledModels(engineKey, models);
    }
    return models;
  };

  return () => {
    try { llm.listProviders = origListProviders; } catch {}
    try { llm.listModels = origListModels; } catch {}
  };
}

// ============================================================================
// Focused Helper Slash Commands (/quota, /cli-login)
// ============================================================================
async function runQuotaCommand(signal) {
  try {
    const res = await fetch(`${HUB_URL}/api/quota?refresh=1`, { signal });
    if (!res.ok) return { kind: 'error', text: `配额雷达请求失败: HTTP ${res.status}` };
    const data = await res.json();
    const lines = ['### ⚡ All-in-One 多模型实时额度雷达', ''];
    if (data.topPriorityBurn) {
      const t = data.topPriorityBurn;
      lines.push(`> 🔥 **今日优先消耗**：${t.name}（剩余 **${t.remainingPercent}%** · 紧迫度 ${t.urgency ?? '-'} · ${t.statusLabel}）`);
      lines.push('');
    }
    for (const it of data.items || []) {
      const rem = it.remainingPercent != null ? `**${it.remainingPercent}% left**` : '待校准';
      const reset = it.resetText ? ` · ${it.resetText}` : '';
      lines.push(`- **${it.name}**：${rem}${reset}（${it.statusLabel}）${it.detail ? ` — ${it.detail}` : ''}`);
    }
    lines.push('');
    lines.push('💡 可在右下角模型菜单底部点击 **View Usage** 悬浮查看环形余量，或点右上角 **All-in-One 工作台** 展开完整指挥面板。');
    return { kind: 'success', text: lines.join('\n') };
  } catch (err) {
    return { kind: 'error', text: `无法连接本地 Workbench Hub (${HUB_URL}): ${err.message || err}` };
  }
}

async function runCliLoginCommand(invocation) {
  const raw = String(invocation.rawInput || '').trim().toLowerCase();
  const signal = invocation.signal;

  if (!raw) {
    try {
      const res = await fetch(`${HUB_URL}/api/cli-auth?refresh=1`, { signal });
      if (!res.ok) return { kind: 'error', text: `检查 CLI 登录状态失败: HTTP ${res.status}` };
      const data = await res.json();
      const lines = ['### 🔐 官方 CLI 本地登录状态（零 API 代理）', ''];
      for (const item of data.items || []) {
        const icon = item.loggedIn ? '✅' : '⚠️';
        lines.push(`- ${icon} **${item.displayName}**：${item.loggedIn ? item.accountLabel : '未登录'}（官方命令：\`${item.officialLoginCmd}\`）`);
      }
      lines.push('', '一键拉起浏览器官方登录：`/cli-login codex` · `/cli-login kiro`');
      return { kind: 'success', text: lines.join('\n') };
    } catch (err) {
      return { kind: 'error', text: `无法连接本地 Workbench Hub (${HUB_URL}): ${err.message || err}` };
    }
  }

  if (raw === 'antigravity' || raw === 'agy') {
    return {
      kind: 'error',
      text: 'Antigravity CLI 执行已按安全合规策略移除（仅保留 Token 大屏与配额台账的纯本地只读统计），请直接使用官方 Antigravity 客户端登录和对话。',
    };
  }

  const cliKey = CLI_ALIASES[raw];
  if (!cliKey) {
    return {
      kind: 'error',
      text: `不支持的 CLI 名称 \`${raw}\`。可选：\`/cli-login codex\`、\`/cli-login kiro\`。`,
    };
  }

  try {
    const res = await fetch(`${HUB_URL}/api/cli-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cliKey }),
      signal,
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { kind: 'error', text: `拉起官方登录失败：${data.error || `HTTP ${res.status}`}` };
    }
    return { kind: 'success', text: `🔐 ${data.message}` };
  } catch (err) {
    return { kind: 'error', text: `无法连接本地 Workbench Hub (${HUB_URL}): ${err.message || err}` };
  }
}

function registerHelperCommands(ctx) {
  const registerOn = (cmdCtx) => {
    if (!cmdCtx?.commands || typeof cmdCtx.commands.register !== 'function') return;
    cmdCtx.effect(
      () =>
        cmdCtx.commands.register({
          name: 'quota',
          description: '刷新并查看多模型实时剩余额度与反浪费建议',
          handler: ({ signal }) => runQuotaCommand(signal),
        }),
      'allinone-workbench: /quota'
    );
    cmdCtx.effect(
      () =>
        cmdCtx.commands.register({
          name: 'cli-login',
          description: '检查 Codex / Kiro 官方 CLI 登录态，或一键拉起官方网页登录',
          input: { hint: '[codex|kiro]' },
          handler: (invocation) => runCliLoginCommand(invocation),
        }),
      'allinone-workbench: /cli-login'
    );
  };

  if (typeof ctx.inject === 'function') {
    ctx.inject(['commands'], (cmdCtx) => registerOn(cmdCtx));
  } else if (ctx.commands) {
    registerOn(ctx);
  }
}

function createDshHostBridge(ctx) {
  return {
    async startDeepSeekAccountSignIn() {
      const acct = typeof ctx.get === 'function' ? ctx.get('deepseekAccount') : ctx.deepseekAccount;
      if (!acct || typeof acct.startSignIn !== 'function') {
        return { ok: false, error: 'deepseekAccount service unavailable' };
      }
      const clientMeta = {
        version: '0.2.2-rc.5',
        locale: 'zh-CN',
        timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
      };
      const view = await acct.startSignIn(clientMeta, 'http://127.0.0.1:4310', 'desktop');
      return {
        ok: true,
        view,
        message: '已拉起 DeepSeek Harness 官方账号浏览器授权登录，授权完成后会自动同步并持久保持登录态。',
      };
    },
    async streamNativeProvider({ providerId, model, effort, systemPrompt, prompt, signal, timeoutMs = 180000, onChunk }) {
      if (!ctx.llm || typeof ctx.llm.prepareCall !== 'function') {
        throw new Error('DSH ctx.llm.prepareCall 不可用');
      }
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeoutMs);
      const onParentAbort = () => ac.abort();
      signal?.addEventListener('abort', onParentAbort, { once: true });
      let usage = null;
      try {
        const call = await ctx.llm.prepareCall(
          {
            provider: providerId,
            model,
            maxTokens: 2048,
            ...(effort ? { reasoningEffort: effort } : {}),
          },
          ac.signal
        );
        const options = {
          ...call.config,
          messages: [
            {
              role: 'user',
              content: [{ type: 'text', text: prompt }],
            },
          ],
          ...(systemPrompt ? { system: systemPrompt } : {}),
          signal: ac.signal,
        };
        for await (const chunk of call.stream(options)) {
          if (ac.signal.aborted) break;
          if (chunk.type === 'reasoning-delta' && chunk.text) {
            onChunk?.('reasoning', chunk.text);
          } else if (chunk.type === 'text-delta' && chunk.text) {
            onChunk?.('text', chunk.text);
          } else if (chunk.type === 'usage' && chunk.usage) {
            usage = {
              inputTokens: chunk.usage.inputTokens || chunk.usage.input_tokens || 0,
              outputTokens: chunk.usage.outputTokens || chunk.usage.output_tokens || 0,
            };
          } else if (chunk.type === 'finish' && chunk.reason?.kind === 'error') {
            throw new Error(chunk.reason.failure?.message || 'DeepSeek 模型返回错误');
          }
        }
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onParentAbort);
      }
      return { usage };
    },
  };
}

export function apply(ctx) {
  // 1. Embedded Workbench Hub Server — strictly bound to DeepSeek Harness lifecycle!
  //    Starts automatically with DSH and terminates immediately when DSH exits (Cmd+Q / SIGTERM).
  if (process.env.ALLINONE_NO_EMBEDDED_HUB !== '1') {
    const hubPort = Number(process.env.WORKBENCH_PORT || 4310);
    const hubHost = process.env.WORKBENCH_HOST || '127.0.0.1';
    const dshHostBridge = createDshHostBridge(ctx);
    const hubHandle = startWorkbenchHubServer({
      host: hubHost,
      port: hubPort,
      mode: 'dsh-embedded',
      prewarm: process.env.ALLINONE_NO_PREWARM !== '1',
      silent: false,
      dshHostBridge,
    });
    const disposeHub = () => {
      try { hubHandle.close(); } catch {}
    };
    process.once('exit', disposeHub);
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        process.removeListener('exit', disposeHub);
        disposeHub();
      }, 'allinone-workbench: embedded-hub');
    }
  }

  if (ctx.llm && typeof ctx.llm.registerAdapter === 'function') {
    const restoreLlmFilter = installLiveProviderWhitelistFilter(ctx);
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => restoreLlmFilter, 'allinone-workbench: llm-whitelist-filter');
    }

    const adapter = new OfficialCliLlmAdapter(ctx);
    // Always register all 3 CLI routes (DSH throws INVALID_ADAPTER on empty array);
    // disabled providers are hidden live by `installLiveProviderWhitelistFilter`!
    const registration = ctx.llm.registerAdapter(PROVIDER_IDS, adapter);
    Promise.allSettled(getActiveProviderIds().map((id) => listProviderModels(id))).catch(() => {});

    // Watch `~/.harness/state/enabled-models.json` with mtime guard so cache writes in the same
    // directory NEVER falsely trigger reloads; genuine whitelist/master-toggle edits hot-sync immediately!
    try {
      const watchDir = path.dirname(ENABLED_MODELS_PATH);
      const watchBase = path.basename(ENABLED_MODELS_PATH);
      fs.mkdirSync(watchDir, { recursive: true });
      let lastMtimeMs = 0;
      try { lastMtimeMs = fs.statSync(ENABLED_MODELS_PATH).mtimeMs; } catch {}
      let debounce = null;
      const watcher = fs.watch(watchDir, (_eventType, filename) => {
        if (filename && filename !== watchBase) return;
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => {
          let curMtime = 0;
          try { curMtime = fs.statSync(ENABLED_MODELS_PATH).mtimeMs; } catch {}
          if (curMtime === lastMtimeMs) return;
          lastMtimeMs = curMtime;
          clearCatalogCache();
          try {
            if (registration && typeof registration.replace === 'function') {
              registration.replace(PROVIDER_IDS);
            } else if (typeof ctx.llm.emitAdaptersUpdated === 'function') {
              ctx.llm.emitAdaptersUpdated();
            }
          } catch {}
        }, 250);
      });
      watcher.unref?.();
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => () => {
          if (debounce) clearTimeout(debounce);
          try { watcher.close(); } catch {}
        }, 'allinone-workbench: whitelist-watcher');
      }
    } catch {}
  }
  registerHelperCommands(ctx);
}
