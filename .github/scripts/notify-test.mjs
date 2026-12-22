#!/usr/bin/env node
/**
 * Envia una notificacion de prueba para verificar la configuracion de DISCORD_WEBHOOK_URL.
 */
import { buildEmbed, sendDiscord, COLORS } from './lib/discord.mjs';

async function main() {
  const embed = buildEmbed({
    title: 'Prueba de integracion de notificaciones',
    description: 'La conexion entre GitHub Actions y Discord para **HyterServices/Stellar-Monitor** funciona correctamente. Este es un mensaje de prueba manual; no se enviaran notificaciones duplicadas por eventos reales.',
    color: COLORS.brand,
    url: `https://github.com/${process.env.GITHUB_REPOSITORY || 'HyterServices/Stellar-Monitor'}/actions`,
    fields: [
      { name: 'Repositorio', value: `\`${process.env.GITHUB_REPOSITORY || 'HyterServices/Stellar-Monitor'}\``, inline: true },
      { name: 'Origen', value: 'Workflow manual `discord-test`', inline: true },
      { name: 'Secreto', value: '`DISCORD_WEBHOOK_URL` configurado', inline: true },
    ],
    footerText: 'HyterServices · Stellar-Monitor · Prueba de notificaciones',
  });
  const res = await sendDiscord({ embed });
  console.log(`Notificacion de prueba enviada (HTTP ${res.status}).`);
}

main().catch((error) => {
  console.error(`Error enviando notificacion de prueba: ${error.message}`);
  process.exit(1);
});
