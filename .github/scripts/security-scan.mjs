#!/usr/bin/env node
/**
 * Auditoria de seguridad sin dependencias externas:
 *  1) Escaneo de secretos en archivos de texto del repositorio.
 *  2) Escaneo de vulnerabilidades conocidas en dependencias Maven (OSV API).
 *
 * Uso: node security-scan.mjs <directorio_objetivo>
 * Entrada: MAVEN_DEPS_FILE (salida de `mvn dependency:list -DincludeScope=runtime`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { scanTextForSecrets } from './pr-analysis.mjs';

const SKIP_DIRS = new Set(['.git', 'target', 'node_modules', '.idea', 'build', 'out', '.mvn']);
const BINARY_EXT = /\.(?:jar|class|zip|gz|tgz|tar|png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|eot|mp[34]|wav|ogg|so|dll|exe|bin|dat)$/i;
const MAX_SCAN_BYTES = 512 * 1024;
const SELF_REL = '.github/scripts/security-scan.mjs';
const OSV_URL = 'https://api.osv.dev/v1/query';
const ALLOWED_SCOPES = new Set(['compile', 'runtime']);

function walk(dir, root, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, root, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function scanSecrets(target) {
  const files = walk(target, target);
  const findings = [];
  let scanned = 0;
  for (const full of files) {
    const rel = path.relative(target, full).replace(/\\/g, '/');
    if (rel === SELF_REL) continue;
    if (BINARY_EXT.test(rel)) continue;
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size > MAX_SCAN_BYTES) continue;
    let content;
    try {
      content = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    if (content.includes('\u0000')) continue;
    scanned += 1;
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const hits = scanTextForSecrets(lines[i]);
      for (const hit of hits) {
        findings.push({ file: rel, line: i + 1, id: hit.id, title: hit.title });
      }
    }
  }
  // Deduplicar por archivo/linea/patron.
  const seen = new Set();
  const unique = findings.filter((f) => {
    const key = `${f.file}:${f.line}:${f.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { scannedFiles: scanned, findings: unique };
}

export function parseMavenDeps(text) {
  const deps = new Map();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/^\[INFO\]\s*/, '').trim();
    const match = line.match(/^([\w.\-]+):([\w.\-]+):([\w.\-]+):([^:\s]+):([a-zA-Z]+)/);
    if (!match) continue;
    const [, groupId, artifactId, type, version, scope] = match;
    if (type !== 'jar') continue;
    if (!ALLOWED_SCOPES.has(scope)) continue;
    if (version === 'unknown') continue;
    const key = `${groupId}:${artifactId}@${version}`;
    deps.set(key, { groupId, artifactId, version, scope });
  }
  return [...deps.values()];
}

async function queryOsv(dep) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(OSV_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: dep.version,
        package: { ecosystem: 'Maven', name: `${dep.groupId}:${dep.artifactId}` },
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`OSV respondio HTTP ${res.status}`);
    }
    const data = await res.json();
    const vulns = (data.vulns || []).map((v) => ({
      id: v.id,
      summary: v.summary || (v.aliases && v.aliases.length ? `Alias: ${v.aliases.join(', ')}` : 'Sin resumen'),
      aliases: v.aliases || [],
      severity: (v.severity || []).map((s) => s.score).slice(0, 1),
    }));
    return { dep: `${dep.groupId}:${dep.artifactId}@${dep.version}`, vulns };
  } finally {
    clearTimeout(timer);
  }
}

async function scanDependencies(depsFile) {
  if (!depsFile || !fs.existsSync(depsFile)) {
    throw new Error('No se encontro MAVEN_DEPS_FILE con la lista de dependencias Maven.');
  }
  const deps = parseMavenDeps(fs.readFileSync(depsFile, 'utf8'));
  if (deps.length === 0) {
    throw new Error('La lista de dependencias Maven esta vacia o no se pudo parsear.');
  }
  const results = [];
  for (const dep of deps) {
    results.push(await queryOsv(dep));
  }
  const vulnerable = results.filter((r) => r.vulns.length > 0);
  return { dependenciesChecked: deps.length, dependencies: results.map((r) => `${r.dep} (${r.vulns.length})`), vulnerable };
}

async function main() {
  const target = process.argv[2] || process.cwd();
  const secrets = scanSecrets(target);
  const deps = await scanDependencies(process.env.MAVEN_DEPS_FILE);
  const report = {
    generatedAt: new Date().toISOString(),
    target: path.basename(path.resolve(target)),
    secrets,
    dependencies: deps,
    ok: secrets.findings.length === 0 && deps.vulnerable.length === 0,
  };
  const out = process.env.SECURITY_REPORT_PATH || 'security-report.json';
  fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  const summary = [];
  summary.push('## Auditoria de seguridad');
  summary.push('');
  summary.push(`- Archivos de texto escaneados en busca de secretos: **${secrets.scannedFiles}**`);
  summary.push(`- Hallazgos de secretos: **${secrets.findings.length}**`);
  summary.push(`- Dependencias Maven (compile/runtime) verificadas contra OSV: **${deps.dependenciesChecked}**`);
  summary.push(`- Dependencias con vulnerabilidades conocidas: **${deps.vulnerable.length}**`);
  summary.push('');
  if (secrets.findings.length > 0) {
    summary.push('### Posibles secretos detectados');
    for (const f of secrets.findings.slice(0, 50)) {
      summary.push(`- \`${f.file}:${f.line}\` — ${f.title} (valor oculto)`);
    }
    summary.push('');
  }
  if (deps.vulnerable.length > 0) {
    summary.push('### Dependencias vulnerables');
    for (const v of deps.vulnerable) {
      for (const vuln of v.vulns) {
        summary.push(`- \`${v.dep}\` — ${vuln.id}: ${vuln.summary}`);
      }
    }
    summary.push('');
  }
  if (report.ok) {
    summary.push('Sin secretos detectados ni vulnerabilidades conocidas en las dependencias analizadas.');
  }
  const markdown = summary.join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`, 'utf8');
  }
  console.log(markdown);
  process.exit(report.ok ? 0 : 1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain || process.env.SECURITY_SCAN_FORCE_MAIN === '1') {
  main().catch((error) => {
    console.error(`Auditoria de seguridad: error -> ${error.message}`);
    process.exit(2);
  });
}
