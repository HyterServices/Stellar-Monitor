#!/usr/bin/env node
/**
 * Notifica a Discord el resultado de los workflows de CI y auditoria de seguridad.
 * Se ejecuta en workflow_run (sin codigo del PR) y lee el payload del evento.
 */
import { readEvent, repoContext, githubApi } from './lib/github.mjs';
import { buildEmbed, sendDiscord, COLORS, shortSha } from './lib/discord.mjs';

const WATCHED = new Set(['CI · Build & Tests', 'Security · Audit']);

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

export async function buildCiEmbed(ctx, event) {
  const run = event.workflow_run;
  if (!run || !WATCHED.has(run.name)) return null;

  // Evita avalancha de notificaciones de ejecuciones programadas exitosas.
  if (run.event === 'schedule' && run.conclusion === 'success') return null;

  const prNumber = await resolvePrNumber(ctx, run);
  const conclusion = run.conclusion || 'unknown';
  const isSuccess = conclusion === 'success';
  const isFailure = ['failure', 'timed_out', 'startup_failure'].includes(conclusion);
  const isSecurity = run.name === 'Security · Audit';
  const repo = `${ctx.owner}/${ctx.repo}`;
  const prUrl = prNumber ? `${ctx.serverUrl}/${repo}/pull/${prNumber}` : null;
  const branch = run.head_branch || 'desconocida';
  const shortName = run.name === 'CI · Build & Tests' ? 'Compilacion y pruebas (Maven)' : 'Auditoria de seguridad (OSV + secretos)';

  let title;
  let color;
  let description;
  if (isSuccess) {
    title = `Validaciones superadas: ${run.name}`;
    color = COLORS.success;
    description = prNumber
      ? `Las validaciones de **${shortName}** pasaron correctamente para el PR #${prNumber}.`
      : `Las validaciones de **${shortName}** pasaron correctamente en \`${branch}\` (\`${shortSha(run.head_sha)}\`).`;
  } else if (isFailure) {
    title = isSecurity ? `Alerta de seguridad: ${run.name} fallo` : `Validaciones fallidas: ${run.name}`;
    color = isSecurity ? COLORS.security : COLORS.failure;
    const detail = run.name === 'CI · Build & Tests'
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
  const res = await sendDiscord({ embed });
  console.log(`Notificacion de CI enviada (HTTP ${res.status}).`);
}

const isDirectRun = process.argv[1] && /notify-ci\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => {
    console.error(`Error enviando notificacion de CI a Discord: ${error.message}`);
    process.exit(1);
  });
}
