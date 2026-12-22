#!/usr/bin/env node
/**
 * Envia al canal de operacion (logs) un "changelog verificado" cuando un push a
 * main supera CI · Build & Tests: que cambio y que probar para confirmarlo.
 * Se ejecuta en workflow_run (sin codigo del PR) y resuelve el PR integrado por
 * la API. El contenido del PR se trata como no confiable: se limpia, se trunca y
 * se descarta si contiene patrones que parecen secretos.
 */
import { readEvent, repoContext, githubApi } from './lib/github.mjs';
import { buildEmbed, sendDiscord, resolveWebhookUrl, WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV, COLORS, shortSha } from './lib/discord.mjs';
import { scanTextForSecrets } from './pr-analysis.mjs';

const WATCHED = 'CI · Build & Tests';

function norm(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/** Convierte texto de un PR en prosa limpia: sin comentarios HTML, checkboxes ni marcadores. */
export function cleanMarkdown(text, max = 1500) {
  const out = String(text || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\r/g, '');
  const lines = [];
  for (const raw of out.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[-*]\s*\[[ xX]\]/.test(line)) continue;
    const heading = line.match(/^#{1,6}\s*(.*)$/);
    const content = (heading ? heading[1] : line).trim();
    if (!content) continue;
    lines.push(/^[-*]\s+/.test(content) ? `• ${content.replace(/^[-*]\s+/, '')}` : content);
  }
  const joined = lines.join('\n').trim();
  return joined.length > max ? `${joined.slice(0, max - 1)}…` : joined;
}

/** Extrae la seccion "## <heading>" de un cuerpo de PR (ignora acentos y mayusculas). */
export function extractSection(body, heading) {
  const target = norm(heading);
  const lines = String(body || '').split(/\r?\n/);
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/^(#{1,6})\s*(.*)$/);
    if (m && norm(m[2]).startsWith(target)) { start = i + 1; break; }
  }
  if (start === -1) return '';
  const out = [];
  for (let i = start; i < lines.length; i += 1) {
    if (/^#{1,6}\s/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join('\n').trim();
}

/** Categoria del changelog segun las etiquetas de clasificacion del PR. */
export function changelogCategory(labelNames) {
  const set = new Set((labelNames || []).map((l) => norm(typeof l === 'string' ? l : l.name)));
  if (set.has('breaking-change')) return { emoji: '💥', word: 'Cambio importante' };
  if (set.has('feature') || set.has('enhancement')) return { emoji: '✨', word: 'Nuevo' };
  if (set.has('fix') || set.has('bug-fixed') || set.has('hotfix') || set.has('bug')) return { emoji: '🛠️', word: 'Corregido' };
  if (set.has('performance') || set.has('optimization')) return { emoji: '⚡', word: 'Optimizado' };
  if (set.has('security') || set.has('vulnerability')) return { emoji: '🔒', word: 'Seguridad' };
  if (set.has('documentation')) return { emoji: '📚', word: 'Documentación' };
  if (set.has('tests')) return { emoji: '🧪', word: 'Pruebas' };
  if (set.has('refactor') || set.has('code-quality') || set.has('improvement')) return { emoji: '🧹', word: 'Mejora interna' };
  if (set.has('dependencies') || set.has('build') || set.has('ci/cd')) return { emoji: '🔧', word: 'Mantenimiento' };
  return { emoji: '📦', word: 'Integrado' };
}

/** Modulos afectados segun las rutas de los archivos del PR. */
export function detectModules(files) {
  const mods = new Set();
  for (const file of files || []) {
    const name = String(typeof file === 'string' ? file : file.filename || '');
    if (!name) continue;
    if (/^api\//.test(name)) mods.add('api');
    else if (/^proxy\//.test(name)) mods.add('proxy');
    else if (/^spigot\//.test(name)) mods.add('spigot');
    else if (/^\.github\//.test(name)) mods.add('automatización');
    else if (/^docs\//.test(name) || /\.(md|mdx|txt)$/i.test(name)) mods.add('documentación');
    else if (/pom\.xml$|\.jar$/.test(name)) mods.add('build');
  }
  return [...mods];
}

/** "Qué probar": pasos del propio PR + guia segun los modulos afectados. */
export function buildTestGuidance(modules, probarSection) {
  const parts = [];
  const clean = cleanMarkdown(probarSection, 850);
  if (clean) parts.push(clean);
  const pluginMods = (modules || []).filter((m) => ['api', 'proxy', 'spigot', 'build'].includes(m));
  const pluginNames = pluginMods.filter((m) => m !== 'build').map((m) => `stellar-${m}`);
  if (pluginMods.length) {
    const who = pluginNames.length ? pluginNames.join(', ') : 'los plugins afectados';
    parts.push(`Despliega ${who} en un entorno de pruebas (BungeeCord o Spigot con Redis activo) y comprueba la funcionalidad descrita arriba.`);
  } else {
    parts.push('Este cambio no modifica los plugins; no requiere despliegue. Revisa la documentación o la automatización según lo descrito.');
  }
  return parts.join('\n\n');
}

export function buildChangelogEmbed({ pr, files, repoName }) {
  const labels = (pr.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
  const cat = changelogCategory(labels);
  const modules = detectModules(files);
  const body = String(pr.body || '');
  const resumen = extractSection(body, 'Resumen');
  const probar = extractSection(body, 'Cómo se probó') || extractSection(body, 'Como se probo');

  let description = cleanMarkdown(resumen, 1500) || cleanMarkdown(pr.title, 300) || 'Cambio integrado en main.';
  let testText = buildTestGuidance(modules, probar);

  // El contenido del PR es no confiable: si parece contener secretos, no se publica.
  if (scanTextForSecrets(description).length > 0 || scanTextForSecrets(testText).length > 0) {
    description = '_El resumen del PR se omitió por contener patrones que parecen secretos. Revisa el PR directamente._';
    testText = '_Revisa el PR en GitHub: el contenido podría incluir patrones sensibles._';
  }

  const fields = [
    { name: 'Pull Request', value: `[#${pr.number}](${pr.html_url})`, inline: true },
    { name: 'Autor', value: pr.user?.login || 'desconocido', inline: true },
    { name: 'Integrado por', value: pr.merged_by?.login || 'mantenedor', inline: true },
    { name: 'Commit', value: `\`${shortSha(pr.merge_commit_sha)}\``, inline: true },
  ];
  if (labels.length) fields.push({ name: 'Etiquetas', value: labels.map((l) => `\`${l}\``).join(', ').slice(0, 1024), inline: true });
  if (modules.length) fields.push({ name: 'Módulos', value: modules.map((m) => `\`${m}\``).join(', ').slice(0, 1024), inline: true });
  fields.push({ name: '🧪 Qué probar', value: testText.slice(0, 1024), inline: false });

  return buildEmbed({
    title: `${cat.emoji} ${cat.word} · ${repoName}`,
    description,
    color: COLORS.success,
    url: pr.html_url,
    fields,
    footerText: 'HyterServices · Stellar-Monitor · Changelog verificado',
  });
}

async function resolveMergedPr(ctx, sha) {
  try {
    const pulls = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/commits/${sha}/pulls`);
    return (pulls || []).find((p) => p.merged_at) || null;
  } catch {
    return null;
  }
}

async function main() {
  const event = readEvent();
  const run = event.workflow_run;
  if (!run || run.name !== WATCHED) return;
  if (run.event !== 'push' || run.head_branch !== 'main') return;
  if (run.conclusion !== 'success') return;
  const sha = run.head_sha;
  if (!sha || /^0+$/.test(sha)) {
    console.log('Push sin commit; sin changelog.');
    return;
  }
  const ctx = repoContext(event);
  const prRef = await resolveMergedPr(ctx, sha);
  if (!prRef) {
    console.log('Push a main sin PR integrado asociado; sin changelog (Main Guard cubre ese caso).');
    return;
  }
  const pr = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${prRef.number}`);
  if (!pr || !pr.merged_at) {
    console.log(`La referencia #${prRef.number} no esta integrada; sin changelog.`);
    return;
  }
  let files = [];
  try {
    files = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${pr.number}/files?per_page=100`);
  } catch {
    files = [];
  }
  const embed = buildChangelogEmbed({ pr, files, repoName: ctx.repo });
  const webhookUrl = resolveWebhookUrl(WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV);
  const res = await sendDiscord({ embed, webhookUrl });
  console.log(`Changelog del PR #${pr.number} enviado a Discord (HTTP ${res.status}).`);
}

const isDirectRun = process.argv[1] && /notify-changelog\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => {
    console.error(`Error enviando el changelog a Discord: ${error.message}`);
    process.exit(1);
  });
}
