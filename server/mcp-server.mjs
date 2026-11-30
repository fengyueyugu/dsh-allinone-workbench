#!/usr/bin/env node
/**
 * workbench-hub · Shared Upgrade-Proof MCP Server (stdio JSON-RPC 2.0)
 * Mounted identically into BOTH DeepSeek Harness (dsh-mcp-manager) AND AionUi (mcp_servers).
 * Zero external dependencies. Supports both newline-delimited JSON and Content-Length framing.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { getQuotaSnapshot, saveManualQuota } from './quota-engine.mjs';
import { probeAgentFleet, dispatchToAgent, callOmlxLocal } from './agent-bridge.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYNC_SCRIPT = path.resolve(__dirname, '../harness/sync-harness.mjs');
const HARNESS_AGENTS_MD = path.resolve(__dirname, '../harness/AGENTS.md');

const TOOLS = [
  {
    name: 'quota_radar',
    description: '查询多平台 AI 订阅（Codex/Claude/Kiro/Gemini/WorkBuddy/Devin/DeepSeek）与本地 oMLX Qwen3.8 的实时剩余配额、过期紧迫度（Urgency Score）及反浪费派单建议。',
    inputSchema: {
      type: 'object',
      properties: {
        refresh: { type: 'boolean', description: '是否强制立即刷新实时配额（默认使用 4 分钟缓存）' },
      },
    },
  },
  {
    name: 'update_subscription_quota',
    description: '校准/更新手工维护平台的剩余配额百分比、重置时间或窗口小时数（例如 WorkBuddy、Devin、Gemini、Claude）。',
    inputSchema: {
      type: 'object',
      required: ['id', 'remainingPercent'],
      properties: {
        id: { type: 'string', enum: ['codex', 'claude', 'kiro', 'gemini', 'workbuddy', 'devin', 'deepseek'] },
        remainingPercent: { type: 'number', minimum: 0, maximum: 100 },
        resetAt: { type: 'string', description: 'ISO UTC 重置时间，如 2026-12-05T00:00:00Z' },
        windowHours: { type: 'number', description: '配额窗口总小时数（如 24 / 168 / 720）' },
      },
    },
  },
  {
    name: 'list_available_agents',
    description: '探测本机已安装且可用的官方 AI CLI / ACP 客户端（Codex/Claude/Kiro/WorkBuddy/DSH/OpenCode/Devin）及本地 oMLX 模型列表（Antigravity 仅保留纯本地只读统计，不提供外部 CLI 调用）。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'delegate_external_agent',
    description: '通过官方 CLI 或本地 oMLX 派发子任务。可让 DeepSeek Harness 调用 Codex / Kiro / WorkBuddy / Claude / OpenCode / 本地 Qwen3.8 协同作业（Antigravity CLI 执行已按合规策略禁用）。',
    inputSchema: {
      type: 'object',
      required: ['agent', 'prompt'],
      properties: {
        agent: { type: 'string', enum: ['omlx', 'codex', 'claude', 'kiro', 'workbuddy', 'opencode'] },
        prompt: { type: 'string', description: '要派发执行的完整提示词/任务说明' },
        cwd: { type: 'string', description: '目标工作目录绝对路径（可选）' },
        model: { type: 'string', description: '可选模型 ID（如 omlx 的 Qwen3.8-27B-oQ6 或 Inkling-2-Mini-oQ4e-mtp）' },
      },
    },
  },
  {
    name: 'omlx_local_review',
    description: '零成本调用本机 Apple Silicon oMLX (Qwen3.8-27B-oQ6)，对照 ~/.harness/AGENTS.md 全局规范对代码 Diff、设计稿或文档草稿做隐私本地初审。',
    inputSchema: {
      type: 'object',
      required: ['content'],
      properties: {
        content: { type: 'string', description: '待审查的代码、Diff、PRD 或方案内容' },
        focus: { type: 'string', description: '审查侧重点（如架构边界、安全漏洞、计划规范合规性）' },
        model: { type: 'string', description: '默认 Qwen3.8-27B-oQ6' },
      },
    },
  },
  {
    name: 'harness_sync',
    description: '检查或立即同步个人 Harness SSOT（~/.harness/AGENTS.md 与自定义 Skills）至 DSH / AionUi / Codex / Claude / Kiro / WorkBuddy / Gemini 全客户端。',
    inputSchema: {
      type: 'object',
      properties: {
        apply: { type: 'boolean', description: 'false=仅检查状态，true=立即执行同步' },
      },
    },
  },
];

async function callTool(name, args = {}) {
  switch (name) {
    case 'quota_radar': {
      const snap = await getQuotaSnapshot(Boolean(args.refresh));
      return { content: [{ type: 'text', text: JSON.stringify(snap, null, 2) }] };
    }
    case 'update_subscription_quota': {
      const updated = saveManualQuota(args.id, args);
      const snap = await getQuotaSnapshot(true);
      return { content: [{ type: 'text', text: JSON.stringify({ updated, topPriorityBurn: snap.topPriorityBurn }, null, 2) }] };
    }
    case 'list_available_agents': {
      const fleet = await probeAgentFleet();
      return { content: [{ type: 'text', text: JSON.stringify({ dashboardUrl: 'http://127.0.0.1:4310', fleet }, null, 2) }] };
    }
    case 'delegate_external_agent': {
      const res = await dispatchToAgent(args);
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }
    case 'omlx_local_review': {
      const rules = fs.existsSync(HARNESS_AGENTS_MD) ? fs.readFileSync(HARNESS_AGENTS_MD, 'utf8').slice(0, 6000) : '';
      const sys = `你是本地隐私 Harness 审查官。严格依据以下个人全局规范审查用户提交内容，输出简洁的【通过项 / P0-P1 问题 / 修改建议】：\n\n${rules}`;
      const prompt = `${args.focus ? `审查重点：${args.focus}\n\n` : ''}待审查内容：\n${args.content}`;
      const res = await callOmlxLocal({ prompt, systemPrompt: sys, model: args.model || 'Qwen3.8-27B-oQ6' });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }
    case 'harness_sync': {
      const flag = args.apply ? ['--json'] : ['--check', '--json'];
      const { stdout } = await execFileAsync(process.execPath, [SYNC_SCRIPT, ...flag], { timeout: 10000 });
      return { content: [{ type: 'text', text: stdout.trim() }] };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

let useContentLength = false;

function send(msg) {
  const payload = JSON.stringify(msg);
  if (useContentLength) {
    const bytes = Buffer.byteLength(payload, 'utf8');
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(payload + '\n');
  }
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (id === undefined) return; // notification (e.g. notifications/initialized)

  try {
    if (method === 'initialize') {
      const proto = params?.protocolVersion || '2024-11-05';
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: proto,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'workbench-hub', version: '1.0.0' },
        },
      });
    }
    if (method === 'ping') {
      return send({ jsonrpc: '2.0', id, result: {} });
    }
    if (method === 'tools/list') {
      return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    }
    if (method === 'tools/call') {
      const result = await callTool(params?.name, params?.arguments || {});
      return send({ jsonrpc: '2.0', id, result });
    }
    return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (err) {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [{ type: 'text', text: `Error: ${err.message || String(err)}` }],
      },
    });
  }
}

let buf = Buffer.alloc(0);
process.stdin.on('data', (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  while (buf.length > 0) {
    const asStr = buf.toString('utf8');
    if (asStr.startsWith('Content-Length:')) {
      useContentLength = true;
      const headerEnd = buf.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const header = buf.slice(0, headerEnd).toString('utf8');
      const m = header.match(/Content-Length:\s*(\d+)/i);
      if (!m) { buf = Buffer.alloc(0); break; }
      const len = Number(m[1]);
      const total = headerEnd + 4 + len;
      if (buf.length < total) break;
      const body = buf.slice(headerEnd + 4, total).toString('utf8');
      buf = buf.slice(total);
      try { handleMessage(JSON.parse(body)); } catch {}
    } else {
      const nl = buf.indexOf('\n');
      if (nl === -1) break;
      const line = buf.slice(0, nl).toString('utf8').trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { handleMessage(JSON.parse(line)); } catch {}
    }
  }
});
