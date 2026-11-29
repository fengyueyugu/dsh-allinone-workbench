#!/usr/bin/env node
/**
 * Personal Harness SSOT Synchronizer (Zero external dependencies)
 * Syncs ~/.harness/AGENTS.md and custom skills safely across:
 *   - ~/.agents/AGENTS.md & ~/.agents/skills/ (Canonical cross-agent root, auto-read by DSH & AionUi)
 *   - ~/.dsh/AGENTS.md (DeepSeek Harness user-global instructions)
 *   - ~/.codex/AGENTS.md (OpenAI Codex)
 *   - ~/.claude/CLAUDE.md (Claude Code)
 *   - ~/.kiro/steering/global-harness.md (AWS Kiro)
 *   - ~/.codebuddy/AGENTS.md (Tencent WorkBuddy / CodeBuddy)
 *   - ~/.gemini/GEMINI.md (Gemini / Antigravity - synchronized copy)
 *   - ~/.aionui/custom-skill-paths.json (AionUi custom skills registry)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOME = os.homedir();
const HARNESS_SOURCE_DIR = __dirname;
const HARNESS_LINK = path.join(HOME, '.harness');
const SSOT_AGENTS = path.join(HARNESS_SOURCE_DIR, 'AGENTS.md');
const SSOT_SKILLS_DIR = path.join(HARNESS_SOURCE_DIR, 'skills');
const CANONICAL_AGENTS_SKILLS = path.join(HOME, '.agents', 'skills');

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--check') || args.has('--dry-run');
const JSON_OUT = args.has('--json');

function ensureDir(dir) {
  if (!DRY_RUN) fs.mkdirSync(dir, { recursive: true });
}

function backupIfRegularNonEmpty(target) {
  if (!fs.existsSync(target)) return null;
  const st = fs.lstatSync(target);
  if (st.isSymbolicLink()) return null;
  if (st.isFile() && st.size === 0) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const bkDir = path.join(HOME, '.workbench-backups', 'harness-sync');
  ensureDir(bkDir);
  const safeName = target.replace(HOME, 'HOME').replace(/[/\\]/g, '__');
  const bkPath = path.join(bkDir, `${safeName}.${stamp}.bak`);
  if (!DRY_RUN) fs.copyFileSync(target, bkPath);
  return bkPath;
}

function ensureSymlink(targetPath, sourcePath) {
  const parent = path.dirname(targetPath);
  const status = { target: targetPath, source: sourcePath, mode: 'symlink', action: 'ok' };
  try {
    const st = fs.lstatSync(targetPath);
    if (st.isSymbolicLink()) {
      const current = fs.readlinkSync(targetPath);
      if (path.resolve(parent, current) === path.resolve(sourcePath)) {
        return status;
      }
      if (!DRY_RUN) fs.unlinkSync(targetPath);
      status.action = DRY_RUN ? 'needs_relink' : 'relinked';
    } else {
      const bk = backupIfRegularNonEmpty(targetPath);
      if (bk) status.backup = bk;
      if (!DRY_RUN) fs.rmSync(targetPath, { recursive: true, force: true });
      status.action = DRY_RUN ? 'needs_replace' : 'replaced_with_symlink';
    }
  } catch {
    status.action = DRY_RUN ? 'missing' : 'created';
  }
  if (!DRY_RUN) {
    ensureDir(parent);
    fs.symlinkSync(sourcePath, targetPath);
  }
  return status;
}

function ensureSyncedCopy(targetPath, sourcePath) {
  const status = { target: targetPath, source: sourcePath, mode: 'copy', action: 'ok' };
  const srcContent = fs.readFileSync(sourcePath, 'utf8');
  if (fs.existsSync(targetPath) && !fs.lstatSync(targetPath).isSymbolicLink()) {
    const cur = fs.readFileSync(targetPath, 'utf8');
    if (cur === srcContent) return status;
    const bk = backupIfRegularNonEmpty(targetPath);
    if (bk) status.backup = bk;
    status.action = DRY_RUN ? 'needs_update' : 'updated';
  } else {
    if (fs.existsSync(targetPath)) {
      if (!DRY_RUN) fs.unlinkSync(targetPath);
    }
    status.action = DRY_RUN ? 'missing' : 'created';
  }
  if (!DRY_RUN) {
    ensureDir(path.dirname(targetPath));
    fs.writeFileSync(targetPath, srcContent, 'utf8');
  }
  return status;
}

function syncAll() {
  const report = {
    timestamp: new Date().toISOString(),
    dryRun: DRY_RUN,
    ssotDir: HARNESS_SOURCE_DIR,
    harnessLink: null,
    rules: [],
    skills: [],
    allSkillsDiscovered: [],
  };

  // 1. Ensure ~/.harness -> workspace harness dir
  report.harnessLink = ensureSymlink(HARNESS_LINK, HARNESS_SOURCE_DIR);

  // 2. Sync AGENTS.md to all client global rule paths
  const symlinkRuleTargets = [
    path.join(HOME, '.agents', 'AGENTS.md'),
    path.join(HOME, '.dsh', 'AGENTS.md'),
    path.join(HOME, '.codex', 'AGENTS.md'),
    path.join(HOME, '.claude', 'CLAUDE.md'),
    path.join(HOME, '.kiro', 'steering', 'global-harness.md'),
    path.join(HOME, '.codebuddy', 'AGENTS.md'),
  ];
  for (const t of symlinkRuleTargets) {
    report.rules.push(ensureSymlink(t, SSOT_AGENTS));
  }
  // Keep ~/.gemini/GEMINI.md as a real file copy (some Gemini/Antigravity tools prefer regular files)
  report.rules.push(ensureSyncedCopy(path.join(HOME, '.gemini', 'GEMINI.md'), SSOT_AGENTS));

  // 3. Symlink each custom skill from harness/skills/* into ~/.agents/skills/
  ensureDir(CANONICAL_AGENTS_SKILLS);
  if (fs.existsSync(SSOT_SKILLS_DIR)) {
    for (const entry of fs.readdirSync(SSOT_SKILLS_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const src = path.join(SSOT_SKILLS_DIR, entry.name);
      if (!fs.existsSync(path.join(src, 'SKILL.md'))) continue;
      const dst = path.join(CANONICAL_AGENTS_SKILLS, entry.name);
      report.skills.push(ensureSymlink(dst, src));
    }
  }

  // Also ensure ~/.dsh/skills, ~/.codebuddy/skills, and ~/.aionui/skills stay synced
  const extraSkillRoots = [
    path.join(HOME, '.dsh', 'skills'),
    path.join(HOME, '.codebuddy', 'skills'),
  ];
  for (const root of extraSkillRoots) {
    ensureDir(root);
    if (fs.existsSync(SSOT_SKILLS_DIR)) {
      for (const entry of fs.readdirSync(SSOT_SKILLS_DIR, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const src = path.join(SSOT_SKILLS_DIR, entry.name);
        if (!fs.existsSync(path.join(src, 'SKILL.md'))) continue;
        report.skills.push(ensureSymlink(path.join(root, entry.name), src));
      }
    }
  }

  // Mirror ALL canonical skills in ~/.agents/skills/* into ~/.aionui/skills/* so AionUi sees the full shared library
  const aionSkillsDir = path.join(HOME, '.aionui', 'skills');
  if (fs.existsSync(path.join(HOME, '.aionui')) && fs.existsSync(CANONICAL_AGENTS_SKILLS)) {
    ensureDir(aionSkillsDir);
    for (const entry of fs.readdirSync(CANONICAL_AGENTS_SKILLS)) {
      const src = path.join(CANONICAL_AGENTS_SKILLS, entry);
      if (fs.existsSync(path.join(src, 'SKILL.md'))) {
        report.skills.push(ensureSymlink(path.join(aionSkillsDir, entry), src));
      }
    }
  }

  // 4. Inventory all discovered skills in ~/.agents/skills
  if (fs.existsSync(CANONICAL_AGENTS_SKILLS)) {
    for (const entry of fs.readdirSync(CANONICAL_AGENTS_SKILLS)) {
      const full = path.join(CANONICAL_AGENTS_SKILLS, entry);
      const skillMd = path.join(full, 'SKILL.md');
      if (fs.existsSync(skillMd)) {
        const text = fs.readFileSync(skillMd, 'utf8');
        const descMatch = text.match(/^description:\s*(.+)$/m);
        report.allSkillsDiscovered.push({
          name: entry,
          path: full,
          isSymlink: fs.lstatSync(full).isSymbolicLink(),
          description: descMatch ? descMatch[1].replace(/^["']|["']$/g, '').trim() : '',
        });
      }
    }
  }

  return report;
}

const result = syncAll();
if (JSON_OUT) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`[Harness Sync] ${DRY_RUN ? 'CHECK' : 'APPLIED'} @ ${result.timestamp}`);
  console.log(`  ~/.harness -> ${result.harnessLink.action}`);
  console.log(`  Rules synced (${result.rules.length}):`);
  for (const r of result.rules) {
    console.log(`    - [${r.action.padEnd(20)}] ${r.target}`);
  }
  console.log(`  Custom skills linked (${result.skills.length}), Total skills in ~/.agents/skills: ${result.allSkillsDiscovered.length}`);
}
