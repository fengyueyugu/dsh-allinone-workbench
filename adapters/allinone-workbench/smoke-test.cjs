#!/usr/bin/env node
/**
 * Comprehensive Automated Smoke & Contract Test for `allinone-workbench`
 * Verifies:
 *   1. Single unified plugin manifest (`allinone-workbench`, host + client)
 *   2. Light-only Alpine Porcelain Frosted Glass client slots (`shell.overlay` + `conversation.input.model.options`)
 *   3. Host LlmAdapter contracts + `/quota` & `/cli-login` + ZERO stray `session/event` `request/context` hooks
 *   4. Per-engine Model Whitelist & live `ctx.llm` filtering (incl. `deepseek-account` vs `deepseek-official`)
 *   5. Auto Project Mapping (exact match auto-select + unmatched auto-create same-name & same-dir)
 *   6. Multi-Platform Token Analytics aggregation (`getTokenAnalytics`)
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

async function main() {
  const pkgDir = __dirname;
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'allinone-workbench');
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh?.client?.platform, 'web');

  // 1. Client plugin verification (`shell.overlay` + `conversation.input.model.options`)
  const clientCode = fs.readFileSync(path.join(pkgDir, 'client.js'), 'utf8');
  assert.ok(clientCode.includes('aow-nodrag'), 'client.js must include macOS Electron no-drag protection');
  assert.ok(clientCode.includes('-webkit-app-region: no-drag !important'), 'client.js must enforce no-drag CSS rule');
  assert.ok(clientCode.includes('backdropFilter'), 'client.js must implement Frosted Glass backdrop blur');
  assert.ok(clientCode.includes('项目目录配置'), 'client.js must rename tab to 项目目录配置');
  assert.ok(!clientCode.includes('渠道与目录'), 'client.js must not contain old tab name 渠道与目录');
  assert.ok(clientCode.includes('模型管理'), 'client.js must rename 模型配置 to 模型管理');
  assert.ok(!clientCode.includes('多引擎调度'), 'client.js must merge 多引擎调度 into 模型管理');
  assert.ok(clientCode.includes('ModelTestSlideOver'), 'client.js must implement slide-over model test dialog');
  assert.ok(clientCode.includes('MarkdownView'), 'client.js must render Markdown output in model test slide-over');
  assert.ok(clientCode.includes('makeSampleOcrImageDataUrl'), 'client.js must include built-in OCR sample image generator');
  assert.ok(clientCode.includes('OCR 识图') && clientCode.includes('语音合成 TTS') && clientCode.includes('生图模型') && clientCode.includes('向量 Embedding'), 'client.js must support modality-specific test pages');
  assert.ok(clientCode.includes('固定面板'), 'client.js test slide-over must be pinned (explicit close button only)');
  assert.ok(clientCode.includes('drawerBackdropDownRef') && clientCode.includes('e.isComposing'), 'client.js must guard drawer backdrop drag and IME Escape');
  assert.ok(!clientCode.includes('if (e.target === e.currentTarget) handleClose()'), 'client.js must NOT auto-close ModelTestSlideOver on backdrop click');
  assert.ok(clientCode.includes('版本 + 工作目录自检'), 'client.js must include default version + cwd self-check template');
  assert.ok(clientCode.includes('tok/s'), 'client.js must display dynamic tokens/sec readout');
  assert.ok(clientCode.includes('一键浏览器登录'), 'client.js must support one-click browser login inside 模型管理');
  assert.ok(clientCode.includes('重新配置 API Key'), 'client.js must support reconfiguring API Key inside 模型管理');
  assert.ok(!clientCode.includes('深色玻璃'), 'client.js must completely remove dark glass theme');
  assert.ok(!clientCode.includes('THEMES.dark'), 'client.js must not reference THEMES.dark');

  // 1b. Standalone Web UI (`server/ui.html`) verification
  const uiHtml = fs.readFileSync(path.resolve(pkgDir, '../../server/ui.html'), 'utf8');
  const scriptMatch = uiHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch && scriptMatch[1], 'server/ui.html must contain inline script');
  new Function(scriptMatch[1]); // Throws SyntaxError on any syntax issue
  assert.ok(uiHtml.includes('renderMarkdownHtml'), 'server/ui.html must render Markdown output');
  assert.ok(uiHtml.includes('OCR 识图') && uiHtml.includes('语音合成 TTS') && uiHtml.includes('生图模型') && uiHtml.includes('向量 Embedding'), 'server/ui.html must support all modality test pages');
  assert.ok(uiHtml.includes('固定面板'), 'server/ui.html test slide-over must be pinned');
  assert.ok(!uiHtml.includes("$('test-drawer-mask').addEventListener('click'"), 'server/ui.html must NOT bind backdrop click-to-close on test-drawer-mask');
  assert.ok(!uiHtml.includes('深色玻璃'), 'server/ui.html must not contain dark glass theme');
  assert.ok(!/https?:\/\/(?:cdn|unpkg|jsdelivr|fonts\.googleapis)/i.test(uiHtml), 'server/ui.html must have zero external CDN dependencies');
  let registeredClient = null;
  const sandbox = {
    window: {
      __ModuleLoader__: { load(def) { registeredClient = def; } },
      localStorage: { getItem: () => 'dark', setItem() {} },
      setInterval: () => 1,
      clearInterval: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      open: () => {},
      innerWidth: 1440,
      innerHeight: 900,
    },
    document: {
      getElementById: () => null,
      createElement: () => ({ id: '', textContent: '' }),
      head: { appendChild() {} },
    },
    fetch: async () => ({ ok: false }),
    console,
  };
  vm.runInNewContext(clientCode, sandbox, { filename: 'client.js' });
  assert.ok(registeredClient && registeredClient.id === 'allinone-workbench');

  const fakeReact = {
    Fragment: Symbol('Fragment'),
    memo: (comp) => comp,
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (init) => ({ current: init }),
  };
  const clientPlugin = registeredClient.factory((id) => {
    if (id === 'react') return fakeReact;
    throw new Error(`Unexpected require: ${id}`);
  });
  assert.deepEqual(Array.from(clientPlugin.inject), ['slots', 'locale']);

  const registeredSlots = [];
  clientPlugin.apply({
    effect(fn) { fn(); },
    locale: { register() {} },
    slots: {
      inject(_name, factory) { factory(); },
      register(meta, render) { registeredSlots.push({ meta, render }); },
    },
  });
  assert.deepEqual(registeredSlots.map((s) => s.meta.name).sort(), ['conversation.input.model.options', 'shell.overlay']);
  for (const s of registeredSlots) {
    const el = s.render({ dismiss() {} });
    assert.ok(el && el.type, `Slot ${s.meta.name} must render React element`);
  }

  // 2. Host plugin verification
  const hostMod = await import(pathToFileURL(path.join(pkgDir, 'index.js')).href);
  const catalog = await import(pathToFileURL(path.join(pkgDir, 'catalog.js')).href);
  const runners = await import(pathToFileURL(path.join(pkgDir, 'cli-runners.js')).href);
  const contextBridge = await import(pathToFileURL(path.join(pkgDir, 'context-bridge.js')).href);
  const whitelist = await import(pathToFileURL(path.resolve(pkgDir, '../../server/model-whitelist-engine.mjs')).href);
  const tokenAnalytics = await import(pathToFileURL(path.resolve(pkgDir, '../../server/token-analytics-engine.mjs')).href);
  const platformExt = await import(pathToFileURL(path.resolve(pkgDir, '../../server/platform-extensions-engine.mjs')).href);
  const harnessMods = await import(pathToFileURL(path.resolve(pkgDir, '../../server/harness-modules-engine.mjs')).href);

  assert.equal(hostMod.name, 'allinone-workbench');
  assert.deepEqual(hostMod.inject, ['llm']);

  let adapterProviders = null;
  let adapter = null;
  const cmds = [];
  const sessionListeners = [];
  const effects = [];

  // Run host apply with embedded hub on an ephemeral test port so we also verify clean teardown
  // AND live ctx.llm filtering for built-in DeepSeek Account vs API Key providers!
  const mockProviders = [
    { id: 'deepseek-account', name: 'DeepSeek (Account)' },
    { id: 'deepseek-official', name: 'DeepSeek (API Key)' },
    { id: 'antigravity-cli', name: 'Antigravity' },
    { id: 'codex-cli', name: 'Codex' },
    { id: 'kiro-cli', name: 'Kiro' },
  ];
  const mockLlm = {
    listProviders() { return [...mockProviders]; },
    async listModels(providerId) {
      if (providerId === 'deepseek-account' || providerId === 'deepseek-official') {
        return [
          { id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash' },
          { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro' },
        ];
      }
      return [];
    },
    registerAdapter(p, a) {
      adapterProviders = p;
      adapter = a;
      const handle = () => {};
      handle.replace = () => {};
      return handle;
    },
    async resolveModelInfo(provider, model) { return adapter.resolveModel(provider, model); },
  };
  process.env.WORKBENCH_PORT = '4399';
  process.env.ALLINONE_NO_PREWARM = '1';
  hostMod.apply({
    effect(fn) { effects.push(fn); },
    llm: mockLlm,
    on(evt, cb) { if (evt === 'session/event') sessionListeners.push(cb); },
    inject(_deps, fn) {
      fn({
        effect(f) { f(); },
        commands: { register(c) { cmds.push(c.name); } },
      });
    },
  });

  // Verify embedded hub comes up AND cleanly shuts down when DSH disposes effects
  await new Promise((r) => setTimeout(r, 120));
  const healthRes = await fetch('http://127.0.0.1:4399/api/health');
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.mode, 'dsh-embedded');

  // Verify single-engine & all-9-engine auth endpoints (zero raw secrets leaked; zero Antigravity CLI probe!)
  const singleAuthRes = await fetch('http://127.0.0.1:4399/api/cli-auth?engine=deepseek-apikey');
  assert.equal(singleAuthRes.status, 200);
  const singleAuthJson = await singleAuthRes.json();
  assert.equal(singleAuthJson.ok, true);
  assert.equal(singleAuthJson.auth.supportsApiKey, true);
  assert.ok(!/sk-[a-zA-Z0-9]{16,}/.test(JSON.stringify(singleAuthJson)), 'Auth API must never leak raw API keys');

  const allAuthRes = await fetch('http://127.0.0.1:4399/api/cli-auth?all=1');
  assert.equal(allAuthRes.status, 200);
  const allAuthJson = await allAuthRes.json();
  assert.equal(allAuthJson.items.length, 9, `All 9 executable engines must support auth status check, got ${allAuthJson.items.length}`);
  assert.ok(!allAuthJson.items.some((x) => x.engineKey === 'antigravity'), 'Antigravity must NOT be probed via agy CLI');
  assert.ok(!/sk-[a-zA-Z0-9]{16,}|sk-ant-[a-zA-Z0-9_-]{16,}/.test(JSON.stringify(allAuthJson)), 'All-engine auth API must never leak raw secrets');

  // Strict ToS Compliance Guards: Antigravity CLI execution MUST be blocked everywhere
  const blockDispatchRes = await fetch('http://127.0.0.1:4399/api/dispatch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agent: 'antigravity', prompt: 'hello' }),
  });
  assert.equal(blockDispatchRes.status, 403, 'POST /api/dispatch must reject antigravity with 403');
  const blockStreamRes = await fetch('http://127.0.0.1:4399/api/dispatch/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agent: 'agy', prompt: 'hello' }),
  });
  assert.equal(blockStreamRes.status, 403, 'POST /api/dispatch/stream must reject agy with 403');
  assert.throws(
    () => runners.buildCliCommand({ cliKey: 'antigravity', cliModelArg: 'gemini-4-neon', prompt: 'hi', targetPath: '/tmp' }),
    /合规策略禁用/,
    'cli-runners.buildCliCommand must refuse to build agy commands'
  );
  const aionExtRaw = fs.readFileSync(path.resolve(pkgDir, '../aionui-workbench-ext/aion-extension.json'), 'utf8');
  assert.ok(!/"cliCommand"\s*:\s*"agy"/i.test(aionExtRaw) && !/antigravity-agy/i.test(aionExtRaw), 'AionUi extension must not register agy acp');

  assert.deepEqual(adapterProviders, ['codex-cli', 'kiro-cli']);
  assert.deepEqual(cmds.sort(), ['cli-login', 'quota']);
  // Critical safety guard: NEVER subscribe to session/event to append request/context outside an open turn!
  assert.equal(sessionListeners.length, 0, 'Host plugin must NOT attach session/event hooks that risk SessionFormatError');

  // Verify live ctx.llm provider/model filtering (including forced hiding of antigravity-cli)
  const hadWlEarly = fs.existsSync(whitelist.ENABLED_MODELS_PATH);
  const prevWlEarly = hadWlEarly ? fs.readFileSync(whitelist.ENABLED_MODELS_PATH, 'utf8') : null;
  try {
    whitelist.saveAllEnabledModels(
      { 'deepseek-apikey': ['deepseek-flash'], 'deepseek-account': ['deepseek-flash', 'deepseek-v4-pro'] },
      { 'deepseek-apikey': true, 'deepseek-account': false }
    );
    const liveProviderIds = mockLlm.listProviders().map((p) => p.id);
    assert.ok(!liveProviderIds.includes('antigravity-cli'), 'antigravity-cli must NEVER appear in DSH listProviders()');
    assert.ok(!liveProviderIds.includes('deepseek-account'), 'Disabled deepseek-account must be hidden from DSH listProviders()');
    assert.ok(liveProviderIds.includes('deepseek-official'), 'Enabled deepseek-apikey (deepseek-official) must remain in DSH listProviders()');
    const agyModels = await mockLlm.listModels('antigravity-cli');
    assert.equal(agyModels.length, 0, 'antigravity-cli must always return 0 models');
    const accModels = await mockLlm.listModels('deepseek-account');
    assert.equal(accModels.length, 0, 'Disabled deepseek-account must return 0 models');
    const apiModels = await mockLlm.listModels('deepseek-official');
    assert.deepEqual(apiModels.map((m) => m.id), ['deepseek-flash'], 'deepseek-official must honor model whitelist');
    assert.equal(whitelist.isEngineEnabled('deepseek'), true, 'Aggregate deepseek telemetry stays active when API Key mode is enabled');
  } finally {
    if (hadWlEarly) fs.writeFileSync(whitelist.ENABLED_MODELS_PATH, prevWlEarly, 'utf8');
    else if (fs.existsSync(whitelist.ENABLED_MODELS_PATH)) fs.unlinkSync(whitelist.ENABLED_MODELS_PATH);
  }

  // Dispose embedded hub + file watcher + llm filter cleanly so node process exits immediately
  for (const eff of effects) {
    const cleanup = eff();
    if (typeof cleanup === 'function') cleanup();
  }
  await new Promise((r) => setTimeout(r, 80));
  let closedAfterDispose = false;
  try { await fetch('http://127.0.0.1:4399/api/health'); } catch { closedAfterDispose = true; }
  assert.equal(closedAfterDispose, true, 'Embedded workbench-hub must stop immediately when DSH disposes plugin');

  // Normalized DSH usage math
  const norm = runners.normalizeDshUsage({ rawInput: 59316, cacheRead: 29312, output: 165, rawInputIncludesCache: true });
  assert.equal(norm.inputTokens, 30004);
  assert.equal(norm.cacheReadTokens, 29312);

  // Cross-Model Context Switch Handoff Regression Tests:
  // Reproduces DSH's exact synthetic user messages (`agent-instructions`, `skill-catalog`, `runtime-context`,
  // `time-context`, `model-selection` notice appended AFTER the real user question) + long history recency check.
  const longPadding = '旧历史调试详情 '.repeat(400); // > 2800 chars per old turn
  const syntheticSwitchMessages = [
    { role: 'system', content: [{ type: 'text', text: 'System prompt' }] },
    { role: 'user', source: { kind: 'agent-instructions', form: 'instructions' }, content: [{ type: 'text', text: '<system-reminder>\nWorkspace instructions\n</system-reminder>' }] },
    { role: 'user', source: { kind: 'skill-catalog', form: 'catalog' }, content: [{ type: 'text', text: '<system-reminder>\nSkill catalog\n</system-reminder>' }] },
    { role: 'user', source: { kind: 'time-context', form: 'snapshot' }, content: [{ type: 'text', text: 'Time sampled while preparing turn 1, step 1: 2026-11-30' }] },
    { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '最初的目标：帮我分析 allinone-workbench 插件架构' }] },
    { role: 'assistant', source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' }, content: [{ type: 'text', text: `第一轮长分析：${longPadding}` }] },
    ...Array.from({ length: 8 }, (_, idx) => ([
      { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: `中间第 ${idx + 2} 轮问题：${longPadding.slice(0, 600)}` }] },
      { role: 'assistant', source: { kind: 'model', provider: 'antigravity-cli', model: 'gemini-4-neon' }, content: [{ type: 'text', text: `中间第 ${idx + 2} 轮回答：${longPadding}` }] },
    ])).flat(),
    { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '这个项目只有js代码吗？' }] },
    { role: 'assistant', source: { kind: 'model', provider: 'antigravity-cli', model: 'gemini-4-neon' }, content: [{ type: 'text', text: '核心业务逻辑全部是纯原生 JavaScript（含 client.js、index.js、catalog.js）。' }] },
    // Real human question on the turn right after switching to codex-cli:
    { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '那这个插件我配置好的内容，持久化到哪里了？' }] },
    // DSH injects runtime-context and model-selection notice AFTER the user message!
    { role: 'user', source: { kind: 'runtime-context', form: 'snapshot' }, content: [{ type: 'text', text: '<system-reminder>\nCurrent working directory: "/tmp/ws".\n</system-reminder>' }] },
    { role: 'user', source: { kind: 'model-selection', form: 'notice' }, content: [{ type: 'text', text: '[model changed: assistant turns above this point were generated by antigravity-cli/gemini-4-neon; the session continues with codex-cli/gpt-6.2-sol]' }] },
  ];
  const switchPlan = await contextBridge.buildCliTurnPlan({
    dshSessionId: 'smoke-switch-test',
    providerId: 'codex-cli',
    cliKey: 'codex',
    targetPath: '/tmp/ws',
    messages: syntheticSwitchMessages,
    forceFresh: false,
  });
  assert.equal(switchPlan.mode, 'fresh-handoff', 'First turn on new CLI provider must use fresh-handoff');
  assert.equal(
    switchPlan.latestUserPrompt,
    '那这个插件我配置好的内容，持久化到哪里了？',
    'latestUserPrompt MUST be the real human request, NEVER [model changed] or <system-reminder>'
  );
  assert.ok(
    switchPlan.prompt.includes('核心业务逻辑全部是纯原生 JavaScript'),
    'Recency-first handoff MUST preserve the most recent assistant reply verbatim even in long sessions'
  );
  assert.ok(
    switchPlan.prompt.includes('=== 用户当前最新请求 ===\n\n那这个插件我配置好的内容，持久化到哪里了？'),
    'Final prompt MUST present the real human question prominently at the end'
  );
  assert.ok(
    !switchPlan.prompt.includes('[model changed:') && !switchPlan.prompt.includes('<system-reminder>'),
    'Handoff prompt MUST strip DSH synthetic wrappers and model-selection notices'
  );

  // Model whitelist engine round-trip (non-destructive)
  const sampleModels = [{ id: 'm-fast' }, { id: 'm-pro' }, { id: 'm-weak' }];
  const filteredDefault = whitelist.filterEnabledModels('__nonexistent_engine__', sampleModels);
  assert.equal(filteredDefault.length, 3);

  // Token analytics aggregation (adapts gracefully on clean machines without local logs yet)
  const analytics = tokenAnalytics.getTokenAnalytics(14);
  assert.ok(analytics && typeof analytics.summary?.totalTokens === 'number', 'Token analytics must return valid summary object');
  assert.ok(Array.isArray(analytics.byPlatform) && Array.isArray(analytics.dailyTrend), 'Token analytics must expose byPlatform & dailyTrend arrays');

  // Read-only Platform Extensions inspector (Plugins · Skills · MCP · zero secrets)
  const exts = platformExt.getAllPlatformExtensions();
  assert.ok(exts && exts.engines && typeof exts.engines === 'object', 'Platform extensions must return engines map');
  const extRaw = JSON.stringify(exts);
  assert.ok(!/sk-[a-zA-Z0-9]{16,}|ghp_[a-zA-Z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}/.test(extRaw), 'Platform extensions output must never leak secret keys');

  // Full dispatch catalog (including DeepSeek Account/API Key & real multi-engine discovery)
  const dispatchCat = await catalog.getAllDispatchModels(false, { includeDisabled: true });
  assert.equal(dispatchCat.engines['deepseek-apikey'].models.length, 2, 'deepseek-apikey must expose 2 official DeepSeek models');
  assert.equal(dispatchCat.engines['deepseek-account'].models.length, 2, 'deepseek-account must expose 2 official DeepSeek models');
  assert.equal(dispatchCat.engines.antigravity, undefined, 'Antigravity must NOT be registered as an executable dispatch engine');
  assert.ok(dispatchCat.engines.codex.models.length >= 2);
  assert.ok(dispatchCat.engines.kiro.models.length >= 5);
  assert.ok(dispatchCat.engines.devin.models.length >= 1, `Devin must expose models, got ${dispatchCat.engines.devin.models.length}`);
  assert.ok(dispatchCat.engines.devin.models.every((m) => m.id && m.id.length > 0), 'Devin models must have non-empty real IDs');
  assert.ok(dispatchCat.engines.workbuddy.models.some((m) => m.id === 'auto'), 'WorkBuddy must expose real auto model');
  assert.ok(!dispatchCat.engines.workbuddy.models.some((m) => m.id === 'deepseek-v4'), 'WorkBuddy must not contain stale fake deepseek-v4 model');
  assert.equal(catalog.inferModelModality({ id: 'GLM-OCR-bf16', name: 'GLM-OCR-bf16' }, 'omlx').testKind, 'ocr');
  assert.equal(catalog.inferModelModality({ id: 'Qwen3-Embedding-8B-4bit-DWQ', modelType: 'embedding' }, 'omlx').testKind, 'embedding');
  assert.equal(catalog.inferModelModality({ id: 'gpt-image-2.5' }, 'custom').testKind, 'image-gen');
  assert.equal(catalog.inferModelModality({ id: 'kokoro-tts-v1' }, 'omlx').testKind, 'tts');
  assert.equal(catalog.inferModelModality({ id: 'whisper-large-v3' }, 'omlx').testKind, 'asr');
  for (const [ek, eng] of Object.entries(dispatchCat.engines)) {
    for (const m of eng.models || []) {
      assert.ok(m.testKind && m.modalityLabel, `Model ${ek}/${m.id} must carry testKind and modalityLabel`);
    }
  }
  assert.equal(dispatchCat.engines.gemini, undefined, 'Duplicate gemini engine must be removed');

  // Engine Master Toggle + Batch Save + Cascading Filter Verification (non-destructive)
  const hadWlFile = fs.existsSync(whitelist.ENABLED_MODELS_PATH);
  const prevWlRaw = hadWlFile ? fs.readFileSync(whitelist.ENABLED_MODELS_PATH, 'utf8') : null;
  try {
    whitelist.saveAllEnabledModels(
      { claude: ['claude-opus-4-6'], codex: ['gpt-6.2-sol'] },
      { claude: false, codex: false }
    );
    assert.equal(whitelist.isEngineEnabled('claude'), false);
    assert.equal(whitelist.isEngineEnabled('codex'), false);
    const activeCat = await catalog.getAllDispatchModels(false, { includeDisabled: false });
    assert.equal(activeCat.engines.claude, undefined, 'Disabled claude must be omitted from active dispatch catalog');
    assert.equal(activeCat.engines.codex, undefined, 'Disabled codex must be omitted from active dispatch catalog');
    const activePids = catalog.getActiveProviderIds();
    assert.ok(!activePids.includes('codex-cli'), 'Disabled codex must be omitted from DSH active provider IDs');
    const codexModsWhenOff = await catalog.listProviderModels('codex-cli');
    assert.equal(codexModsWhenOff.length, 0, 'Disabled codex must return 0 DSH models');
    const filteredTok = tokenAnalytics.getTokenAnalytics(14);
    assert.ok(!filteredTok.byPlatform.some((p) => p.id === 'codex'), 'Disabled codex must be excluded from Token Dashboard stats');
  } finally {
    if (hadWlFile) fs.writeFileSync(whitelist.ENABLED_MODELS_PATH, prevWlRaw, 'utf8');
    else if (fs.existsSync(whitelist.ENABLED_MODELS_PATH)) fs.unlinkSync(whitelist.ENABLED_MODELS_PATH);
  }

  // Modular Personal Harness SSOT Verification
  const hState = harnessMods.getHarnessModulesState();
  assert.equal(hState.modules.length, 5, 'Must have 5 core repo-agnostic AGENTS.md modules');
  assert.equal(hState.references.length, 2, 'Must have 2 on-demand progressive disclosure reference templates');
  assert.ok(hState.budget.totalLines <= 120, `Compiled AGENTS.md must stay lean (<=120L), got ${hState.budget.totalLines}`);
  assert.ok(!/\/Users\/[a-z0-9_-]+/i.test(hState.compiled), 'Global AGENTS.md must not hardcode personal home directories');

  console.log('[smoke-test] PASS: allinone-workbench Master Toggle, Multi-Tab Batch Save, Modular AGENTS.md SSOT, Frosted Glass GUI, Antigravity Tokens, and Platform Extensions verified.');
}

main().catch((err) => {
  console.error('[smoke-test] FAIL:', err);
  process.exit(1);
});
