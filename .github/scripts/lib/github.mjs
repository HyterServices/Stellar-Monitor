import fs from 'node:fs';

export function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variable de entorno requerida no definida: ${name}`);
  }
  return value;
}

export function readEvent() {
  const path = requireEnv('GITHUB_EVENT_PATH');
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

export function repoContext(event) {
  const full = requireEnv('GITHUB_REPOSITORY');
  const [owner, repo] = full.split('/');
  const token = requireEnv('GITHUB_TOKEN');
  const apiUrl = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
  const serverUrl = (process.env.GITHUB_SERVER_URL || 'https://github.com').replace(/\/$/, '');
  const runId = process.env.GITHUB_RUN_ID || '';
  return {
    owner,
    repo,
    token,
    apiUrl,
    serverUrl,
    runId,
    runUrl: runId ? `${serverUrl}/${owner}/${repo}/actions/runs/${runId}` : `${serverUrl}/${owner}/${repo}/actions`,
    event,
  };
}

/**
 * Llama a la API REST de GitHub. No imprime nunca el token.
 */
export async function githubApi(ctx, path, { method = 'GET', body, headers = {}, allowNotFound = false } = {}) {
  const url = path.startsWith('http') ? path : `${ctx.apiUrl}${path}`;
  const finalHeaders = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${ctx.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'HyterServices-Stellar-Bot',
    ...headers,
  };
  let payload;
  if (body !== undefined) {
    if (body instanceof FormData || typeof body === 'string' || body instanceof Uint8Array) {
      payload = body;
    } else {
      finalHeaders['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  const res = await fetch(url, { method, headers: finalHeaders, body: payload });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    if (allowNotFound && res.status === 404) return null;
    const detail = typeof data === 'string' ? data.slice(0, 300) : JSON.stringify(data).slice(0, 300);
    const error = new Error(`GitHub API ${method} ${path.replace(ctx.apiUrl, '')} -> HTTP ${res.status}: ${detail}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

export async function paginate(ctx, path, { maxPages = 10, perPage = 100 } = {}) {
  const results = [];
  const sep = path.includes('?') ? '&' : '?';
  for (let page = 1; page <= maxPages; page += 1) {
    const batch = await githubApi(ctx, `${path}${sep}per_page=${perPage}&page=${page}`);
    if (!Array.isArray(batch) || batch.length === 0) break;
    results.push(...batch);
    if (batch.length < perPage) break;
  }
  return results;
}

/**
 * Crea o actualiza un comentario "sticky" identificado por un marcador HTML.
 */
export async function upsertStickyComment(ctx, issueNumber, marker, body) {
  const comments = await paginate(ctx, `/repos/${ctx.owner}/${ctx.repo}/issues/${issueNumber}/comments`, { maxPages: 10 });
  const existing = comments.find((c) => typeof c.body === 'string' && c.body.includes(marker));
  const fullBody = `${marker}\n${body}`;
  if (existing) {
    return githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/issues/comments/${existing.id}`, {
      method: 'PATCH',
      body: { body: fullBody },
    });
  }
  return githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/issues/${issueNumber}/comments`, {
    method: 'POST',
    body: { body: fullBody },
  });
}

export async function setCommitStatus(ctx, { sha, context, state, description, targetUrl }) {
  const safeDescription = String(description || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  return githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/statuses/${sha}`, {
    method: 'POST',
    body: {
      state,
      context,
      description: safeDescription,
      target_url: targetUrl || ctx.runUrl,
    },
  });
}

export function writeStepSummary(markdown) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) {
    fs.appendFileSync(file, `${markdown}\n`, 'utf8');
  }
}

export function escapeMd(value) {
  return String(value ?? '').replace(/([\\`*_{}\[\]()#+\-.!|>])/g, '\\$1');
}

export function codeSpan(value) {
  const clean = String(value ?? '').replace(/`/g, "'").replace(/\r?\n/g, ' ').slice(0, 200);
  return `\`${clean}\``;
}
