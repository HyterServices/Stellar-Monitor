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
    { name: 'Hallazgos', value: `Bloqueantes: **${result.counts.blocking}** · Cambios necesarios: **${result.counts.needsChanges}** · Revision humana: **${result.counts.review}** · Avisos: **${result.counts.warnings}**`, inline: false },
  ];
  if (result.ai?.status) {
    const aiLabel = { ok: 'completado', skipped_fork: 'omitido (fork)', skipped_bot: 'omitido (bot)', not_configured: 'no configurado', error: 'fallido' }[result.ai.status] || result.ai.status;
    fields.push({ name: 'Analisis IA', value: aiLabel, inline: true });
  }
  fields.push({ name: 'Ejecucion', value: `[Ver registro](${result.runUrl})`, inline: true });

  let title;
  let color;
  let description;
  if (result.verdict === 'APPROVED FOR MAINTAINER REVIEW') {
    title = `Listo para revision humana · PR #${pr.number}`;
    color = COLORS.success;
    description = `El Review Bot no encontro problemas deterministas en **${pr.title.slice(0, 180)}**. Esto **no es una aprobacion**: un mantenedor humano debe revisar y aprobar antes del merge.`;
  } else if (result.verdict === 'NEEDS CHANGES') {
    title = `Cambios necesarios · PR #${pr.number}`;
    color = COLORS.warning;
    description = `El Review Bot solicita cambios antes de continuar:\n${firstMessages(result.needsChanges)}`;
  } else if (result.verdict === 'BLOCKED') {
    title = `PR bloqueado · posible problema de seguridad · PR #${pr.number}`;
    color = COLORS.security;
    description = `Se detectaron problemas bloqueantes que requieren atencion inmediata:\n${firstMessages([...result.blocking])}`;
  } else {
    title = `Revision humana requerida · PR #${pr.number}`;
    color = COLORS.warning;
    description = `El Review Bot no puede aprobar automaticamente este PR; requiere revision humana:\n${firstMessages(result.review)}`;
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
