#!/usr/bin/env node
/**
 * Sinteiza un evento pull_request a partir de un evento workflow_run.
 *
 * Los workflows pull_request_target originales (Label Gate, Review Bot y
 * Discord PR) fallan con startup_failure en este repositorio (incidencia de
 * plataforma de GitHub). El pipeline alternativo (pr-pipeline.yml) se dispara
 * con workflow_run cuando termina el CI del PR; este script reconstruye el
 * payload de evento pull_request que consumen label-gate.mjs, pr-review.mjs y
 * notify-pr.mjs.
 *
 * El evento se escribe en SYNTH_EVENT_PATH (o pr-event.json en el workspace) y
 * los pasos consumidores apuntan GITHUB_EVENT_PATH a ese archivo: el archivo de
 * evento original del runner no conserva las modificaciones entre pasos.
 *
 * No se hace checkout ni lectura del codigo del PR: solo se consulta la API.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readEvent, repoContext, githubApi } from './lib/github.mjs';

/** Construye el payload de evento pull_request a partir del PR de la API. */
export function buildSyntheticEvent(pr, repository) {
  return {
    action: 'synchronize',
    number: pr.number,
    pull_request: pr,
    repository: repository || {},
    sender: pr.user || {},
  };
}

export async function main() {
  const event = readEvent();
  const workflowRun = event.workflow_run || {};
  const prs = Array.isArray(workflowRun.pull_requests) ? workflowRun.pull_requests : [];

  if (prs.length === 0) {
    console.log('workflow_run sin PR asociado (push directo u otro evento); nada que sinteizar.');
    return;
  }

  const number = prs[0].number;
  const ctx = repoContext(event);

  let pr = null;
  try {
    pr = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${number}`, { allowNotFound: true });
  } catch (error) {
    console.log(`No se pudo consultar el PR #${number}: ${error.message}`);
  }

  if (!pr) {
    console.log(`PR #${number} no encontrado; se omite la revision.`);
    return;
  }
  if (pr.state !== 'open') {
    console.log(`PR #${number} esta en estado '${pr.state}'; se omite la revision.`);
    return;
  }

  const repository = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}`, { allowNotFound: true }).catch(() => null);
  const synthetic = buildSyntheticEvent(pr, repository);

  const outPath = process.env.SYNTH_EVENT_PATH || path.join(process.cwd(), 'pr-event.json');
  fs.writeFileSync(outPath, `${JSON.stringify(synthetic, null, 2)}\n`, 'utf8');
  console.log(`Evento sinteizado para el PR #${number} (head ${(pr.head?.sha || '').slice(0, 7)}) en ${outPath}; los pasos de revision lo leen via GITHUB_EVENT_PATH.`);
}

const isDirectRun = process.argv[1] && /synthesize-pr-event\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => {
    console.error(`synthesize-pr-event: ${error.message}`);
    process.exit(2);
  });
}