#!/usr/bin/env node
/**
 * Aplica la proteccion de rama recomendada para `main`.
 *
 * IMPORTANTE: en repositorios privados del plan GitHub Free esta API devuelve
 * HTTP 403 ("Upgrade to GitHub Pro or make this repository public"). El script
 * queda listo para ejecutarse cuando el repositorio tenga un plan que lo permita.
 *
 * Uso: GITHUB_TOKEN=... GITHUB_REPOSITORY=HyterServices/Stellar-Monitor node .github/scripts/apply-branch-protection.mjs
 * DRY_RUN=1 imprime el payload sin llamar a la API.
 */
import { repoContext, githubApi } from './lib/github.mjs';

// Label Gate y Review Bot quedan excluidos temporalmente: sus workflows
// pull_request_target fallan con startup_failure en este repositorio (incidencia
// de plataforma de GitHub, en gestion). Exigirlos bloquearia todos los PRs.
// Re-agregar cuando se resuelva la incidencia.
export const REQUIRED_CHECKS = [
  'Build & Tests (JDK 17)',
  'Compatibilidad Java 8',
  'Security Audit (OSV + Secret Scan)',
  'Scripts Self-Test',
];

export function buildProtectionPayload() {
  return {
    required_status_checks: {
      strict: true,
      contexts: REQUIRED_CHECKS,
    },
    enforce_admins: false,
    required_pull_request_reviews: {
      dismiss_stale_reviews: true,
      require_code_owner_reviews: true,
      required_approving_review_count: 1,
      require_last_push_approval: true,
    },
    restrictions: null,
    required_linear_history: true,
    allow_force_pushes: false,
    allow_deletions: false,
    block_creations: false,
    required_conversation_resolution: true,
    lock_branch: false,
    allow_fork_syncing: false,
  };
}

async function main() {
  const payload = buildProtectionPayload();
  if (process.env.DRY_RUN === '1') {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  const ctx = repoContext({});
  const branch = process.env.PROTECTED_BRANCH || 'main';
  try {
    const result = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/branches/${encodeURIComponent(branch)}/protection`, {
      method: 'PUT',
      body: payload,
    });
    console.log(`Proteccion aplicada a ${branch}: ${result.url}`);
  } catch (error) {
    if (error.status === 403) {
      console.error('La API rechazo la proteccion de rama (HTTP 403). En repositorios privados del plan GitHub Free esta funcion requiere GitHub Pro o un plan superior. Configura la proteccion desde Settings > Branches cuando este disponible.');
    }
    throw error;
  }
}

const isDirectRun = process.argv[1] && /apply-branch-protection\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => process.exit(1));
}
