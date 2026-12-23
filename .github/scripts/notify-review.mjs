#!/usr/bin/env node
/**
 * Notifica a Discord el resultado del Review Bot leyendo review-result.json.
 * No reenvia secretos ni valores detectados: solo titulos, archivos y conteos.
 */
import fs from 'node:fs';
import { buildEmbed, sendDiscord, COLORS } from './lib/discord.mjs';

const file = process.env.REVIEW_RESULT_PATH || 'review-result.json';

function firstMessages(items, max = 4) {
  return (items || []).slice(0, max).map((item) => `• ${item.message}`).join('\n').slice(0, 1000);
}

export function buildReviewEmbed(result) {
  const pr = result.pr;
  const repoUrl = (process.env.GITHUB_SERVER_URL || 'https://github.com') + '/' + (process.env.GITHUB_REPOSITORY || '');
  const fields = [
    { name: 'PR', value: `[#${pr.number}](${pr.url})`, inline: true },
    { name: 'Autor', value: `${pr.author} (${pr.authorAssociation})${pr.isFork ? ' · fork' : ''}`, inline: true },
    { name: 'Cambios', value: `${pr.changedFiles} archivo(s)\n+${pr.additions} / -${pr.deletions}`, inline: true },
    { name: 'Etiquetas', value: pr.labels.length ? pr.labels.map((l) => `\`${l}\``).join(', ').slice(0, 1024) : 'Sin etiquetas', inline: false },
    { name: 'Hallazgos', value: `Bloqueantes: **${result.counts.blocking}** · Faltan cambios: **${result.counts.needsChanges}** · A revisar: **${result.counts.review}** · Avisos: **${result.counts.warnings}**`, inline: false },
  ];
  fields.push({ name: 'Ejecucion', value: `[Ver registro](${result.runUrl})`, inline: true });

  let title;
  let color;
  let description;
  if (result.verdict === 'Listo para revisión') {
    title = `Listo para revision · PR #${pr.number}`;
    color = COLORS.success;
    description = `El Review Bot no encontro problemas en **${pr.title.slice(0, 180)}**. Ojo: **no es una aprobacion** — la decide un mantenedor al revisarlo antes del merge.`;
  } else if (result.verdict === 'Faltan cambios') {
    title = `Faltan cambios · PR #${pr.number}`;
    color = COLORS.warning;
    description = `Hay que arreglar esto antes de continuar:\n${firstMessages(result.needsChanges)}`;
  } else if (result.verdict === 'Bloqueado') {
    title = `Bloqueado · posible problema de seguridad · PR #${pr.number}`;
    color = COLORS.security;
    description = `Se detectaron problemas graves que hay que resolver ya:\n${firstMessages([...result.blocking])}`;
  } else {
    title = `Revisar a mano · PR #${pr.number}`;
    color = COLORS.warning;
    description = `El bot no decide por este PR; hay puntos que un mantenedor debe mirar:\n${firstMessages(result.review)}`;
  }
  if (result.counts.securityFindings > 0) {
    fields.push({ name: '🚨 Seguridad', value: `Posible secreto detectado en el diff (${result.counts.securityFindings} coincidencia(s)). Valores ocultos; revisa el comentario del PR.`, inline: false });
  }
  return buildEmbed({
    title,
    description: description.slice(0, 4000),
    color,
    url: pr.url,
    fields,
    footerText: 'HyterServices · Stellar-Monitor · Review Bot',
  });
}

async function main() {
  if (!fs.existsSync(file)) {
    throw new Error(`No existe ${file}; el Review Bot no genero resultado.`);
  }
  const result = JSON.parse(fs.readFileSync(file, 'utf8'));
  const embed = buildReviewEmbed(result);
  const res = await sendDiscord({ embed });
  console.log(`Notificacion de revision enviada (HTTP ${res.status}).`);
}

const isDirectRun = process.argv[1] && /notify-review\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => {
    console.error(`Error enviando resultado del Review Bot a Discord: ${error.message}`);
    process.exit(1);
  });
}
