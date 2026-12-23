#!/usr/bin/env node
/**
 * Fusion-automatica controlada de PRs de Dependabot.
 *
 * Solo fusiona un PR si cumple TODAS estas condiciones (filtros que evitan el
 * tipo de cambio riesgooso que Dependabot puede clasificar como "minor"):
 *  - Lo abre dependabot[bot] y tiene la etiqueta `dependencies`.
 *  - No es borrador y es fusionable.
 *  - Todos los archivos modificados son `pom.xml` (manifiestos de Maven).
 *  - Ningun diff toca APIs de plataforma o dependencias `system` (BungeeCord,
 *    vspigot, net.md-5, net.valorhcf, systemPath): esas se actualizan
 *    reemplazando el JAR en lib/, nunca con un bump de pom.
 *  - Los checks obligatorios (Build & Tests JDK 17, Compatibilidad Java 8,
 *    Security Audit, Scripts Self-Test) estan en success y no hay check fallido.
 *  - Los estados stellar/review y stellar/label-gate estan en success.
 *
 * Lo que no cumpla todo se deja intacto para revision manual.
 * Uso (en CI o local): GITHUB_TOKEN, GITHUB_REPOSITORY; AUTO_MERGE_DRY_RUN=1 simula.
 */
import { repoContext, githubApi, paginate } from './lib/github.mjs';

export const PLATFORM_PATCH_PATTERN = /bungeecord|vspigot|net\.md-5|net\.valorhcf|systemPath|<scope>\s*system\s*<\/scope>/i;
export const REQUIRED_CHECKS = ['Build & Tests (JDK 17)', 'Compatibilidad Java 8', 'Security Audit (OSV + Secret Scan)', 'Scripts Self-Test'];
export const REQUIRED_STATUSES = ['stellar/review', 'stellar/label-gate'];

/** Devuelve el check-run mas reciente por nombre (soporta re-ejecuciones). */
export function latestCheckRunsByname(checkRuns) {
  const byName = new Map();
  for (const run of checkRuns || []) {
    const name = run.name;
    const prev = byName.get(name);
    const time = (r) => String(r?.started_at || r?.id || '');
    if (!prev || time(run) > time(prev)) byName.set(name, run);
  }
  return byName;
}

/**
 * Evalua si un PR de Dependabot puede fusionarse automaticamente.
 * Funcion pura (sin red) para poder probarla en selftest.
 * @returns {{eligible: boolean, reasons: string[]}}
 */
export function evaluateAutoMerge({ pr, files, checkRuns, statuses }) {
  const reasons = [];
  const labels = (pr.labels || []).map((l) => (typeof l === 'string' ? l : l.name));

  if (String(pr.user?.login || '') !== 'dependabot[bot]') reasons.push('no lo abre dependabot[bot]');
  if (!labels.includes('dependencies')) reasons.push('le falta la etiqueta dependencies');
  if (pr.draft) reasons.push('es un borrador (draft)');
  if (pr.mergeable === false) reasons.push('no es fusionable (conflicto o checks)');

  const fileList = files || [];
  if (fileList.length === 0) reasons.push('el PR no trae archivos');
  for (const file of fileList) {
    const name = String(file.filename || '');
    if (!/pom\.xml$/i.test(name)) reasons.push(`no es solo pom.xml: ${name}`);
    const patch = String(file.patch || '');
    if (PLATFORM_PATCH_PATTERN.test(patch)) reasons.push(`toca una API de plataforma o dependency system: ${name}`);
  }

  const latest = latestCheckRunsByname(checkRuns);
  for (const required of REQUIRED_CHECKS) {
    const run = latest.get(required);
    if (!run) reasons.push(`falta el check obligatorio: ${required}`);
    else if (run.status !== 'completed' || run.conclusion !== 'success') reasons.push(`check ${required} = ${run.conclusion || run.status}`);
  }
  for (const [name, run] of latest) {
    if (run.status === 'completed' && run.conclusion === 'failure') reasons.push(`hay un check fallido: ${name}`);
  }

  const statusByContext = new Map();
  for (const status of statuses || []) {
    const prev = statusByContext.get(status.context);
    if (!prev || String(status.created_at || '') > String(prev.created_at || '')) statusByContext.set(status.context, status);
  }
  for (const context of REQUIRED_STATUSES) {
    const status = statusByContext.get(context);
    if (!status || status.state !== 'success') reasons.push(`status ${context} = ${status?.state || 'ausente'}`);
  }

  return { eligible: reasons.length === 0, reasons };
}

async function main() {
  const event = {};
  const ctx = repoContext(event);
  const dryRun = process.env.AUTO_MERGE_DRY_RUN === '1';

  const pulls = await paginate(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls?state=open`, { maxPages: 3 });
  const dependabotPulls = (pulls || []).filter((p) => p.user?.login === 'dependabot[bot]');
  if (dependabotPulls.length === 0) {
    console.log('No hay PRs abiertos de Dependabot.');
    return;
  }

  let merged = 0;
  for (const summary of dependabotPulls) {
    const pr = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${summary.number}`);
    const files = await paginate(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${pr.number}/files`, { maxPages: 2 });
    const checkRuns = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/commits/${pr.head.sha}/check-runs?per_page=100`, { allowNotFound: true }) || { check_runs: [] };
    const status = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/commits/${pr.head.sha}/status`, { allowNotFound: true }) || { statuses: [] };

    const { eligible, reasons } = evaluateAutoMerge({ pr, files, checkRuns: checkRuns.check_runs || [], statuses: status.statuses || [] });
    if (!eligible) {
      console.log(`PR #${pr.number}: NO se fusiona automaticamente -> ${reasons.join('; ')}`);
      continue;
    }
    if (dryRun) {
      console.log(`PR #${pr.number}: elegible para fusion (dry-run, no se fusiona).`);
      merged += 1;
      continue;
    }
    try {
      await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/pulls/${pr.number}/merge`, {
        method: 'PUT',
        body: {
          merge_method: 'squash',
          commit_title: `${pr.title} (#${pr.number})`,
          commit_message: 'Fusion automatica: PR de Dependabot solo de librerias Maven (pom.xml), sin APIs de plataforma, con CI completo en verde.',
        },
      });
      console.log(`PR #${pr.number}: FUSIONADO automaticamente (squash).`);
      merged += 1;
    } catch (error) {
      console.error(`PR #${pr.number}: no se pudo fusionar: ${error.message}`);
    }
  }
  console.log(`Resumen: ${merged} PR(s) de ${dependabotPulls.length} elegible(s) para fusion${dryRun ? ' (dry-run)' : ''}.`);
}

const isDirectRun = process.argv[1] && /auto-merge-dependabot\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => {
    console.error(`auto-merge-dependabot: ${error.message}`);
    process.exit(1);
  });
}
