#!/usr/bin/env node
/**
 * Review Bot de HyterServices/Stellar-Monitor.
 *
 * - Se ejecuta en pull_request_target SIN hacer checkout del codigo del PR.
 * - Analisis determinista: secretos, archivos sensibles, workflows, intencion
 *   y etiquetas. No hay analisis automatico externo: solo reglas propias.
 * - El bot solo recomienda; nunca aprueba merges ni sustituye la revision humana.
 * - Escribe review-result.json para las notificaciones de Discord.
 */
import fs from 'node:fs';
import { readEvent, repoContext, githubApi, paginate, upsertStickyComment, setCommitStatus, writeStepSummary, codeSpan, escapeMd } from './lib/github.mjs';
import { analyzePr, computeVerdict, isTrustedAuthor } from './pr-analysis.mjs';
import { evaluateLabels } from './labels-config.mjs';

const MARKER = '<!-- stellar-review-bot -->';
const STATUS_CONTEXT = 'stellar/review';
const MAX_LISTED_FINDINGS = 15;

function listFindings(items) {
  if (!items || items.length === 0) return [];
  const lines = [];
  for (const item of items.slice(0, MAX_LISTED_FINDINGS)) {
    const location = item.file ? ` ${codeSpan(`${item.file}${item.line ? `:${item.line}` : ''}`)}` : '';
    lines.push(`- **${item.id || 'hallazgo'}**${location}: ${item.message}`);
  }
  if (items.length > MAX_LISTED_FINDINGS) {
    lines.push(`- ... y ${items.length - MAX_LISTED_FINDINGS} hallazgo(s) mas. Consulta el artefacto de la ejecucion.`);
  }
  return lines;
}

function renderComment({ verdict, analysis, files, pr, labelEval, suggestions, trusted, isFork }) {
  const lines = [];
  const verdictHeader = {
    'APPROVED FOR MAINTAINER REVIEW': '### ✅ APPROVED FOR MAINTAINER REVIEW',
    'NEEDS CHANGES': '### 🛠️ NEEDS CHANGES',
    'BLOCKED': '### ⛔ BLOCKED',
    'REVIEW REQUIRED': '### 👀 REVIEW REQUIRED',
  }[verdict];
  lines.push(verdictHeader);
  lines.push('');
  lines.push('> Resultado automatico del **Stellar Review Bot**. Este bot solo recomienda con reglas deterministas: **no aprueba merges** y la aprobacion final corresponde a un mantenedor humano. La etiqueta `approved` no sustituye la revision humana.');
  lines.push('');
  lines.push(`- **PR:** #${pr.number} · **Autor:** ${codeSpan(pr.user?.login || 'desconocido')} (${escapeMd(pr.author_association || 'NONE')})${isFork ? ' · **Fork**' : ''}`);
  lines.push(`- **Cambios:** ${files.length} archivo(s), +${analysis.stats.additions} / -${analysis.stats.deletions}`);
  lines.push(`- **Etiquetas:** ${labelEval.classification.length || labelEval.state.length || labelEval.unknown.length ? [...new Set([...labelEval.classification, ...labelEval.state, ...labelEval.unknown])].map(codeSpan).join(', ') : 'ninguna'}`);
  lines.push(`- **Clasificacion valida:** ${labelEval.classification.length ? labelEval.classification.map(codeSpan).join(', ') : 'ninguna'}`);
  lines.push('');

  if (analysis.securityFindings.length > 0) {
    lines.push('### 🚨 Alertas de seguridad');
    lines.push('');
    lines.push(...listFindings(analysis.blocking.filter((b) => String(b.id).startsWith('secret-'))));
    lines.push('');
  }

  const sections = [
    ['⛔ Bloqueantes', analysis.blocking.filter((b) => !String(b.id).startsWith('secret-'))],
    ['🛠️ Cambios necesarios', analysis.needsChanges],
    ['👀 Requiere revision humana', analysis.review],
    ['⚠️ Avisos (no bloquean)', analysis.warnings],
  ];
  for (const [title, items] of sections) {
    if (items.length === 0) continue;
    lines.push(`### ${title}`);
    lines.push('');
    lines.push(...listFindings(items));
    lines.push('');
  }
  if (analysis.blocking.length + analysis.needsChanges.length + analysis.review.length === 0) {
    lines.push('### Sin hallazgos deterministas');
    lines.push('');
    lines.push('No se detectaron secretos, patrones riesgosos, archivos sensibles ni incoherencias entre la descripcion, el diff y las etiquetas.');
    lines.push('');
  }

  if (suggestions.length > 0 || !labelEval.valid) {
    lines.push('### Etiquetas');
    lines.push('');
    if (!labelEval.valid) lines.push(`- El Label Gate reporta problemas: ${labelEval.errors.map(escapeMd).join(' ')}`);
    if (suggestions.length > 0) lines.push(`- Etiquetas de clasificacion sugeridas por las rutas modificadas (un mantenedor decide si las aplica): ${suggestions.map(codeSpan).join(', ')}`);
    lines.push('');
  }

  lines.push(`_Ejecucion: ${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${process.env.GITHUB_REPOSITORY || ''}/actions/runs/${process.env.GITHUB_RUN_ID || ''}_`);
  return lines.join('\n');
}

const TRUSTED_PERMISSIONS = new Set(['admin', 'write', 'maintain']);

/**
 * Refresca los datos del PR desde la API: el payload del evento puede traer
 * author_association desactualizado (por ejemplo CONTRIBUTOR para un miembro de
 * la organizacion en los primeros eventos), etiquetas o head obsoletos.
 */
async function refreshPullRequest(ctx, eventPr) {
  try {
    const fresh = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${eventPr.number}`, { allowNotFound: true });
    if (!fresh) return eventPr;
    return {
      ...eventPr,
      ...fresh,
      author_association: fresh.author_association || eventPr.author_association,
      user: fresh.user || eventPr.user,
      head: { ...eventPr.head, ...fresh.head, repo: fresh.head?.repo || eventPr.head?.repo },
      base: { ...eventPr.base, ...fresh.base, repo: fresh.base?.repo || eventPr.base?.repo },
    };
  } catch (error) {
    console.error(`No se pudo refrescar el PR desde la API (se usa el payload del evento): ${error.message}`);
    return eventPr;
  }
}

/**
 * Si el payload no refleja la confianza del autor, consulta su permiso
 * efectivo en el repositorio. Devuelve el rol (ADMIN/WRITE/MAINTAIN) o null.
 */
async function resolveCollaboratorRole(ctx, pr) {
  const login = pr.user?.login;
  if (!login || /\[bot\]$/i.test(login)) return null;
  try {
    const result = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/collaborators/${encodeURIComponent(login)}/permission`, { allowNotFound: true });
    const permission = String(result?.permission || '').toLowerCase();
    if (!TRUSTED_PERMISSIONS.has(permission)) return null;
    return String(result?.role_name || permission).toUpperCase();
  } catch (error) {
    console.error(`No se pudo consultar el permiso de ${login}: ${error.message}`);
    return null;
  }
}

async function main() {
  const event = readEvent();
  if (!event.pull_request) throw new Error('El evento no contiene pull_request.');
  const ctx = repoContext(event);
  const pr = await refreshPullRequest(ctx, event.pull_request);
  // El GITHUB_TOKEN del workflow puede reportar author_association=CONTRIBUTOR
  // para un mantenedor de la organizacion; el permiso efectivo manda.
  const trustedByAssociation = isTrustedAuthor(pr);
  const collaboratorRole = trustedByAssociation ? null : await resolveCollaboratorRole(ctx, pr);
  const trusted = trustedByAssociation || Boolean(collaboratorRole);
  if (!trustedByAssociation && collaboratorRole) {
    pr.author_association = collaboratorRole;
  }
  const isFork = Boolean(pr.head?.repo?.full_name && pr.base?.repo?.full_name && pr.head.repo.full_name !== pr.base.repo.full_name);

  let files = await paginate(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${pr.number}/files`, { maxPages: 5 });
  const filesTruncated = files.length >= 500;
  if (files.length > 300) {
    files = files.slice(0, 300);
  }

  const analysis = analyzePr({ pr, files, trusted });
  if (filesTruncated) {
    analysis.review.push({ id: 'files-truncated', message: 'El PR supera los 500 archivos listados por la API; el analisis se limito a los primeros 300. Requiere revision humana.' });
  }
  const labelEval = evaluateLabels((pr.labels || []).map((l) => l.name));

  const verdict = computeVerdict(analysis);
  const approved = verdict === 'APPROVED FOR MAINTAINER REVIEW';
  const commentBody = renderComment({
    verdict,
    analysis,
    files,
    pr,
    labelEval,
    suggestions: analysis.labelSuggestions,
    trusted,
    isFork,
  });

  await upsertStickyComment(ctx, pr.number, MARKER, commentBody);
  await setCommitStatus(ctx, {
    sha: pr.head.sha,
    context: STATUS_CONTEXT,
    state: approved ? 'success' : 'failure',
    description: verdict,
  });

  const result = {
    generatedAt: new Date().toISOString(),
    runUrl: ctx.runUrl,
    verdict,
    statusState: approved ? 'success' : 'failure',
    statusContext: STATUS_CONTEXT,
    pr: {
      number: pr.number,
      title: pr.title,
      url: pr.html_url,
      author: pr.user?.login || 'desconocido',
      authorAssociation: pr.author_association || 'NONE',
      trusted,
      isFork,
      draft: Boolean(pr.draft),
      headSha: pr.head?.sha,
      headRef: pr.head?.ref,
      baseRef: pr.base?.ref,
      labels: (pr.labels || []).map((l) => l.name),
      additions: analysis.stats.additions,
      deletions: analysis.stats.deletions,
      changedFiles: files.length,
    },
    counts: {
      blocking: analysis.blocking.length,
      needsChanges: analysis.needsChanges.length,
      review: analysis.review.length,
      warnings: analysis.warnings.length,
      securityFindings: analysis.securityFindings.length,
    },
    blocking: analysis.blocking,
    needsChanges: analysis.needsChanges,
    review: analysis.review,
    warnings: analysis.warnings,
    securityFindings: analysis.securityFindings,
    labelSuggestions: analysis.labelSuggestions,
  };
  const outPath = process.env.REVIEW_RESULT_PATH || 'review-result.json';
  fs.writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');

  const summary = [
    `## Review Bot: ${verdict}`,
    '',
    `- PR #${pr.number} por ${pr.user?.login || 'desconocido'} (${pr.author_association || 'NONE'})${isFork ? ' [fork]' : ''}`,
    `- Archivos: ${files.length}, +${analysis.stats.additions}/-${analysis.stats.deletions}`,
    `- Bloqueantes: ${result.counts.blocking} · Cambios necesarios: ${result.counts.needsChanges} · Revision humana: ${result.counts.review} · Avisos: ${result.counts.warnings}`,
  ].join('\n');
  writeStepSummary(summary);
  console.log(`Veredicto: ${verdict}`);
  process.exit(approved ? 0 : 1);
}

main().catch((error) => {
  console.error(`Review Bot error interno: ${error.message}`);
  process.exit(2);
});
