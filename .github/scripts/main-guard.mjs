#!/usr/bin/env node
/**
 * Control compensatorio de pushes directos a main (la proteccion de rama no esta
 * disponible en repositorios privados del plan GitHub Free).
 * Si el commit de un push a main no esta asociado a un Pull Request integrado,
 * envia una alerta de seguridad a Discord y falla la ejecucion.
 */
import { readEvent, repoContext, githubApi } from './lib/github.mjs';
import { buildEmbed, sendDiscord, resolveWebhookUrl, WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV, COLORS, shortSha } from './lib/discord.mjs';

async function findMergedPr(ctx, sha, message) {
  try {
    const pulls = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/commits/${sha}/pulls`);
    const merged = (pulls || []).find((p) => p.merged_at);
    if (merged) return { number: merged.number, title: merged.title, url: merged.html_url };
  } catch {
    // continua con la heuristica del mensaje
  }
  const match = String(message || '').match(/(?:\(#(\d+)\)|Merge pull request #(\d+))/);
  if (match) {
    const number = Number(match[1] || match[2]);
    try {
      const pr = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${number}`, { allowNotFound: true });
      if (pr && pr.merged_at && (!pr.merge_commit_sha || pr.merge_commit_sha === sha)) {
        return { number: pr.number, title: pr.title, url: pr.html_url };
      }
    } catch {
      // sin asociacion confirmada
    }
  }
  return null;
}

async function main() {
  const event = readEvent();
  const ctx = repoContext(event);
  if (event.deleted || event.forced) {
    // Un borrado o force-push tampoco es un merge normal: se alerta igualmente.
  }
  const head = event.head_commit || { id: event.after, message: '' };
  const sha = head.id || event.after;
  if (!sha || /^0+$/.test(sha)) {
    console.log('Push sin commit (borrado de rama); nada que verificar.');
    return;
  }
  // Creación de rama (before en ceros): no es un push directo a un main ya existente,
  // así que no se alerta (p. ej. el primer push al bootstrapar el repositorio).
  if (/^0+$/.test(String(event.before || ''))) {
    console.log('Creación de rama (sin historial previo); no se alerta.');
    return;
  }
  const pr = await findMergedPr(ctx, sha, head.message);
  if (pr) {
    console.log(`Push asociado al PR integrado #${pr.number}; sin alerta.`);
    return;
  }
  const compareUrl = `${ctx.serverUrl}/${ctx.owner}/${ctx.repo}/commit/${sha}`;
  const embed = buildEmbed({
    title: 'Push directo a main detectado (sin PR asociado)',
    description: 'Se detecto un push a `main` que no corresponde a un Pull Request integrado. La proteccion de rama no esta disponible en el plan actual, por lo que este aviso es un control compensatorio: revisa el cambio y, si no fue autorizado, revertilo mediante un PR.',
    color: COLORS.security,
    url: compareUrl,
    fields: [
      { name: 'Repositorio', value: `\`${ctx.owner}/${ctx.repo}\``, inline: true },
      { name: 'Rama', value: `\`${event.ref || 'refs/heads/main'}\``, inline: true },
      { name: 'Commit', value: `[\`${shortSha(sha)}\`](${compareUrl})`, inline: true },
      { name: 'Autor del push', value: event.pusher?.name || event.sender?.login || 'desconocido', inline: true },
      { name: 'Mensaje', value: String(head.message || '(sin mensaje)').slice(0, 300), inline: false },
      { name: 'PR asociado', value: 'Ninguno', inline: true },
    ],
    footerText: 'HyterServices · Stellar-Monitor · Control de rama main',
  });
  // Las alertas de seguridad van al canal de operacion (logs/errores).
  const webhookUrl = resolveWebhookUrl(WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV);
  const res = await sendDiscord({ embed, webhookUrl });
  console.log(`Alerta de push directo enviada a Discord (HTTP ${res.status}).`);
  process.exit(1);
}

main().catch((error) => {
  console.error(`main-guard: ${error.message}`);
  process.exit(2);
});
