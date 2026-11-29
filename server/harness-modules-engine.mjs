/**
 * Modular Personal Harness SSOT Engine (`~/.harness/modules/` -> `~/.harness/AGENTS.md`)
 *
 * Implements modern `agentsmd/agents.md` + ETH Zurich Progressive Disclosure best practices:
 *   - Splits global personal rules into 5 lean, repo-agnostic, independently toggleable modules.
 *   - Keeps heavy document templates (dev-plan, advice-report) in on-demand `references/` files
 *     so daily coding sessions stay under the ~150-line / high-adherence budget.
 *   - Compiles enabled modules atomically into `~/.harness/AGENTS.md` ready for `sync-harness.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const HARNESS_DIR = path.resolve(__dirname, '../harness');
export const MODULES_DIR = path.join(HARNESS_DIR, 'modules');
export const MANIFEST_PATH = path.join(MODULES_DIR, 'manifest.json');
export const AGENTS_MD_PATH = path.join(HARNESS_DIR, 'AGENTS.md');

const HEADER_BLOCK = [
  '# Personal Global AGENTS.md · 个人跨端协作总纲',
  '',
  '> 单一真源由 `~/.harness/modules/*.md` 模块化编译生成，经 `sync-harness.mjs` 自动同步至全部 AI 客户端。遵循 `agentsmd/agents.md` 渐进式披露最佳实践：仅保留跨项目通用铁律，保持精简高信噪比。',
  '',
].join('\n');

function estimateTokens(text) {
  // Practical CJK + ASCII mixed token approximation (~2.2 chars/token for Chinese-heavy Markdown)
  const s = String(text || '');
  if (!s) return 0;
  let cjk = 0;
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 0x2e7f) cjk++;
  }
  const ascii = s.length - cjk;
  return Math.ceil(cjk * 0.72 + ascii / 3.8);
}

function loadManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return { version: 1, updatedAt: null, modules: [], references: [] };
  }
  const parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  return {
    version: parsed.version || 1,
    updatedAt: parsed.updatedAt || null,
    modules: Array.isArray(parsed.modules) ? parsed.modules : [],
    references: Array.isArray(parsed.references) ? parsed.references : [],
  };
}

function writeManifestAtomic(manifest) {
  manifest.updatedAt = new Date().toISOString();
  const tmp = `${MANIFEST_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, MANIFEST_PATH);
}

function resolveEntryPath(relFile) {
  const full = path.resolve(MODULES_DIR, relFile);
  if (!full.startsWith(HARNESS_DIR + path.sep)) {
    throw new Error(`Invalid module path outside harness root: ${relFile}`);
  }
  return full;
}

export function getHarnessModulesState() {
  const manifest = loadManifest();
  const modules = manifest.modules.map((m) => {
    const abs = resolveEntryPath(m.file);
    const content = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
    const lines = content ? content.trim().split('\n').length : 0;
    return {
      ...m,
      kind: 'module',
      enabled: m.enabled !== false,
      path: abs,
      content,
      lines,
      estTokens: estimateTokens(content),
    };
  });

  const references = manifest.references.map((r) => {
    const abs = resolveEntryPath(r.file);
    const content = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
    const lines = content ? content.trim().split('\n').length : 0;
    return {
      ...r,
      kind: 'reference',
      enabled: true,
      path: abs,
      content,
      lines,
      estTokens: estimateTokens(content),
    };
  });

  const compiled = fs.existsSync(AGENTS_MD_PATH) ? fs.readFileSync(AGENTS_MD_PATH, 'utf8') : compileFromList(modules);
  const totalLines = compiled ? compiled.trim().split('\n').length : 0;
  const totalEstTokens = estimateTokens(compiled);
  const budgetStatus = totalLines <= 120 ? 'optimal' : totalLines <= 180 ? 'good' : 'heavy';

  return {
    updatedAt: manifest.updatedAt,
    ssotPath: AGENTS_MD_PATH,
    modulesDir: MODULES_DIR,
    modules,
    references,
    compiled,
    budget: {
      enabledModules: modules.filter((m) => m.enabled).length,
      totalModules: modules.length,
      referenceCount: references.length,
      totalLines,
      recommendedMaxLines: 120,
      estTokens: totalEstTokens,
      status: budgetStatus,
    },
  };
}

function compileFromList(modules) {
  const enabledBlocks = modules
    .filter((m) => m.enabled !== false)
    .map((m) => String(m.content || '').trim())
    .filter(Boolean);
  return `${HEADER_BLOCK}\n${enabledBlocks.join('\n\n')}\n`;
}

export function compileAgentsMd() {
  const state = getHarnessModulesState();
  const compiled = compileFromList(state.modules);
  const tmp = `${AGENTS_MD_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, compiled, 'utf8');
  fs.renameSync(tmp, AGENTS_MD_PATH);
  return getHarnessModulesState();
}

/**
 * Batch saves any subset of modules and/or reference templates, updates enabled flags,
 * and atomically recompiles `~/.harness/AGENTS.md`.
 */
export function saveHarnessModulesBatch({ modules: modUpdates = [], references: refUpdates = [] }) {
  const manifest = loadManifest();

  const modById = new Map(manifest.modules.map((m) => [m.id, m]));
  for (const upd of Array.isArray(modUpdates) ? modUpdates : []) {
    const entry = modById.get(upd.id);
    if (!entry) continue;
    if (typeof upd.enabled === 'boolean') entry.enabled = upd.enabled;
    if (typeof upd.title === 'string' && upd.title.trim()) entry.title = upd.title.trim();
    if (typeof upd.content === 'string') {
      const abs = resolveEntryPath(entry.file);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, upd.content.replace(/\r\n/g, '\n').trimEnd() + '\n', 'utf8');
    }
  }

  const refById = new Map(manifest.references.map((r) => [r.id, r]));
  for (const upd of Array.isArray(refUpdates) ? refUpdates : []) {
    const entry = refById.get(upd.id);
    if (!entry) continue;
    if (typeof upd.content === 'string') {
      const abs = resolveEntryPath(entry.file);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, upd.content.replace(/\r\n/g, '\n').trimEnd() + '\n', 'utf8');
    }
  }

  writeManifestAtomic(manifest);
  return compileAgentsMd();
}
