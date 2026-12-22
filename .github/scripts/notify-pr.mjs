#!/usr/bin/env node
/**
 * Notificaciones Discord para eventos de Pull Request (apertura, actualizacion,
 * revision solicitada, listo para revision, cierre/integracion).
 * Se ejecuta en pull_request_target sin checkout del codigo del PR.
 */
import { readEvent, requireEnv } from './lib/github.mjs';
import { buildEmbed, sendDiscord, COLORS, shortSha } from './lib/discord.mjs';

function excerpt(text, max = 350) {
  const clean = String(text || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\r/g, '').trim();
  if (!clean) return '_Sin descripcion_';
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function labelList(pr) {
  const names = (pr.labels || []).map((l) => l.name);
  return names.length ? names.map((n) => `\`${n}\``).join(', ') : 'Sin etiquetas (pendiente de triage)';
}

export function buildPrEmbed(event) {
  const pr = event.pull_request;
  const action = event.action;
  const repo = event.repository?.full_name || requireEnv('GITHUB_REPOSITORY');
  const isFork = Boolean(pr.head?.repo?.full_name && pr.base?.repo?.full_name && pr.head.repo.full_name !== pr.base.repo.full_name);
  const baseFields = [
    { name: 'Repositorio', value: `\`${repo}\``, inline: true },
    { name: 'PR', value: `[#${pr.number}](${pr.html_url})`, inline: true },
    { name: 'Autor', value: `[${pr.user?.login || 'desconocido'}](${pr.user?.html_url || 'https://github.com'})`, inline: true },
    { name: 'Rama', value: `\`${(pr.head?.label || pr.head?.ref || '?').slice(0, 100)}\` → \`${pr.base?.ref || 'main'}\``, inline: true },
    { name: 'Etiquetas', value: labelList(pr), inline: false },
  ];

  let title;
  let color;
  let description;
  let extraFields = [];

  if (action === 'opened') {
    title = `Nuevo PR #${pr.number}: ${pr.title}`;
    color = COLORS.brand;
    description = excerpt(pr.body, 500);
    if (pr.draft) description = `**Borrador (draft)**\n${description}`;
    extraFields = [
      { name: 'Origen', value: isFork ? `Fork (\`${pr.head.repo.full_name}\`)` : 'Rama del repositorio', inline: true },
    ];
    if (pr.requested_reviewers?.length) {
      extraFields.push({ name: 'Revisores solicitados', value: pr.requested_reviewers.map((r) => r.login).join(', '), inline: true });
    }
  } else if (action === 'reopened') {
    title = `PR #${pr.number} reabierto: ${pr.title}`;
    color = COLORS.brand;
    description = `El PR fue reabierto por **${pr.user?.login || 'desconocido'}**.`;
  } else if (action === 'synchronize') {
    title = `PR #${pr.number} actualizado: ${pr.title}`;
    color = COLORS.brand;
    description = `Se agregaron nuevos commits (\`${shortSha(pr.head?.sha)}\`) al PR de **${pr.user?.login || 'desconocido'}**. Se volveran a ejecutar las validaciones y la revision automatica.`;
  } else if (action === 'ready_for_review') {
    title = `PR #${pr.number} listo para revision: ${pr.title}`;
    color = COLORS.brand;
    description = `El PR de **${pr.user?.login || 'desconocido'}** salio de borrador y esta listo para revision.`;
  } else if (action === 'review_requested') {
    const reviewer = event.requested_reviewer?.login || event.requested_team?.name || 'revisor';
    title = `Revision solicitada en PR #${pr.number}: ${pr.title}`;
    color = COLORS.warning;
    description = `Se solicito revision a **${reviewer}** para el PR de **${pr.user?.login || 'desconocido'}**.`;
    extraFields = [{ name: 'Revisor solicitado', value: reviewer, inline: true }];
  } else if (action === 'closed' && pr.merged) {
    title = `PR #${pr.number} integrado en ${pr.base?.ref || 'main'}`;
    color = COLORS.success;
    description = `**${pr.title}** fue integrado por **${pr.merged_by?.login || 'un mantenedor'}** (commit \`${shortSha(pr.merge_commit_sha)}\`).`;
    extraFields = [
      { name: 'Commits', value: String(pr.commits ?? 'n/d'), inline: true },
      { name: 'Archivos', value: String(pr.changed_files ?? 'n/d'), inline: true },
      { name: 'Cambios', value: `+${pr.additions ?? '?'} / -${pr.deletions ?? '?'}`, inline: true },
    ];
  } else if (action === 'closed') {
    title = `PR #${pr.number} cerrado sin integrar`;
    color = COLORS.neutral;
    description = `**${pr.title}** fue cerrado sin fusionarse.`;
  } else {
    return null;
  }

  return buildEmbed({
    title,
    description,
    color,
    url: pr.html_url,
    fields: [...baseFields, ...extraFields],
    footerText: 'HyterServices · Stellar-Monitor · Aviso de Pull Request',
  });
}

async function main() {
  const event = readEvent();
  const embed = buildPrEmbed(event);
  if (!embed) {
    console.log(`Evento ${event.action} ignorado.`);
    return;
  }
  const result = await sendDiscord({ embed });
  console.log(`Notificacion Discord enviada (HTTP ${result.status}).`);
}

const isDirectRun = process.argv[1] && /notify-pr\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => {
    console.error(`Error enviando notificacion de PR a Discord: ${error.message}`);
    process.exit(1);
  });
}
