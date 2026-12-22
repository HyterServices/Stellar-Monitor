/**
 * Cliente minimo para los webhooks de Discord. Las URLs se toman
 * exclusivamente de GitHub Secrets (DISCORD_WEBHOOK_URL para cambios y
 * DISCORD_WEBHOOK_LOGS_URL para operacion) y nunca se imprimen ni se
 * escriben en archivos.
 */

/** Secreto del canal de cambios (PRs, merges, releases, revision). */
export const WEBHOOK_CHANGES_ENV = 'DISCORD_WEBHOOK_URL';
/** Secreto del canal de operacion (CI, compilacion, seguridad, Main Guard). */
export const WEBHOOK_LOGS_ENV = 'DISCORD_WEBHOOK_LOGS_URL';

/**
 * Devuelve la primera URL de webhook configurada entre los nombres dados
 * (en orden de preferencia). Nunca lanza ni imprime la URL.
 */
export function resolveWebhookUrl(...names) {
  for (const name of names) {
    const value = normalizeWebhookUrl(process.env[name]);
    if (value) return value;
  }
  return '';
}

export const HYTER_ORG_URL = 'https://github.com/HyterServices';
export const HYTER_ICON_URL = 'https://avatars.githubusercontent.com/u/372432137?v=4';
export const BRAND_FOOTER = 'HyterServices · Stellar-Monitor';

export const COLORS = {
  brand: 0x1f6feb,
  success: 0x2ea043,
  failure: 0xda3633,
  warning: 0xd29922,
  security: 0xb60205,
  release: 0x8957e5,
  neutral: 0x6e7781,
};

export function normalizeWebhookUrl(raw) {
  if (!raw) return '';
  return String(raw).trim().replace(/\/+$/, '').replace(/\/github$/i, '');
}

export function validateWebhookUrl(url) {
  return /^https:\/\/(discord|discordapp)\.com\/api\/(v\d+\/)?webhooks\/\d+\/[\w-]+$/.test(url);
}

function truncate(value, max) {
  const text = String(value ?? '');
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

export function buildEmbed({ title, description, color = COLORS.brand, url, fields = [], footerText }) {
  const cleanFields = (fields || [])
    .filter((f) => f && f.name && f.value !== undefined && f.value !== null && String(f.value).length > 0)
    .slice(0, 25)
    .map((f) => ({
      name: truncate(f.name, 256),
      value: truncate(f.value, 1024),
      inline: Boolean(f.inline),
    }));

  const embed = {
    author: { name: 'HyterServices', url: HYTER_ORG_URL, icon_url: HYTER_ICON_URL },
    title: truncate(title || 'Notificacion', 256),
    color,
    fields: cleanFields,
    footer: { text: truncate(footerText || BRAND_FOOTER, 2048), icon_url: HYTER_ICON_URL },
    timestamp: new Date().toISOString(),
  };
  if (description) embed.description = truncate(description, 4096);
  if (url) embed.url = url;
  return embed;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Envia un embed al webhook. Lanza error si el secreto no existe o la URL no es valida.
 * No incluye la URL en los mensajes de error.
 */
export async function sendDiscord({ embed, embeds, content, webhookUrl = process.env[WEBHOOK_CHANGES_ENV], username = 'Stellar Monitor · HyterServices' }) {
  const url = normalizeWebhookUrl(webhookUrl);
  if (!url) {
    throw new Error(`No hay webhook de Discord configurado (${WEBHOOK_CHANGES_ENV} o ${WEBHOOK_LOGS_ENV} en los Secrets del repositorio).`);
  }
  if (!validateWebhookUrl(url)) {
    throw new Error('El webhook de Discord configurado no tiene un formato valido.');
  }
  const payload = {
    username,
    allowed_mentions: { parse: [] },
    embeds: embeds && embeds.length ? embeds.slice(0, 10) : embed ? [embed] : [],
  };
  if (content) payload.content = truncate(content, 1900);

  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.status === 204) {
        return { ok: true, status: 204 };
      }
      const text = await res.text();
      if (res.status === 429 && attempt === 1) {
        const retryAfter = Number(text) || 1;
        await sleep(Math.min(5000, Math.max(500, retryAfter * 1000)));
        continue;
      }
      lastError = new Error(`Discord webhook respondio HTTP ${res.status}`);
      if (res.status >= 500 && attempt === 1) {
        await sleep(1500);
        continue;
      }
      throw lastError;
    } catch (error) {
      clearTimeout(timer);
      if (error.name === 'AbortError') {
        lastError = new Error('Tiempo de espera agotado al enviar la notificacion a Discord.');
      } else if (error.message && (error.message.startsWith('Discord webhook') || error.message.startsWith('No hay webhook') || error.message.startsWith('El webhook de Discord'))) {
        lastError = error;
      } else {
        lastError = new Error(`Error de red al enviar la notificacion a Discord: ${error.message}`);
      }
      if (attempt === 2) throw lastError;
      await sleep(1000);
    }
  }
  throw lastError || new Error('No se pudo enviar la notificacion a Discord.');
}

export function shortSha(sha) {
  return String(sha || '').slice(0, 7);
}

export function maskEmail(value) {
  if (!value) return '';
  return String(value).replace(/([^\s@]{2})[^\s@]*(@[^\s@]+)/g, '$1***$2');
}
