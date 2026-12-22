#!/usr/bin/env node
/**
 * Notifica a Discord el resultado de los workflows de CI y auditoria de seguridad.
 * Se ejecuta en workflow_run (sin codigo del PR) y lee el payload del evento.
 * Si CI · Build & Tests falla, inspecciona el registro del job fallido para
 * distinguir un error de compilacion y mostrar un extracto (GitHub enmascara
 * los secretos en los registros; el script no imprime el token).
 */
import { readEvent, repoContext, githubApi } from './lib/github.mjs';
import { buildEmbed, sendDiscord, resolveWebhookUrl, WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV, COLORS, shortSha } from './lib/discord.mjs';

const WATCHED = new Set(['CI · Build & Tests', 'Security · Audit']);
const ANSI_PATTERN = /\u001b\[[0-9;]*[A-Za-z]/g;
const COMPILE_ERROR_PATTERN = /COMPILATION ERROR|Compilation failure|Failed to execute goal org\.apache\.maven\.plugins:maven-compiler-plugin|error: (?:cannot find symbol|illegal start of(?: expression| type)|';' expected|class, interface, enum, or record expected)/i;
const COMPILE_LINE_PATTERN = /COMPILATION ERROR|Compilation failure|Failed to execute goal org\.apache\.maven\.plugins:maven-compiler-plugin|^\[ERROR\]\s+\S+\.java:\[\d+,\d+\]|^(?:\[ERROR\]\s+)?(?:error:|symbol:|location:|required:|found:)/i;

export function stripAnsi(text) {
  return String(text || '').replace(ANSI_PATTERN, '');
}

export function isCompilationFailureLog(logText) {
  return COMPILE_ERROR_PATTERN.test(stripAnsi(logText));
}

export function extractCompileErrorSnippet(logText, maxLines = 6) {
  const clean = stripAnsi(logText).replace(/\r/g, '');
  const lines = clean
    .split('\n')
    .map((line) => line.replace(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\s?/, '').trim());
  const picked = [];
  for (const line of lines) {
    if (!line) continue;
    if (COMPILE_LINE_PATTERN.test(line)) {
      const normalized = line.replace(/^\[ERROR\]\s*/, '');
      if (normalized && !picked.includes(normalized)) picked.push(normalized);
      if (picked.length >= maxLines) break;
    }
  }
  return picked.join('\n').slice(0, 950);
}

async function inspectCompileFailure(ctx, runId) {
  if (!runId || !ctx.token) return { compileError: false, job: '', snippet: '' };
  try {
    const jobs = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/actions/runs/${runId}/jobs?per_page=100`);
    const failed = (jobs?.jobs || []).filter((job) => job.conclusion === 'failure').slice(0, 3);
    for (const job of failed) {
      try {
        const logs = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/actions/jobs/${job.id}/logs`);
        if (typeof logs === 'string' && isCompilationFailureLog(logs)) {
          const snippet = extractCompileErrorSnippet(logs);
          if (snippet) return { compileError: true, job: job.name || '', snippet };
        }
      } catch {
        // Registro no disponible (por ejemplo, expirado): se mantiene el aviso generico.
      }
    }
  } catch {
    // No se pudieron listar los jobs: se mantiene el aviso generico.
  }
  return { compileError: false, job: '', snippet: '' };
}

async function resolvePrNumber(ctx, run) {
  const fromPayload = run.pull_requests?.[0]?.number;
  if (fromPayload) return fromPayload;
  if (run.event !== 'pull_request' || !run.head_branch) return null;
  try {
    const headOwner = run.head_repository?.owner?.login || ctx.owner;
    const prs = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls?state=all&head=${encodeURIComponent(`${headOwner}:${run.head_branch}`)}&per_page=5`);
    return Array.isArray(prs) && prs[0] ? prs[0].number : null;
  } catch {
    return null;
  }
}

export async function buildCiEmbed(ctx, event, { inspectLogs = true, compileFailure } = {}) {
  const run = event.workflow_run;
  if (!run || !WATCHED.has(run.name)) return null;

  // Evita avalancha de notificaciones de ejecuciones programadas exitosas.
  if (run.event === 'schedule' && run.conclusion === 'success') return null;

  const prNumber = await resolvePrNumber(ctx, run);
  const conclusion = run.conclusion || 'unknown';
  const isSuccess = conclusion === 'success';
  const isFailure = ['failure', 'timed_out', 'startup_failure'].includes(conclusion);
  const isSecurity = run.name === 'Security · Audit';
  const isBuild = run.name === 'CI · Build & Tests';
  const repo = `${ctx.owner}/${ctx.repo}`;
  const prUrl = prNumber ? `${ctx.serverUrl}/${repo}/pull/${prNumber}` : null;
  const branch = run.head_branch || 'desconocida';
  const shortName = isBuild ? 'Compilacion y pruebas (Maven)' : 'Auditoria de seguridad (OSV + secretos)';

  let compile = compileFailure;
  if (compile === undefined) {
    compile = isFailure && isBuild && inspectLogs && ctx.token
      ? await inspectCompileFailure(ctx, run.id)
      : { compileError: false, job: '', snippet: '' };
  }

  let title;
  let color;
  let description;
  if (isSuccess) {
    title = `Validaciones superadas: ${run.name}`;
    color = COLORS.success;
    description = prNumber
      ? `Las validaciones de **${shortName}** pasaron correctamente para el PR #${prNumber}.`
      : `Las validaciones de **${shortName}** pasaron correctamente en \`${branch}\` (\`${shortSha(run.head_sha)}\`).`;
  } else if (isFailure && isBuild && compile?.compileError) {
    title = `Error de compilacion: ${run.name}`;
    color = COLORS.failure;
    description = `La compilacion Maven fallo${prNumber ? ` en el PR #${prNumber}` : ''} (rama \`${branch}\`, commit \`${shortSha(run.head_sha)}\`). Revisa el extracto del error y el registro completo.`;
  } else if (isFailure) {
    title = isSecurity ? `Alerta de seguridad: ${run.name} fallo` : `Validaciones fallidas: ${run.name}`;
    color = isSecurity ? COLORS.security : COLORS.failure;
    const detail = isBuild
      ? 'La compilacion o las pruebas fallaron. Revisa el registro para localizar el error de compilacion o el test roto.'
      : 'La auditoria detecto secretos o dependencias vulnerables, o no pudo completarse. Revisa el registro.';
    description = `${detail}${prNumber ? `\nPR: #${prNumber}` : ''}\nRama: \`${branch}\` · Commit \`${shortSha(run.head_sha)}\``;
  } else {
    title = `Validaciones no completadas: ${run.name} (${conclusion})`;
    color = COLORS.warning;
    description = `La ejecucion de **${shortName}** termino con estado \`${conclusion}\` en la rama \`${branch}\`.`;
  }

  const fields = [
    { name: 'Workflow', value: run.name, inline: true },
    { name: 'Resultado', value: conclusion, inline: true },
    { name: 'Rama', value: `\`${branch}\``, inline: true },
    { name: 'Commit', value: `\`${shortSha(run.head_sha)}\``, inline: true },
  ];
  if (prNumber) fields.push({ name: 'Pull Request', value: `[#${prNumber}](${prUrl})`, inline: true });
  fields.push({ name: 'Ejecucion', value: `[Ver registro](${run.html_url})`, inline: true });
  if (run.actor?.login) fields.push({ name: 'Actor', value: run.actor.login, inline: true });
  fields.push({ name: 'Repositorio', value: `\`${repo}\``, inline: true });
  if (isFailure && compile?.compileError && compile.snippet) {
    const jobLabel = compile.job ? ` (${compile.job})` : '';
    fields.push({
      name: `Error de compilacion${jobLabel}`.slice(0, 256),
      value: `\`\`\`\n${String(compile.snippet).replace(/```/g, "'''")}\n\`\`\``,
      inline: false,
    });
  }

  return buildEmbed({
    title,
    description,
    color,
    url: prUrl || run.html_url,
    fields,
    footerText: 'HyterServices · Stellar-Monitor · Validaciones automaticas',
  });
}

async function main() {
  const event = readEvent();
  const ctx = repoContext(event);
  const embed = await buildCiEmbed(ctx, event);
  if (!embed) {
    console.log('Evento de workflow_run ignorado (workflow no vigilado o notificacion no requerida).');
    return;
  }
  // Las validaciones y errores de CI/seguridad van al canal de operacion (logs);
  // si ese canal no esta configurado, se usa el canal de cambios como respaldo.
  const webhookUrl = resolveWebhookUrl(WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV);
  const res = await sendDiscord({ embed, webhookUrl });
  console.log(`Notificacion de CI enviada (HTTP ${res.status}).`);
}

const isDirectRun = process.argv[1] && /notify-ci\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => {
    console.error(`Error enviando notificacion de CI a Discord: ${error.message}`);
    process.exit(1);
  });
}
