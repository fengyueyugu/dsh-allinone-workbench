/**
 * Read-Only Multi-Platform Extensions Inspector (Plugins · Skills · MCP)
 *
 * Reads real local platform configuration files for display inside the
 * `allinone-workbench` Model Config tab. Strictly read-only, never outputs
 * API keys, bearer tokens, or raw environment variable values.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function listSkillDirs(dirPath, sourceTag) {
  const out = [];
  try {
    if (!fs.existsSync(dirPath)) return out;
    for (const ent of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (ent.name.startsWith('.')) continue;
      const full = path.join(dirPath, ent.name);
      let isDir = ent.isDirectory();
      if (!isDir && ent.isSymbolicLink()) {
        try { isDir = fs.statSync(full).isDirectory(); } catch {}
      }
      if (!isDir) continue;
      const skillMd = path.join(full, 'SKILL.md');
      let description = '';
      if (fs.existsSync(skillMd)) {
        try {
          const head = fs.readFileSync(skillMd, 'utf8').slice(0, 600);
          const dm = /^description:\s*(.+)$/m.exec(head);
          if (dm) description = dm[1].replace(/^["']|["']$/g, '').trim().slice(0, 96);
        } catch {}
      }
      out.push({
        name: ent.name,
        source: sourceTag,
        description,
      });
    }
  } catch {}
  return out;
}

function dedupeByName(list) {
  const map = new Map();
  for (const item of list) {
    if (!item || !item.name) continue;
    if (!map.has(item.name)) map.set(item.name, item);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function extractMcpList(serversObj, sourceTag) {
  if (!serversObj || typeof serversObj !== 'object') return [];
  const out = [];
  for (const [name, cfg] of Object.entries(serversObj)) {
    if (!cfg || typeof cfg !== 'object') continue;
    const enabled = cfg.disabled === true || cfg.enabled === false ? false : true;
    const transport = cfg.transport || cfg.type || (cfg.serverUrl || cfg.url ? 'http/sse' : 'stdio');
    const cmdRaw = Array.isArray(cfg.command) ? cfg.command[0] : cfg.command;
    const target = cmdRaw
      ? path.basename(String(cmdRaw))
      : cfg.serverUrl || cfg.url
        ? (() => { try { return new URL(cfg.serverUrl || cfg.url).host; } catch { return 'remote'; } })()
        : '';
    out.push({ name, enabled, transport, target, source: sourceTag });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function inspectAntigravity() {
  // Plugins + plugin-bundled skills
  const plugins = [];
  const pluginSkills = [];
  const plugDir = path.join(HOME, '.gemini', 'config', 'plugins');
  try {
    if (fs.existsSync(plugDir)) {
      for (const ent of fs.readdirSync(plugDir, { withFileTypes: true })) {
        if (ent.name.startsWith('.') || !ent.isDirectory()) continue;
        const pRoot = path.join(plugDir, ent.name);
        const manifest = readJsonSafe(path.join(pRoot, 'plugin.json'))
          || readJsonSafe(path.join(pRoot, 'package.json'));
        const plugName = manifest?.name || ent.name;
        plugins.push({
          name: plugName,
          version: manifest?.version || '',
          enabled: true,
          source: '~/.gemini/config/plugins',
        });
        const skillsRoot = path.join(pRoot, 'skills');
        if (fs.existsSync(skillsRoot)) {
          if (fs.existsSync(path.join(skillsRoot, 'SKILL.md'))) {
            let desc = '';
            try {
              const head = fs.readFileSync(path.join(skillsRoot, 'SKILL.md'), 'utf8').slice(0, 600);
              const dm = /^description:\s*(.+)$/m.exec(head);
              if (dm) desc = dm[1].replace(/^["']|["']$/g, '').trim().slice(0, 96);
            } catch {}
            pluginSkills.push({ name: plugName, source: `plugin:${plugName}`, description: desc });
          }
          pluginSkills.push(...listSkillDirs(skillsRoot, `plugin:${plugName}`));
        }
      }
    }
  } catch {}

  // Skills (shared ~/.agents/skills + plugin skills + builtin skills)
  const skills = dedupeByName([
    ...listSkillDirs(path.join(HOME, '.agents', 'skills'), '~/.agents/skills'),
    ...pluginSkills,
    ...listSkillDirs(path.join(HOME, '.gemini', 'antigravity', 'builtin', 'skills'), 'builtin'),
  ]);

  // MCP
  const agyMcpJson = readJsonSafe(path.join(HOME, '.gemini', 'antigravity', 'mcp_config.json'));
  const mcpList = extractMcpList(agyMcpJson?.mcpServers, '~/.gemini/antigravity/mcp_config.json');
  const cliMcpDir = path.join(HOME, '.gemini', 'antigravity-cli', 'mcp');
  try {
    if (fs.existsSync(cliMcpDir)) {
      for (const name of fs.readdirSync(cliMcpDir)) {
        if (name.startsWith('.')) continue;
        if (!mcpList.some((x) => x.name === name)) {
          mcpList.push({ name, enabled: true, transport: 'cli', target: '', source: '~/.gemini/antigravity-cli/mcp' });
        }
      }
    }
  } catch {}

  return {
    configPaths: ['~/.gemini/config/plugins', '~/.agents/skills', '~/.gemini/antigravity/mcp_config.json'],
    plugins,
    skills,
    mcps: mcpList,
  };
}

function inspectCodex() {
  const plugins = [];
  const mcps = [];
  const tomlPath = path.join(HOME, '.codex', 'config.toml');
  try {
    if (fs.existsSync(tomlPath)) {
      const lines = fs.readFileSync(tomlPath, 'utf8').split('\n');
      let sectionType = null;
      let sectionName = null;
      const pluginMap = new Map();
      const mcpMap = new Map();

      for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const pm = /^\[plugins\."([^"]+)"\]/.exec(line);
        if (pm) {
          sectionType = 'plugin';
          sectionName = pm[1];
          if (!pluginMap.has(sectionName)) pluginMap.set(sectionName, { name: sectionName, enabled: true, source: '~/.codex/config.toml' });
          continue;
        }
        const mm = /^\[mcp_servers\.([a-zA-Z0-9_-]+)\]/.exec(line);
        if (mm) {
          sectionType = 'mcp';
          sectionName = mm[1];
          if (!mcpMap.has(sectionName)) mcpMap.set(sectionName, { name: sectionName, enabled: true, transport: 'stdio', target: '', source: '~/.codex/config.toml' });
          continue;
        }
        if (line.startsWith('[')) {
          sectionType = null;
          sectionName = null;
          continue;
        }
        if (sectionType === 'plugin' && sectionName) {
          const em = /^enabled\s*=\s*(true|false)/.exec(line);
          if (em) pluginMap.get(sectionName).enabled = em[1] === 'true';
        } else if (sectionType === 'mcp' && sectionName) {
          const em = /^enabled\s*=\s*(true|false)/.exec(line);
          if (em) mcpMap.get(sectionName).enabled = em[1] === 'true';
          const cm = /^command\s*=\s*"([^"]+)"/.exec(line);
          if (cm) mcpMap.get(sectionName).target = path.basename(cm[1]);
          const um = /^url\s*=\s*"([^"]+)"/.exec(line);
          if (um) {
            mcpMap.get(sectionName).transport = 'http';
            try { mcpMap.get(sectionName).target = new URL(um[1]).host; } catch {}
          }
        }
      }
      plugins.push(...pluginMap.values());
      mcps.push(...mcpMap.values());
    }
  } catch {}

  const skills = dedupeByName([
    ...listSkillDirs(path.join(HOME, '.codex', 'skills'), '~/.codex/skills'),
    ...listSkillDirs(path.join(HOME, '.agents', 'skills'), '~/.agents/skills'),
  ]);

  return {
    configPaths: ['~/.codex/config.toml', '~/.codex/skills', '~/.agents/skills'],
    plugins: plugins.sort((a, b) => a.name.localeCompare(b.name)),
    skills,
    mcps: mcps.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function inspectKiro() {
  const plugins = [];
  const powers = readJsonSafe(path.join(HOME, '.kiro', 'powers', 'installed.json'));
  if (Array.isArray(powers?.installedPowers)) {
    for (const p of powers.installedPowers) {
      plugins.push({
        name: typeof p === 'string' ? p : p?.name || p?.id || 'power',
        version: p?.version || '',
        enabled: true,
        source: '~/.kiro/powers',
      });
    }
  }
  const exts = readJsonSafe(path.join(HOME, '.kiro', 'extensions', 'extensions.json'));
  if (Array.isArray(exts)) {
    for (const e of exts) {
      plugins.push({
        name: e?.identifier?.id || e?.name || 'extension',
        version: e?.version || '',
        enabled: true,
        source: '~/.kiro/extensions',
      });
    }
  }

  const skills = dedupeByName([
    ...listSkillDirs(path.join(HOME, '.kiro', 'skills'), '~/.kiro/skills'),
  ]);
  const steeringDir = path.join(HOME, '.kiro', 'steering');
  try {
    if (fs.existsSync(steeringDir)) {
      for (const fn of fs.readdirSync(steeringDir)) {
        if (fn.endsWith('.md')) {
          skills.push({ name: `steering/${fn}`, source: '~/.kiro/steering', description: 'Kiro 全局规则引导文件' });
        }
      }
    }
  } catch {}

  const kiroMcp = readJsonSafe(path.join(HOME, '.kiro', 'settings', 'mcp.json'));
  const mcps = extractMcpList(kiroMcp?.mcpServers, '~/.kiro/settings/mcp.json');

  return {
    configPaths: ['~/.kiro/powers/installed.json', '~/.kiro/skills', '~/.kiro/settings/mcp.json'],
    plugins,
    skills,
    mcps,
  };
}

function inspectDshAndOmlx() {
  const plugins = [];
  const dshPkg = readJsonSafe(path.join(HOME, '.dsh', 'profiles', 'desktop', 'package.json'));
  const bundles = dshPkg?.dsh?.profile?.bundles || [];
  for (const b of bundles) {
    if (String(b).startsWith('@deepseek-ai/')) continue;
    plugins.push({
      name: b,
      version: dshPkg?.dependencies?.[b]?.startsWith('link:') ? 'local-link' : (dshPkg?.dependencies?.[b] || ''),
      enabled: true,
      source: '~/.dsh/profiles/desktop/package.json',
    });
  }

  const skills = dedupeByName([
    ...listSkillDirs(path.join(HOME, '.dsh', 'skills'), '~/.dsh/skills'),
    ...listSkillDirs(path.join(HOME, '.agents', 'skills'), '~/.agents/skills'),
  ]);

  const mcps = [];
  const patchPath = path.join(HOME, '.dsh', 'profiles', 'desktop', 'cordis.patch.yml');
  try {
    if (fs.existsSync(patchPath)) {
      const text = fs.readFileSync(patchPath, 'utf8');
      const idx = text.indexOf('mcp-manager');
      if (idx !== -1) {
        const tail = text.slice(idx);
        const srvRe = /^\s{6}([a-zA-Z0-9_-]+):\s*$/gm;
        let m;
        while ((m = srvRe.exec(tail)) !== null) {
          mcps.push({ name: m[1], enabled: true, transport: 'stdio', target: 'DSH MCP', source: '~/.dsh/profiles/desktop/cordis.patch.yml' });
        }
      }
    }
  } catch {}

  return {
    configPaths: ['~/.dsh/profiles/desktop/package.json', '~/.dsh/skills', '~/.dsh/profiles/desktop/cordis.patch.yml'],
    plugins,
    skills,
    mcps,
  };
}

function inspectClaude() {
  const claudeJson = readJsonSafe(path.join(HOME, '.claude.json'));
  const plugins = Object.keys(claudeJson?.pluginUsage || {}).map((name) => ({
    name,
    enabled: true,
    source: '~/.claude.json',
  }));
  const skills = dedupeByName([
    ...listSkillDirs(path.join(HOME, '.claude', 'skills'), '~/.claude/skills'),
    ...Object.keys(claudeJson?.skillUsage || {}).map((name) => ({ name, source: '~/.claude.json', description: '已使用 Skill' })),
  ]);
  const mcps = extractMcpList(claudeJson?.mcpServers, '~/.claude.json');
  return {
    configPaths: ['~/.claude.json', '~/.claude/settings.json'],
    plugins,
    skills,
    mcps,
  };
}

function inspectGeminiCli() {
  const settings = readJsonSafe(path.join(HOME, '.gemini', 'settings.json'));
  const mcps = extractMcpList(settings?.mcpServers, '~/.gemini/settings.json');
  const skills = listSkillDirs(path.join(HOME, '.agents', 'skills'), '~/.agents/skills');
  return {
    configPaths: ['~/.gemini/settings.json', '~/.agents/skills'],
    plugins: [],
    skills,
    mcps,
  };
}

function inspectWorkBuddy() {
  const mcp = readJsonSafe(path.join(HOME, '.codebuddy', 'mcp.json'));
  const mcps = extractMcpList(mcp?.mcpServers, '~/.codebuddy/mcp.json');
  const skills = listSkillDirs(path.join(HOME, '.codebuddy', 'skills'), '~/.codebuddy/skills');
  return {
    configPaths: ['~/.codebuddy/mcp.json', '~/.codebuddy/skills'],
    plugins: [],
    skills,
    mcps,
  };
}

function inspectOpenCode() {
  const cfg = readJsonSafe(path.join(HOME, '.config', 'opencode', 'opencode.json'));
  const mcps = extractMcpList(cfg?.mcp, '~/.config/opencode/opencode.json');
  const plugins = Object.keys(cfg?.provider || {}).map((p) => ({
    name: `provider:${p}`,
    enabled: true,
    source: '~/.config/opencode/opencode.json',
  }));
  const skills = listSkillDirs(path.join(HOME, '.agents', 'skills'), '~/.agents/skills');
  return {
    configPaths: ['~/.config/opencode/opencode.json'],
    plugins,
    skills,
    mcps,
  };
}

function inspectDevin() {
  const plugins = [];
  const devinPluginsDir = path.join(HOME, '.config', 'devin', 'plugins');
  try {
    if (fs.existsSync(devinPluginsDir)) {
      for (const ent of fs.readdirSync(devinPluginsDir, { withFileTypes: true })) {
        if (!ent.name.startsWith('.') && ent.isDirectory()) {
          plugins.push({ name: ent.name, enabled: true, source: '~/.config/devin/plugins' });
        }
      }
    }
  } catch {}

  const skills = dedupeByName([
    ...listSkillDirs(path.join(HOME, '.config', 'devin', 'skills'), '~/.config/devin/skills'),
    ...listSkillDirs(path.join(HOME, '.agents', 'skills'), '~/.agents/skills'),
    ...listSkillDirs(path.join(HOME, '.claude', 'skills'), '~/.claude/skills'),
    { name: 'devin-cli', source: 'built-in', description: 'Look up Devin CLI documentation (skills, extensibility, models)' },
    { name: 'declarative-repo-setup', source: 'built-in', description: 'Generate and verify environment.yaml snapshot-setup blueprint' },
    { name: 'upload-secrets', source: 'built-in', description: 'Securely upload local secrets to Devin Cloud secrets manager' },
  ]);

  const devinCfg = readJsonSafe(path.join(HOME, '.config', 'devin', 'config.json'));
  const claudeJson = readJsonSafe(path.join(HOME, '.claude.json'));
  const mcps = dedupeByName([
    ...extractMcpList(devinCfg?.mcpServers || devinCfg?.mcp_servers, '~/.config/devin/config.json'),
    ...extractMcpList(claudeJson?.mcpServers, '~/.claude.json (inherited)'),
  ]);

  return {
    configPaths: ['~/.config/devin/config.json', '~/.agents/skills', '~/.claude.json'],
    plugins,
    skills,
    mcps,
  };
}

let cachedExt = null;
let cachedExtAt = 0;

export function getAllPlatformExtensions(force = false) {
  if (!force && cachedExt && Date.now() - cachedExtAt < 60_000) {
    return cachedExt;
  }
  const dshInfo = inspectDshAndOmlx();
  cachedExt = {
    updatedAt: new Date().toISOString(),
    engines: {
      'deepseek-apikey': dshInfo,
      'deepseek-account': dshInfo,
      antigravity: inspectAntigravity(),
      codex: inspectCodex(),
      kiro: inspectKiro(),
      omlx: dshInfo,
      claude: inspectClaude(),
      workbuddy: inspectWorkBuddy(),
      opencode: inspectOpenCode(),
      devin: inspectDevin(),
    },
  };
  cachedExtAt = Date.now();
  return cachedExt;
}
