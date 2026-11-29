#!/usr/bin/env node
// Resolve a tracked BOSUN_DEPENDENCIES.json against this machine's private local drawer.
// Read-only unless --write-receipt is explicit. Never installs or changes a dependency.

import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { arch, homedir, hostname } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DECLARATION_FILE = 'BOSUN_DEPENDENCIES.json';
const RECEIPT_FILE = join('dependencies', 'latest.json');
const PROBE_TIMEOUT_MS = 5000;
const HOOK_TIMEOUT_MS = 8000;
const HOOK_DETAIL_LIMIT = 4;

function usage() {
  return `Usage: node scripts/bosun-dependencies.mjs [--project <path>] [--json] [--write-receipt] [--hook]

Exit 0: declared requirements satisfied
Exit 1: one or more requirements missing or incompatible
Exit 2: undeclared, malformed, could not check, or receipt could not be written`;
}

function parseArgs(argv) {
  const parsed = {
    project: process.env.BOSUN_PROJECT_DIR || process.env.CLAUDE_PROJECT_DIR || process.cwd(),
    json: false,
    writeReceipt: false,
    hook: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') parsed.json = true;
    else if (arg === '--write-receipt') parsed.writeReceipt = true;
    else if (arg === '--hook') parsed.hook = true;
    else if (arg === '--project' && argv[i + 1]) parsed.project = argv[++i];
    else if (arg.startsWith('--project=')) parsed.project = arg.slice('--project='.length);
    else if (arg === '--help' || arg === '-h') parsed.help = true;
    else throw new Error(`unknown or incomplete argument: ${arg}`);
  }
  parsed.project = resolve(parsed.project);
  return parsed;
}

function deriveKey(projectRoot) {
  return process.env.BOSUN_LOCAL_KEY || basename(projectRoot);
}

function envVarName(key) {
  return `BOSUN_LOCAL_${key.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;
}

function isDirectory(path) {
  try { return statSync(path).isDirectory(); } catch { return false; }
}

function resolveDrawer(projectRoot) {
  const key = deriveKey(projectRoot);
  const override = process.env[envVarName(key)];
  if (override) {
    const path = resolve(override);
    return { key, path, via: 'env', exists: isDirectory(path) };
  }
  const parent = dirname(projectRoot);
  const leaf = basename(projectRoot);
  for (const candidate of [join(parent, `${leaf}-local`), join(parent, `${leaf} local`)]) {
    if (isDirectory(candidate)) return { key, path: candidate, via: 'legacy-sibling', exists: true };
  }
  const path = join(homedir(), '.bosun', 'local', key);
  return { key, path, via: 'home', exists: isDirectory(path) };
}

function enclosingRepo(start) {
  let current = resolve(start);
  for (;;) {
    if (existsSync(join(current, '.git'))) return current;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function readMachineFacts(drawer) {
  const path = join(drawer.path, 'machine.json');
  if (!existsSync(path)) return { facts: null, path, error: null };
  try {
    return { facts: JSON.parse(readFileSync(path, 'utf8')), path, error: null };
  } catch (error) {
    return { facts: null, path, error: `machine.json could not be parsed: ${error.message}` };
  }
}

function inside(root, candidate) {
  const rel = relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function parseConstraint(constraint) {
  const terms = String(constraint).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) throw new Error('constraint is empty');
  return terms.map((term) => {
    const match = /^(>=|<=|>|<|==|=)?(\d+(?:\.\d+){0,3})$/.exec(term);
    if (!match) throw new Error(`unsupported constraint term '${term}'`);
    return { operator: match[1] || '=', version: match[2].split('.').map(Number) };
  });
}

function compareVersion(left, right) {
  const width = Math.max(left.length, right.length);
  for (let i = 0; i < width; i += 1) {
    const delta = (left[i] || 0) - (right[i] || 0);
    if (delta) return Math.sign(delta);
  }
  return 0;
}

function satisfies(version, terms) {
  return terms.every(({ operator, version: expected }) => {
    const comparison = compareVersion(version, expected);
    if (operator === '>') return comparison > 0;
    if (operator === '>=') return comparison >= 0;
    if (operator === '<') return comparison < 0;
    if (operator === '<=') return comparison <= 0;
    return comparison === 0;
  });
}

function validateDeclaration(projectRoot, declaration) {
  const errors = [];
  if (declaration?.bosunDependencyDeclaration !== 1) errors.push('bosunDependencyDeclaration must equal 1');
  if (!['declared', 'none'].includes(declaration?.state)) errors.push("state must be 'declared' or 'none'");
  if (typeof declaration?.project !== 'string' || !declaration.project.trim()) errors.push('project must be a non-empty string');
  if (!Array.isArray(declaration?.manifests)) errors.push('manifests must be an array');
  if (!Array.isArray(declaration?.requirements)) errors.push('requirements must be an array');
  if (errors.length) return errors;

  if (declaration.state === 'declared' && declaration.requirements.length === 0) {
    errors.push("state 'declared' requires at least one requirement; use state 'none' for an explicit empty declaration");
  }
  if (declaration.state === 'none' && declaration.requirements.length !== 0) {
    errors.push("state 'none' requires an empty requirements array");
  }

  for (const [index, manifest] of declaration.manifests.entries()) {
    if (!manifest || typeof manifest.path !== 'string' || !manifest.path.trim()) {
      errors.push(`manifests[${index}].path must be a non-empty string`);
      continue;
    }
    if (typeof manifest.why !== 'string' || !manifest.why.trim()) errors.push(`manifests[${index}].why must be a non-empty string`);
    const target = resolve(projectRoot, manifest.path);
    if (!inside(projectRoot, target)) errors.push(`manifest '${manifest.path}' escapes the project root`);
    else if (!existsSync(target)) errors.push(`manifest '${manifest.path}' does not exist`);
  }

  const ids = new Set();
  for (const [index, requirement] of declaration.requirements.entries()) {
    const at = `requirements[${index}]`;
    if (!requirement || typeof requirement !== 'object') { errors.push(`${at} must be an object`); continue; }
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(requirement.id || '')) errors.push(`${at}.id must be a stable lowercase identifier`);
    else if (ids.has(requirement.id)) errors.push(`duplicate requirement id '${requirement.id}'`);
    else ids.add(requirement.id);
    if (typeof requirement.workflow !== 'string' || !requirement.workflow.trim()) errors.push(`${at}.workflow must be a non-empty string`);
    if (typeof requirement.why !== 'string' || !requirement.why.trim()) errors.push(`${at}.why must be a non-empty string`);
    if ('probe' in requirement) errors.push(`${at}.probe is unsupported; choose a closed requirement kind instead`);

    if (requirement.kind === 'runtime') {
      if (typeof requirement.role !== 'string' || !requirement.role.trim()) errors.push(`${at}.role must be a non-empty string`);
      try { parseConstraint(requirement.constraint); } catch (error) { errors.push(`${at}.constraint: ${error.message}`); }
    } else if (requirement.kind === 'python-module') {
      if (typeof requirement.runtimeRole !== 'string' || !requirement.runtimeRole.trim()) errors.push(`${at}.runtimeRole must be a non-empty string`);
      if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(requirement.module || '')) errors.push(`${at}.module is not a safe Python module name`);
    } else if (requirement.kind === 'node-module') {
      if (typeof requirement.runtimeRole !== 'string' || !requirement.runtimeRole.trim()) errors.push(`${at}.runtimeRole must be a non-empty string`);
      if (!/^(?:node:[A-Za-z0-9_./-]+|@[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+|[A-Za-z0-9_.-]+)$/.test(requirement.module || '')) {
        errors.push(`${at}.module is not a safe Node module name`);
      }
    } else {
      errors.push(`${at}.kind must be runtime, python-module, or node-module`);
    }
  }
  return errors;
}

function executable(path) {
  try { accessSync(path, constants.X_OK); return realpathSync(path); } catch { return null; }
}

function resolveCommand(command) {
  if (typeof command !== 'string' || !command.trim()) return null;
  if (isAbsolute(command)) return executable(command);
  if (command.includes('/') || command.includes('\\')) return null;
  const extensions = process.platform === 'win32'
    ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
    : [''];
  for (const directory of (process.env.PATH || '').split(delimiter).filter(Boolean)) {
    for (const extension of [...extensions, '']) {
      const found = executable(join(directory, command + extension));
      if (found) return found;
    }
  }
  return null;
}

function runProbe(provider, args, timeout = PROBE_TIMEOUT_MS) {
  return spawnSync(provider, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024,
    timeout,
    windowsHide: true,
    shell: false,
  });
}

function providerFor(requirement, commands) {
  const role = requirement.kind === 'runtime' ? requirement.role : requirement.runtimeRole;
  const binding = commands?.[role];
  return { role, binding, path: resolveCommand(binding) };
}

function checkRequirement(requirement, commands, deadline = Number.POSITIVE_INFINITY) {
  const provider = providerFor(requirement, commands);
  const base = { id: requirement.id, kind: requirement.kind, role: provider.role };
  if (!provider.binding) return { ...base, outcome: 'missing', detail: `machine.json does not declare command role '${provider.role}'` };
  if (!provider.path) return { ...base, outcome: 'missing', detail: `command role '${provider.role}' does not resolve to an executable` };
  const withProvider = { ...base, provider: provider.path };
  const remaining = Math.min(PROBE_TIMEOUT_MS, deadline - Date.now());
  if (remaining <= 0) {
    return { ...withProvider, outcome: 'could-not-check', detail: `hook-wide ${HOOK_TIMEOUT_MS} ms probe budget exhausted` };
  }

  if (requirement.kind === 'runtime') {
    const result = runProbe(provider.path, ['--version'], remaining);
    if (result.error || result.status !== 0) {
      return { ...withProvider, outcome: 'could-not-check', detail: result.error ? `version probe could not run: ${result.error.code || result.error.message}` : `version probe exited ${result.status}` };
    }
    const observed = `${result.stdout || ''}\n${result.stderr || ''}`.match(/\d+(?:\.\d+){1,3}/)?.[0];
    if (!observed) return { ...withProvider, outcome: 'could-not-check', detail: 'version probe returned no recognizable numeric version' };
    const terms = parseConstraint(requirement.constraint);
    const outcome = satisfies(observed.split('.').map(Number), terms) ? 'satisfied' : 'incompatible';
    return { ...withProvider, outcome, observedVersion: observed, constraint: requirement.constraint };
  }

  const args = requirement.kind === 'python-module'
    ? ['-c', `import ${requirement.module}`]
    : ['--input-type=module', '--eval', `await import(${JSON.stringify(requirement.module)})`];
  const result = runProbe(provider.path, args, remaining);
  if (result.error) return { ...withProvider, outcome: 'could-not-check', module: requirement.module, detail: `module probe could not run: ${result.error.code || result.error.message}` };
  if (result.status === 0) return { ...withProvider, outcome: 'satisfied', module: requirement.module };
  const output = `${result.stderr || ''}\n${result.stdout || ''}`;
  const escapedModule = requirement.module.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const absent = requirement.kind === 'python-module'
    ? new RegExp(`No module named ["']${escapedModule}(?:[."'])`).test(output)
    : new RegExp(`Cannot find (?:package|module) ["']${escapedModule}["']`).test(output);
  return {
    ...withProvider,
    outcome: absent ? 'missing' : 'could-not-check',
    module: requirement.module,
    detail: absent ? 'module import reported not found' : `module probe exited ${result.status}`,
  };
}

function summarize(requirements) {
  const summary = { satisfied: 0, missing: 0, incompatible: 0, 'could-not-check': 0 };
  for (const result of requirements) summary[result.outcome] += 1;
  return summary;
}

function overallStatus(summary) {
  if (summary['could-not-check']) return 'could-not-check';
  if (summary.missing) return 'missing';
  if (summary.incompatible) return 'incompatible';
  return 'satisfied';
}

function baseReport(projectRoot, drawer, observedAt, declarationPath, declarationHash) {
  return {
    bosunDependencyReceipt: 1,
    observedAt,
    project: { root: projectRoot, key: basename(projectRoot) },
    machine: { host: hostname(), platform: process.platform, arch: arch() },
    declaration: { path: declarationPath, sha256: declarationHash },
    drawer: { path: drawer.path, via: drawer.via },
  };
}

function writeReceipt(drawer, report) {
  const repo = enclosingRepo(drawer.path);
  if (repo) throw new Error(`refusing to write a machine-local receipt inside repository '${repo}'`);
  const target = join(drawer.path, RECEIPT_FILE);
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  const temporary = `${target}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  renameSync(temporary, target);
  try { chmodSync(target, 0o600); } catch { /* Windows may not realize POSIX modes. */ }
  return target;
}

function humanReport(report) {
  const lines = [`Bosun dependencies — ${report.status}`, `Project: ${report.project.root}`, `Declaration: ${report.declaration.path}`];
  if (report.detail) lines.push(`Detail: ${report.detail}`);
  for (const requirement of report.requirements || []) {
    const provider = requirement.provider ? ` · ${requirement.provider}` : '';
    const version = requirement.observedVersion ? ` · ${requirement.observedVersion}` : '';
    lines.push(`  ${requirement.outcome.toUpperCase()}  ${requirement.id}${provider}${version}${requirement.detail ? ` — ${requirement.detail}` : ''}`);
  }
  if (report.receiptWrite?.outcome === 'written') lines.push(`Receipt: ${report.receiptWrite.path}`);
  if (report.receiptWrite?.outcome === 'could-not-write') lines.push(`Receipt: COULD NOT WRITE — ${report.receiptWrite.detail}`);
  return `${lines.join('\n')}\n`;
}

function exitCode(report) {
  if (report.receiptWrite?.outcome === 'could-not-write') return 2;
  if (report.status === 'satisfied') return 0;
  if (report.status === 'missing' || report.status === 'incompatible') return 1;
  return 2;
}

export function inspectProject(projectRoot, observedAt = new Date().toISOString(), options = {}) {
  const root = resolve(projectRoot);
  const declarationPath = join(root, DECLARATION_FILE);
  const drawer = resolveDrawer(root);
  if (!existsSync(declarationPath)) {
    return {
      ...baseReport(root, drawer, observedAt, declarationPath, null),
      project: { root, key: drawer.key },
      coverage: 'undeclared',
      status: 'undeclared',
      summary: summarize([]),
      requirements: [],
      detail: `${DECLARATION_FILE} is absent`,
    };
  }

  const source = readFileSync(declarationPath, 'utf8');
  const declarationHash = createHash('sha256').update(source).digest('hex');
  let declaration;
  try { declaration = JSON.parse(source); }
  catch (error) {
    return {
      ...baseReport(root, drawer, observedAt, declarationPath, declarationHash),
      project: { root, key: drawer.key },
      coverage: 'declared-invalid',
      status: 'could-not-check',
      summary: summarize([]),
      requirements: [],
      detail: `declaration could not be parsed: ${error.message}`,
    };
  }

  if (declaration.state === 'example-only') {
    return {
      ...baseReport(root, drawer, observedAt, declarationPath, declarationHash),
      project: { root, key: drawer.key },
      coverage: 'undeclared',
      status: 'undeclared',
      summary: summarize([]),
      requirements: [],
      detail: "declaration state is 'example-only'; no readiness claim was made",
    };
  }

  const errors = validateDeclaration(root, declaration);
  if (errors.length) {
    return {
      ...baseReport(root, drawer, observedAt, declarationPath, declarationHash),
      project: { root, key: drawer.key, declaredName: declaration.project },
      coverage: 'declared-invalid',
      status: 'could-not-check',
      summary: summarize([]),
      requirements: [],
      detail: errors.join('; '),
    };
  }

  if (declaration.state === 'none') {
    return {
      ...baseReport(root, drawer, observedAt, declarationPath, declarationHash),
      project: { root, key: drawer.key, declaredName: declaration.project },
      coverage: 'declared-none',
      status: 'satisfied',
      summary: summarize([]),
      requirements: [],
    };
  }

  const machine = readMachineFacts(drawer);
  if (machine.error) {
    return {
      ...baseReport(root, drawer, observedAt, declarationPath, declarationHash),
      project: { root, key: drawer.key, declaredName: declaration.project },
      coverage: 'declared',
      status: 'could-not-check',
      summary: summarize([]),
      requirements: [],
      detail: machine.error,
    };
  }
  const deadline = options.deadline ?? Number.POSITIVE_INFINITY;
  const requirements = declaration.requirements.map((requirement) => checkRequirement(requirement, machine.facts?.commands, deadline));
  const summary = summarize(requirements);
  return {
    ...baseReport(root, drawer, observedAt, declarationPath, declarationHash),
    project: { root, key: drawer.key, declaredName: declaration.project },
    coverage: 'declared',
    status: overallStatus(summary),
    summary,
    requirements,
    detail: machine.facts ? undefined : 'machine.json is absent; no command roles are declared',
  };
}

function hookMessage(report) {
  if (report.coverage === 'undeclared' || report.coverage === 'declared-none' || report.status === 'satisfied') return null;
  const summary = ['missing', 'incompatible', 'could-not-check']
    .filter((key) => report.summary?.[key])
    .map((key) => `${key}=${report.summary[key]}`)
    .join(', ');
  const details = (report.requirements || [])
    .filter((item) => item.outcome !== 'satisfied')
    .slice(0, HOOK_DETAIL_LIMIT)
    .map((item) => `${item.id}:${item.outcome}`);
  const omitted = Math.max(0, (report.requirements || []).filter((item) => item.outcome !== 'satisfied').length - details.length);
  const finding = details.length ? details.join(', ') + (omitted ? `, +${omitted} more` : '') : String(report.detail || report.status).slice(0, 240);
  return {
    systemMessage:
      `Bosun dependencies (${report.coverage}/${report.status}${summary ? `; ${summary}` : ''}): ${finding}. ` +
      'Observation only; nothing was installed or changed. Run `node scripts/bosun-dependencies.mjs` for the full report.',
  };
}

function main() {
  let options;
  try { options = parseArgs(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${error.message}\n${usage()}\n`); process.exitCode = 2; return; }
  if (options.help) { process.stdout.write(`${usage()}\n`); return; }

  if (options.hook && options.writeReceipt) {
    process.stdout.write(`${JSON.stringify({ systemMessage: 'Bosun dependencies: --hook is read-only and ignored --write-receipt; no receipt was written.' })}\n`);
    process.exitCode = 0;
    return;
  }
  const report = inspectProject(
    options.project,
    new Date().toISOString(),
    options.hook ? { deadline: Date.now() + HOOK_TIMEOUT_MS } : {},
  );
  if (options.hook) {
    const message = hookMessage(report);
    if (message) process.stdout.write(`${JSON.stringify(message)}\n`);
    process.exitCode = 0;
    return;
  }
  if (options.writeReceipt) {
    try {
      report.receiptWrite = { outcome: 'written', path: writeReceipt(resolveDrawer(options.project), report) };
    } catch (error) {
      report.receiptWrite = { outcome: 'could-not-write', detail: error.message };
    }
  }
  process.stdout.write(options.json ? `${JSON.stringify(report, null, 2)}\n` : humanReport(report));
  process.exitCode = exitCode(report);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main();
