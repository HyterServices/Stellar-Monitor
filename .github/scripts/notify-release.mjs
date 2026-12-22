#!/usr/bin/env node
/**
 * Envia la notificacion de una nueva release a Discord leyendo release-result.json.
 */
import fs from 'node:fs';
import { buildEmbed, sendDiscord, COLORS } from './lib/discord.mjs';

async function main() {
  const file = process.env.RELEASE_RESULT_PATH || 'release-result.json';
  if (!fs.existsSync(file)) throw new Error(`No existe ${file}.`);
  const release = JSON.parse(fs.readFileSync(file, 'utf8'));
  const repo = process.env.GITHUB_REPOSITORY || 'HyterServices/Stellar-Monitor';
  const embed = buildEmbed({
    title: `Nueva version publicada: ${release.tag}${release.prerelease ? ' (pre-release)' : ''}`,
    description: (release.notesExcerpt || 'Release publicada.').slice(0, 3800),
    color: COLORS.release,
    url: release.url,
    fields: [
      { name: 'Version', value: `\`${release.version}\``, inline: true },
      { name: 'Tag', value: `\`${release.tag}\``, inline: true },
      { name: 'Canal', value: release.prerelease ? 'Pre-release' : 'Estable', inline: true },
      {
        name: 'Artefactos adjuntos',
        value: (release.assets || []).map((a) => `[${a.name}](${a.url}) (${(a.size / 1024).toFixed(1)} KiB)`).join('\n').slice(0, 1024) || '_Sin artefactos_',
        inline: false,
      },
      { name: 'Repositorio', value: `\`${repo}\``, inline: true },
      { name: 'Publicada', value: release.publishedAt ? `<t:${Math.floor(new Date(release.publishedAt).getTime() / 1000)}:f>` : 'ahora', inline: true },
    ],
    footerText: 'HyterServices · Stellar-Monitor · Release',
  });
  const res = await sendDiscord({ embed });
  console.log(`Notificacion de release enviada (HTTP ${res.status}).`);
}

main().catch((error) => {
  console.error(`Error enviando notificacion de release a Discord: ${error.message}`);
  process.exit(1);
});
