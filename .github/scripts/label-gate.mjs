#!/usr/bin/env node
/**
 * Label Gate: valida que cada PR tenga al menos una etiqueta de clasificacion
 * valida, que no haya etiquetas contradictorias y que la etiqueta `approved`
 * vaya acompanada de una revision humana aprobada.
 *
 * Se ejecuta en pull_request_target sin checkout del codigo del PR.
 */
import { readEvent, repoContext, githubApi, upsertStickyComment, setCommitStatus, writeStepSummary, codeSpan } from './lib/github.mjs';
import { CLASSIFICATION_LABELS, STATE_LABELS, evaluateLabels, normalizeLabel } from './labels-config.mjs';

const MARKER = '<!-- stellar-label-gate -->';
const STATUS_CONTEXT = 'stellar/label-gate';
const DRY_RUN = process.env.LABEL_GATE_DRY_RUN === '1';

async function latestHumanReviews(ctx, prNumber, authorLogin) {
  const reviews = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${prNumber}/reviews?per_page=100`);
  const latestByUser = new Map();
  for (const review of reviews || []) {
    const login = review.user?.login;
    if (!login || review.user?.type === 'Bot') continue;
    if (login.toLowerCase() === String(authorLogin || '').toLowerCase()) continue;
    const state = String(review.state || '').toUpperCase();
    if (state === 'COMMENTED' || state === 'PENDING') continue;
    latestByUser.set(login, { login, state });
  }
  return [...latestByUser.values()];
}

export async function run() {
  const event = readEvent();
  const pr = event.pull_request;
  if (!pr) {
    throw new Error('El evento no contiene pull_request.');
  }
  const labelNames = (pr.labels || []).map((l) => l.name);
  const evaluation = evaluateLabels(labelNames);
  const errors = [...evaluation.errors];
  const notes = [];

  let humanApproval = null;
  if (labelNames.map(normalizeLabel).includes('approved')) {
    if (DRY_RUN) {
      humanApproval = { checked: false, approvedBy: [], changesRequestedBy: [] };
    } else {
      const ctx = repoContext(event);
      const reviews = await latestHumanReviews(ctx, pr.number, pr.user?.login);
      const approvedBy = reviews.filter((r) => r.state === 'APPROVED').map((r) => r.login);
      const changesRequestedBy = reviews.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.login);
      humanApproval = { checked: true, approvedBy, changesRequestedBy };
      if (approvedBy.length === 0) {
        errors.push('La etiqueta `approved` exige al menos una revision humana aprobada de otro usuario. La aprobacion automatica o del autor no cuenta.');
      }
      if (changesRequestedBy.length > 0) {
        errors.push(`Existe una revision humana solicitando cambios (${changesRequestedBy.join(', ')}); la etiqueta \`approved\` no es valida.`);
      }
    }
  }

  const valid = errors.length === 0;

  if (DRY_RUN) {
    return { valid, evaluation, errors, notes, dryRun: true };
  }

  const ctx = repoContext(event);
  const headSha = pr.head?.sha;
  const lines = [];
  if (valid) {
    lines.push('### Label Gate: superado');
    lines.push('');
    lines.push(`- Clasificacion: ${evaluation.classification.map(codeSpan).join(', ')}`);
    if (evaluation.state.length > 0) lines.push(`- Estado: ${evaluation.state.map(codeSpan).join(', ')}`);
    if (evaluation.unknown.length > 0) lines.push(`- Etiquetas fuera del vocabulario (no cuentan): ${evaluation.unknown.map(codeSpan).join(', ')}`);
    if (humanApproval) lines.push(`- Revision humana aprobada por: ${humanApproval.approvedBy.join(', ')}`);
    lines.push('');
    lines.push('Las etiquetas son coherentes con la politica del repositorio. Esto no sustituye la revision humana.');
  } else {
    lines.push('### Label Gate: no superado');
    lines.push('');
    lines.push('Se detectaron problemas con las etiquetas de este PR:');
    lines.push('');
    for (const error of errors) lines.push(`- ${error}`);
    lines.push('');
    lines.push(`- Etiquetas actuales: ${labelNames.length ? labelNames.map(codeSpan).join(', ') : 'ninguna'}`);
    if (evaluation.classification.length > 0) lines.push(`- Clasificacion valida detectada: ${evaluation.classification.map(codeSpan).join(', ')}`);
    if (evaluation.state.length > 0) lines.push(`- Etiquetas de estado (no cuentan como clasificacion): ${evaluation.state.map(codeSpan).join(', ')}`);
    if (evaluation.unknown.length > 0) lines.push(`- Etiquetas no reconocidas: ${evaluation.unknown.map(codeSpan).join(', ')}`);
    if (evaluation.conflicts.length > 0) {
      lines.push(`- Conflictos: ${evaluation.conflicts.map(([a, b]) => `${codeSpan(a)} + ${codeSpan(b)}`).join('; ')}`);
    }
    lines.push('');
    lines.push('**Como resolverlo:** un mantenedor debe agregar al menos una etiqueta de clasificacion valida (o retirar las contradictorias). Los colaboradores externos no pueden asignar etiquetas, por lo que el mantenimiento las aplicara durante el triage. Consulta `.github/LABELS.md`.');
    lines.push('');
    lines.push(`Clasificacion valida: ${CLASSIFICATION_LABELS.map(codeSpan).join(', ')}.`);
    lines.push(`Estado (no cuenta como clasificacion): ${STATE_LABELS.map(codeSpan).join(', ')}.`);
    lines.push('');
    lines.push('Si hay etiquetas contradictorias, se requiere revision humana antes de continuar.');
  }

  await upsertStickyComment(ctx, pr.number, MARKER, lines.join('\n'));
  await setCommitStatus(ctx, {
    sha: headSha,
    context: STATUS_CONTEXT,
    state: valid ? 'success' : 'failure',
    description: valid
      ? `Etiquetas validas: ${evaluation.classification.join(', ')}`.slice(0, 140)
      : (errors[0] || 'Etiquetas invalidas').slice(0, 140),
  });

  writeStepSummary(lines.join('\n'));
  return { valid, evaluation, errors, notes, dryRun: false };
}

const isDirectRun = process.argv[1] && /label-gate\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  run()
    .then((result) => {
      if (result.dryRun) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(result.valid ? 'Label Gate OK' : `Label Gate FALLO: ${result.errors.join(' | ')}`);
      }
      process.exit(result.valid ? 0 : 1);
    })
    .catch((error) => {
      console.error(`Label Gate error interno: ${error.message}`);
      process.exit(2);
    });
}
