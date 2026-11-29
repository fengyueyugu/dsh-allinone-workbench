#!/usr/bin/env node
/**
 * Personal Workbench Micro-App & Local API Server (Layer 2 + Layer 3)
 * Default: http://127.0.0.1:4310 (Zero external dependencies)
 * Embedded seamlessly into BOTH AionUi and DeepSeek Harness via thin out-of-tree adapters.
 */
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { autoCalibrateProvider, getCachedQuotaSnapshot, getQuotaSnapshot, saveManualQuota } from './quota-engine.mjs';
import {
  probeAgentFleet,
  dispatchToAgent,
  dispatchToAgentStream,
  runEmbeddingTest,
  runTtsTest,
  listOmlxVoices,
  runAsrTest,
  runImageGenTest,
} from './agent-bridge.mjs';
import {
  autoAlignAllWorkspaces,
  checkAllCliAuth,
  checkCliAuth,
  deleteProjectMapping,
  getCachedCliAuthSnapshot,
  getFullProjectMapSnapshot,
  launchOfficialLogin,
  saveEngineApiKey,
  saveProjectMapping,
} from './project-map-engine.mjs';
import {
  ENABLED_MODELS_PATH,
  RECOMMENDED_PRESETS,
  isEngineEnabled,
  loadEnabledModelsConfig,
  saveAllEnabledModels,
  saveEnabledModelsForEngine,
  setEngineEnabled,
} from './model-whitelist-engine.mjs';
import { appendTelemetryRecord, getTokenAnalytics } from './token-analytics-engine.mjs';
import { getAllPlatformExtensions } from './platform-extensions-engine.mjs';
import { getHarnessModulesState, saveHarnessModulesBatch } from './harness-modules-engine.mjs';
import {
  getAllDispatchModels,
  resolveCliModelArg,
} from '../adapters/allinone-workbench/catalog.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.WORKBENCH_PORT || 4310);
const HOST = process.env.WORKBENCH_HOST || '127.0.0.1';
const UI_HTML_PATH = path.join(__dirname, 'ui.html');
const HARNESS_AGENTS_MD = path.resolve(__dirname, '../harness/AGENTS.md');
const SYNC_SCRIPT = path.resolve(__dirname, '../harness/sync-harness.mjs');

// ============================================================================
// SSE Interactive Project Mapping Coordinator (DSH Adapter <-> DSH UI Overlay)
// ============================================================================
const sseClients = new Set();
const pendingMapRequests = new Map();

let hubMode = 'standalone';
let keepaliveTimer = null;

function broadcastSse(eventName, payload) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function startKeepaliveLoop() {
  if (keepaliveTimer) return;
  keepaliveTimer = setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(': keepalive\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25_000);
  keepaliveTimer.unref();
}

function stopKeepaliveLoop() {
  if (keepaliveTimer) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = null;
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 25 * 1024 * 1024) throw new Error('Body too large (max 25MB)');
    chunks.push(c);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

async function runHarnessSync(apply = false) {
  const args = apply ? ['--json'] : ['--check', '--json'];
  const { stdout } = await execFileAsync(process.execPath, [SYNC_SCRIPT, ...args], { timeout: 10000 });
  return JSON.parse(stdout);
}

function createRequestHandler(host, port, dshHostBridge = null) {
  return async (req, res) => {
  const url = new URL(req.url || '/', `http://${host}:${port}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  try {
    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      const html = fs.readFileSync(UI_HTML_PATH, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      });
      return res.end(html);
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'personal-workbench-hub',
        mode: hubMode,
        pid: process.pid,
        port,
        sseClients: sseClients.size,
        pendingMapRequests: pendingMapRequests.size,
        time: new Date().toISOString(),
      });
    }

    if (req.method === 'GET' && pathname === '/api/quota') {
      const force = url.searchParams.get('refresh') === '1';
      const snap = await getQuotaSnapshot(force);
      return sendJson(res, 200, snap);
    }

    if (req.method === 'POST' && pathname === '/api/quota/auto-calibrate') {
      const body = await readBody(req);
      const result = await autoCalibrateProvider(body.id || 'all');
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/quota/manual') {
      const body = await readBody(req);
      const updated = saveManualQuota(body.id, body);
      const snap = await getQuotaSnapshot(true);
      return sendJson(res, 200, { ok: true, updated, snapshot: snap });
    }

    if (req.method === 'GET' && pathname === '/api/token-analytics') {
      const days = Number(url.searchParams.get('days') || 14);
      const analytics = getTokenAnalytics(Number.isFinite(days) ? days : 14);
      return sendJson(res, 200, analytics);
    }

    if (req.method === 'GET' && pathname === '/api/platform-extensions') {
      const extensions = getAllPlatformExtensions();
      return sendJson(res, 200, { ok: true, ...extensions });
    }

    if (req.method === 'GET' && pathname === '/api/model-whitelist') {
      const force = url.searchParams.get('refresh') === '1';
      const fullCatalog = await getAllDispatchModels(force, { includeDisabled: true });
      const config = loadEnabledModelsConfig();
      return sendJson(res, 200, {
        ok: true,
        statePath: ENABLED_MODELS_PATH,
        updatedAt: config.updatedAt,
        enabledByEngine: config.engines,
        enabledEngines: config.enabledEngines || {},
        recommendedPresets: RECOMMENDED_PRESETS,
        engines: fullCatalog.engines,
      });
    }

    if (req.method === 'POST' && pathname === '/api/model-whitelist') {
      const body = await readBody(req);
      let config;
      if (body.engines && typeof body.engines === 'object') {
        config = saveAllEnabledModels(body.engines, body.enabledEngines);
      } else if (body.enabledEngines && typeof body.enabledEngines === 'object' && !body.engine) {
        config = saveAllEnabledModels({}, body.enabledEngines);
      } else if (body.engine && typeof body.enabled === 'boolean' && body.enabledIds === undefined) {
        config = setEngineEnabled(String(body.engine), body.enabled);
      } else if (body.engine) {
        config = saveEnabledModelsForEngine(String(body.engine), body.enabledIds, body.enabled);
      } else {
        return sendJson(res, 400, { ok: false, error: 'engine, engines, or enabledEngines map required' });
      }
      const [catalog, fullCatalog] = await Promise.all([
        getAllDispatchModels(false, { includeDisabled: false }),
        getAllDispatchModels(false, { includeDisabled: true }),
      ]);
      // Non-blocking cache reads so Save / Master Toggle ALWAYS responds in <15ms even during cold boot!
      const quota = getCachedQuotaSnapshot();
      const cliAuthRaw = getCachedCliAuthSnapshot();
      const cliAuth = cliAuthRaw
        ? {
            ...cliAuthRaw,
            items: (cliAuthRaw.items || []).filter((it) => isEngineEnabled(it.cliKey, config)),
          }
        : null;
      const tokenAnalytics = getTokenAnalytics(Number(body.tokenDays || 14));
      return sendJson(res, 200, {
        ok: true,
        updatedAt: config.updatedAt,
        enabledByEngine: config.engines,
        enabledEngines: config.enabledEngines || {},
        modelWhitelist: {
          statePath: ENABLED_MODELS_PATH,
          updatedAt: config.updatedAt,
          enabledByEngine: config.engines,
          enabledEngines: config.enabledEngines || {},
          recommendedPresets: RECOMMENDED_PRESETS,
          engines: fullCatalog.engines,
        },
        catalog,
        ...(quota ? { quota } : {}),
        ...(cliAuth ? { cliAuth } : {}),
        tokenAnalytics,
      });
    }

    if (req.method === 'GET' && pathname === '/api/agents') {
      const includeDisabled = url.searchParams.get('all') === '1';
      const fleetRaw = await probeAgentFleet();
      const fleet = includeDisabled ? fleetRaw : fleetRaw.filter((a) => isEngineEnabled(a.id));
      return sendJson(res, 200, { updatedAt: new Date().toISOString(), fleet });
    }

    if (req.method === 'GET' && pathname === '/api/models-catalog') {
      const force = url.searchParams.get('refresh') === '1';
      const includeDisabled = url.searchParams.get('all') === '1';
      const catalog = await getAllDispatchModels(force, { includeDisabled });
      return sendJson(res, 200, catalog);
    }

    if (req.method === 'POST' && pathname === '/api/refresh-all') {
      const [quota, cliAuthRaw, projectMap, modelsCatalog, fullCatalog, fleetRaw] = await Promise.all([
        getQuotaSnapshot(true),
        checkAllCliAuth(true),
        getFullProjectMapSnapshot(),
        getAllDispatchModels(true, { includeDisabled: false }),
        getAllDispatchModels(false, { includeDisabled: true }),
        probeAgentFleet(),
      ]);
      const tokenAnalytics = getTokenAnalytics(14, true);
      const platformExtensions = getAllPlatformExtensions(true);
      const wlCfg = loadEnabledModelsConfig();
      const cliAuth = {
        ...cliAuthRaw,
        items: (cliAuthRaw.items || []).filter((it) => isEngineEnabled(it.cliKey, wlCfg)),
      };
      const fleet = fleetRaw.filter((a) => isEngineEnabled(a.id, wlCfg));
      return sendJson(res, 200, {
        ok: true,
        updatedAt: new Date().toISOString(),
        quota,
        cliAuth,
        projectMap,
        modelsCatalog,
        modelWhitelist: {
          statePath: ENABLED_MODELS_PATH,
          updatedAt: wlCfg.updatedAt,
          enabledByEngine: wlCfg.engines,
          enabledEngines: wlCfg.enabledEngines || {},
          recommendedPresets: RECOMMENDED_PRESETS,
          engines: fullCatalog.engines,
        },
        tokenAnalytics,
        platformExtensions,
        fleet,
      });
    }

    if (req.method === 'POST' && pathname === '/api/project-map/auto-align') {
      const resAlign = await autoAlignAllWorkspaces();
      return sendJson(res, 200, resAlign);
    }

    if (req.method === 'POST' && pathname === '/api/dispatch') {
      const body = await readBody(req);
      let effectiveModel = body.model || '';
      const effectiveEffort = body.effort || '';
      if ((body.agent === 'antigravity' || body.agent === 'agy') && effectiveModel) {
        effectiveModel = await resolveCliModelArg('antigravity-cli', effectiveModel, effectiveEffort);
      }
      const result = await dispatchToAgent({
        agent: body.agent,
        prompt: body.prompt,
        cwd: body.cwd || process.cwd(),
        model: effectiveModel,
        effort: effectiveEffort,
        timeoutMs: Number(body.timeoutMs) || 180000,
      });
      if (result && body.agent !== 'omlx') {
        const estIn = Math.max(1, Math.ceil(String(body.prompt || '').length / 3.5));
        const estOut = Math.max(1, Math.ceil(String(result.output || '').length / 3.5));
        appendTelemetryRecord({
          source: 'dispatch',
          platform: body.agent === 'agy' ? 'antigravity' : body.agent,
          provider: `${body.agent}-cli`,
          model: effectiveModel || result.model || 'default',
          effort: effectiveEffort || null,
          inputTokens: estIn,
          cacheReadTokens: 0,
          outputTokens: estOut,
          totalTokens: estIn + estOut,
        });
      }
      return sendJson(res, 200, { ok: true, result });
    }

    if (req.method === 'POST' && pathname === '/api/dispatch/stream') {
      const body = await readBody(req);
      let effectiveModel = body.model || '';
      const effectiveEffort = body.effort || '';
      const rawAgent = String(body.agent || '').trim().toLowerCase();
      if ((rawAgent === 'antigravity' || rawAgent === 'agy') && effectiveModel) {
        effectiveModel = await resolveCliModelArg('antigravity-cli', effectiveModel, effectiveEffort);
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });

      const writeSse = (eventName, payload) => {
        if (res.writableEnded || res.destroyed) return;
        try {
          res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
        } catch {}
      };

      const ac = new AbortController();
      let finished = false;
      req.on('close', () => {
        if (!finished) ac.abort();
      });

      try {
        const result = await dispatchToAgentStream({
          agent: rawAgent,
          prompt: body.prompt,
          cwd: body.cwd || process.cwd(),
          model: effectiveModel,
          effort: effectiveEffort,
          images: Array.isArray(body.images) ? body.images : [],
          testKind: body.testKind || 'chat',
          timeoutMs: Number(body.timeoutMs) || 180000,
          signal: ac.signal,
          hostBridge: dshHostBridge,
          onEvent: (ev) => writeSse(ev.type || 'delta', ev),
        });
        finished = true;
        if (result && rawAgent !== 'omlx') {
          const plat =
            rawAgent === 'agy' ? 'antigravity'
              : rawAgent === 'deepseek-apikey' || rawAgent === 'deepseek-account' ? 'deepseek'
                : rawAgent;
          appendTelemetryRecord({
            source: 'model-test',
            platform: plat,
            provider: rawAgent,
            model: effectiveModel || result.model || 'default',
            effort: effectiveEffort || null,
            inputTokens: result.inputTokens || 1,
            cacheReadTokens: 0,
            outputTokens: result.outputTokens || 1,
            totalTokens: (result.inputTokens || 1) + (result.outputTokens || 1),
          });
        }
      } catch (err) {
        finished = true;
        writeSse('error', { ok: false, error: err?.message || String(err) });
      } finally {
        if (!res.writableEnded) {
          try { res.end(); } catch {}
        }
      }
      return;
    }

    // ---- Dedicated Multimodal Model Tests (Embedding · TTS · ASR · Image Gen) ----
    if (req.method === 'GET' && pathname === '/api/model-test/voices') {
      const voices = await listOmlxVoices();
      return sendJson(res, 200, { ok: true, voices });
    }

    if (req.method === 'POST' && pathname === '/api/model-test/embedding') {
      const body = await readBody(req);
      const result = await runEmbeddingTest({
        model: String(body.model || ''),
        texts: Array.isArray(body.texts) ? body.texts : [body.textA, body.textB].filter(Boolean),
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/model-test/tts') {
      const body = await readBody(req);
      const result = await runTtsTest({
        model: String(body.model || ''),
        text: body.text,
        voice: body.voice || 'alloy',
        speed: body.speed,
        format: body.format || 'wav',
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/model-test/asr') {
      const body = await readBody(req);
      const result = await runAsrTest({
        model: String(body.model || ''),
        audioDataUrl: body.audioDataUrl,
        fileName: body.fileName || 'audio.wav',
        language: body.language || '',
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/model-test/image') {
      const body = await readBody(req);
      const result = await runImageGenTest({
        agent: String(body.agent || 'omlx').toLowerCase(),
        model: String(body.model || ''),
        prompt: body.prompt,
        size: body.size || '1024x1024',
        quality: body.quality || 'standard',
      });
      return sendJson(res, 200, result);
    }

    // ---- All-10-Engine Auth Status, Official Browser Login & API Key Config (Zero Proxy) ----
    if (req.method === 'GET' && pathname === '/api/cli-auth') {
      const force = url.searchParams.get('refresh') === '1';
      const engineParam = url.searchParams.get('engine');
      if (engineParam) {
        const auth = await checkCliAuth(engineParam, force);
        return sendJson(res, 200, { ok: true, engineKey: auth.cliKey, auth, item: auth });
      }
      const includeDisabled = url.searchParams.get('all') === '1';
      const report = await checkAllCliAuth(force);
      const items = includeDisabled
        ? (report.items || [])
        : (report.items || []).filter((it) => isEngineEnabled(it.cliKey));
      return sendJson(res, 200, { ...report, items });
    }

    if (req.method === 'POST' && pathname === '/api/cli-auth/login') {
      const body = await readBody(req);
      const cliKey = String(body.cliKey || body.engine || '').trim().toLowerCase();
      const result = await launchOfficialLogin(cliKey, { hostBridge: dshHostBridge });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/engine-auth/api-key') {
      const body = await readBody(req);
      const engineKey = String(body.engine || body.cliKey || '').trim().toLowerCase();
      const result = await saveEngineApiKey(engineKey, {
        apiKey: body.apiKey,
        baseUrl: body.baseUrl,
        providerId: body.providerId,
        clear: Boolean(body.clear),
      });
      return sendJson(res, 200, result);
    }

    // ---- Project Mapping Management & Interactive DSH Modal SSE ----
    if (req.method === 'GET' && pathname === '/api/project-map') {
      const snap = await getFullProjectMapSnapshot();
      return sendJson(res, 200, snap);
    }

    if (req.method === 'POST' && pathname === '/api/project-map/save') {
      const body = await readBody(req);
      const mapping = saveProjectMapping({
        dshPath: body.dshPath,
        dshTitle: body.dshTitle,
        cliKey: body.cliKey,
        mode: body.mode || 'user-mapped',
        targetPath: body.targetPath,
        targetName: body.targetName,
        agyProjectId: body.agyProjectId,
        persist: body.persist !== false,
      });
      return sendJson(res, 200, { ok: true, mapping });
    }

    if (req.method === 'POST' && pathname === '/api/project-map/delete') {
      const body = await readBody(req);
      const resDel = deleteProjectMapping({ dshPath: body.dshPath, cliKey: body.cliKey });
      return sendJson(res, 200, resDel);
    }

    if (req.method === 'GET' && pathname === '/api/project-map/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, clients: sseClients.size + 1 })}\n\n`);
      sseClients.add(res);
      // Immediately replay any active pending prompt to newly connected UI overlay
      for (const item of pendingMapRequests.values()) {
        res.write(`event: project-map-request\ndata: ${JSON.stringify(item.payload)}\n\n`);
      }
      res.on('close', () => {
        sseClients.delete(res);
      });
      res.on('error', () => {
        sseClients.delete(res);
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/project-map/request') {
      const body = await readBody(req);
      // Prune any closed/destroyed SSE sockets before checking connected UI count
      for (const client of [...sseClients]) {
        if (client.writableEnded || client.destroyed) sseClients.delete(client);
      }
      if (sseClients.size === 0) {
        return sendJson(res, 200, { status: 'headless', reason: 'no-ui-client-connected' });
      }

      const requestId = crypto.randomUUID();
      const payload = {
        requestId,
        dshPath: body.dshPath,
        dshTitle: body.dshTitle,
        cliKey: body.cliKey,
        cliDisplayName: body.cliDisplayName || body.cliKey,
        candidates: Array.isArray(body.candidates) ? body.candidates : [],
        createdAt: new Date().toISOString(),
      };

      const outcome = await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          pendingMapRequests.delete(requestId);
          broadcastSse('project-map-closed', { requestId, reason: 'timeout' });
          resolve({ status: 'cancelled', reason: 'timeout' });
        }, 180_000);

        const entry = {
          payload,
          resolve: (val) => {
            clearTimeout(timeout);
            pendingMapRequests.delete(requestId);
            resolve(val);
          },
        };
        pendingMapRequests.set(requestId, entry);
        broadcastSse('project-map-request', payload);

        res.on('close', () => {
          if (!res.writableEnded && pendingMapRequests.has(requestId)) {
            clearTimeout(timeout);
            pendingMapRequests.delete(requestId);
            broadcastSse('project-map-closed', { requestId, reason: 'aborted' });
            resolve({ status: 'cancelled', reason: 'aborted' });
          }
        });
      });

      if (!res.writableEnded) {
        return sendJson(res, 200, outcome);
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/project-map/resolve') {
      const body = await readBody(req);
      const requestId = String(body.requestId || '');
      const pending = pendingMapRequests.get(requestId);
      if (!pending) {
        return sendJson(res, 404, { ok: false, error: 'Request expired or already resolved' });
      }

      const action = String(body.action || 'cancel');
      broadcastSse('project-map-closed', { requestId, action });

      if (action === 'cancel') {
        pending.resolve({ status: 'cancelled' });
        return sendJson(res, 200, { ok: true, status: 'cancelled' });
      }

      const mode = action === 'create' ? 'created' : 'user-mapped';
      const mapping = saveProjectMapping({
        dshPath: pending.payload.dshPath,
        dshTitle: pending.payload.dshTitle,
        cliKey: pending.payload.cliKey,
        mode,
        targetPath: body.targetPath || pending.payload.dshPath,
        targetName: body.targetName || pending.payload.dshTitle,
        agyProjectId: body.agyProjectId,
        persist: body.persist !== false,
      });

      pending.resolve({
        status: 'resolved',
        source: action === 'create' ? 'user-created' : 'user-mapped',
        mapping,
      });
      return sendJson(res, 200, { ok: true, status: 'resolved', mapping });
    }

    if (req.method === 'GET' && pathname === '/api/harness') {
      const [syncReport] = await Promise.all([runHarnessSync(false)]);
      const modState = getHarnessModulesState();
      return sendJson(res, 200, {
        ssotPath: HARNESS_AGENTS_MD,
        agentsMd: modState.compiled,
        modules: modState.modules,
        references: modState.references,
        budget: modState.budget,
        modulesDir: modState.modulesDir,
        syncReport,
      });
    }

    if (req.method === 'POST' && pathname === '/api/harness/modules') {
      const body = await readBody(req);
      const modState = saveHarnessModulesBatch({
        modules: Array.isArray(body.modules) ? body.modules : [],
        references: Array.isArray(body.references) ? body.references : [],
      });
      const syncReport = await runHarnessSync(true);
      return sendJson(res, 200, {
        ok: true,
        agentsMd: modState.compiled,
        modules: modState.modules,
        references: modState.references,
        budget: modState.budget,
        syncReport,
      });
    }

    if (req.method === 'POST' && pathname === '/api/harness/agents-md') {
      const body = await readBody(req);
      if (typeof body.content !== 'string' || body.content.trim().length < 20) {
        return sendJson(res, 400, { ok: false, error: 'content too short' });
      }
      fs.writeFileSync(HARNESS_AGENTS_MD, body.content, 'utf8');
      const syncReport = await runHarnessSync(true);
      const modState = getHarnessModulesState();
      return sendJson(res, 200, { ok: true, syncReport, budget: modState.budget });
    }

    if (req.method === 'POST' && pathname === '/api/harness/sync') {
      const syncReport = await runHarnessSync(true);
      return sendJson(res, 200, { ok: true, syncReport });
    }

    return sendJson(res, 404, { error: 'Not Found', pathname });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message || String(err) });
  }
  };
}

/**
 * Starts the Workbench Hub HTTP server and returns a deterministic teardown handle.
 * When embedded inside DeepSeek Harness (`allinone-workbench`), closing DSH disposes
 * `close()` so ZERO background servers remain running after DSH exits.
 */
export function startWorkbenchHubServer({
  host = HOST,
  port = PORT,
  mode = 'standalone',
  prewarm = true,
  silent = false,
  dshHostBridge = null,
} = {}) {
  hubMode = mode;
  startKeepaliveLoop();
  const srv = http.createServer(createRequestHandler(host, port, dshHostBridge));
  let closed = false;
  let bound = false;

  const ready = new Promise((resolve) => {
    srv.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE' && mode === 'dsh-embedded') {
        if (!silent) console.log(`[workbench-hub] reusing existing server at http://${host}:${port}`);
        resolve({ ok: true, reused: true });
        return;
      }
      if (!silent) console.error(`[workbench-hub] listen error:`, err.message || err);
      resolve({ ok: false, error: err.message || String(err) });
    });
    srv.listen(port, host, () => {
      bound = true;
      if (!silent) console.log(`[workbench-hub] running (${mode}) at http://${host}:${port}`);
      if (prewarm) {
        Promise.allSettled([
          getQuotaSnapshot(true),
          checkAllCliAuth(true),
          getAllDispatchModels(false, { includeDisabled: true }),
          Promise.resolve().then(() => getTokenAnalytics(14)),
          Promise.resolve().then(() => getAllPlatformExtensions(true)),
        ]).catch(() => {});
      }
      resolve({ ok: true, reused: false });
    });
  });

  const close = () => {
    if (closed) return;
    closed = true;
    stopKeepaliveLoop();
    for (const client of [...sseClients]) {
      try { client.end(); } catch {}
      sseClients.delete(client);
    }
    for (const [reqId, entry] of [...pendingMapRequests.entries()]) {
      try { entry.resolve({ status: 'cancelled', reason: 'shutdown' }); } catch {}
      pendingMapRequests.delete(reqId);
    }
    if (bound) {
      try { srv.closeAllConnections?.(); } catch {}
      try { srv.close(); } catch {}
    }
  };

  return { server: srv, ready, close };
}

// Standalone CLI execution only when run directly via `node server/web-server.mjs`
const IS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (IS_MAIN) {
  const handle = startWorkbenchHubServer({ host: HOST, port: PORT, mode: 'standalone', prewarm: true });
  const shutdown = () => {
    handle.close();
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
