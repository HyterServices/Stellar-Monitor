#!/usr/bin/env node
/**
 * Envia una notificacion de prueba para verificar la configuracion de los
 * webhooks de Discord (canal de cambios y canal de operacion).
 */
import { buildEmbed, sendDiscord, resolveWebhookUrl, WEBHOOK_CHANGES_ENV, WEBHOOK_LOGS_ENV, COLORS } from './lib/discord.mjs';

function buildTestEmbed(channelLabel) {
  return buildEmbed({
    title: 'Prueba de integracion de notificaciones',
    description: `La conexion entre GitHub Actions y Discord para **HyterServices/Stellar-Monitor** funciona correctamente. Este es un mensaje de prueba manual del canal **${channelLabel}**; no se enviaran notificaciones duplicadas por eventos reales.`,
    color: COLORS.brand,
    url: `https://github.com/${process.env.GITHUB_REPOSITORY || 'HyterServices/Stellar-Monitor'}/actions`,
    fields: [
      { name: 'Repositorio', value: `\`${process.env.GITHUB_REPOSITORY || 'HyterServices/Stellar-Monitor'}\``, inline: true },
      { name: 'Origen', value: 'Workflow manual `discord-test`', inline: true },
      { name: 'Canal', value: channelLabel, inline: true },
    ],
    footerText: 'HyterServices · Stellar-Monitor · Prueba de notificaciones',
  });
}

async function main() {
  const channels = [
    { label: 'cambios (PRs, merges, releases)', env: WEBHOOK_CHANGES_ENV },
    { label: 'operacion (CI, compilacion, seguridad)', env: WEBHOOK_LOGS_ENV },
  ];
  let sent = 0;
  for (const channel of channels) {
    const webhookUrl = resolveWebhookUrl(channel.env);
    if (!webhookUrl) {
      console.log(`Canal ${channel.label}: ${channel.env} no configurado; se omite.`);
      continue;
    }
    const res = await sendDiscord({ embed: buildTestEmbed(channel.label), webhookUrl });
    sent += 1;
    console.log(`Canal ${channel.label}: notificacion enviada (HTTP ${res.status}).`);
  }
  if (sent === 0) {
    throw new Error(`Ningun webhook configurado (${WEBHOOK_CHANGES_ENV} o ${WEBHOOK_LOGS_ENV}).`);
  }
}

main().catch((error) => {
  console.error(`Error enviando notificacion de prueba: ${error.message}`);
  process.exit(1);
});
