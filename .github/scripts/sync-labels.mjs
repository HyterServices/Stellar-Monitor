#!/usr/bin/env node
/**
 * Sincroniza las etiquetas del repositorio con LABEL_DEFINITIONS.
 * Uso local/CI: GITHUB_TOKEN=... GITHUB_REPOSITORY=HyterServices/Stellar-Monitor node .github/scripts/sync-labels.mjs
 * Con PRUNE_LABELS=true elimina las etiquetas que no esten en el vocabulario controlado.
 */
import { githubApi, repoContext } from './lib/github.mjs';
import { LABEL_DEFINITIONS } from './labels-config.mjs';

export async function syncLabels({ prune = process.env.PRUNE_LABELS === 'true', dryRun = process.env.DRY_RUN === '1' } = {}) {
  const ctx = repoContext({});
  const existing = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/labels?per_page=100`);
  const byName = new Map(existing.map((l) => [l.name.toLowerCase(), l]));
  const created = [];
  const updated = [];
  const unchanged = [];
  const deleted = [];
  const allowed = new Set(LABEL_DEFINITIONS.map((l) => l.name.toLowerCase()));

  for (const def of LABEL_DEFINITIONS) {
    const current = byName.get(def.name.toLowerCase());
    if (!current) {
      created.push(def.name);
      if (!dryRun) {
        await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/labels`, {
          method: 'POST',
          body: { name: def.name, color: def.color, description: def.description },
        });
      }
      continue;
    }
    const sameColor = String(current.color || '').replace('#', '').toLowerCase() === def.color.toLowerCase();
    const sameDescription = (current.description || '') === def.description;
    if (sameColor && sameDescription && current.name === def.name) {
      unchanged.push(def.name);
      continue;
    }
    updated.push(def.name);
    if (!dryRun) {
      await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/labels/${encodeURIComponent(current.name)}`, {
        method: 'PATCH',
        body: { new_name: def.name, color: def.color, description: def.description },
      });
    }
  }

  if (prune) {
    for (const label of existing) {
      if (!allowed.has(label.name.toLowerCase())) {
        deleted.push(label.name);
        if (!dryRun) {
          await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/labels/${encodeURIComponent(label.name)}`, { method: 'DELETE' });
        }
      }
    }
  }

  return { total: LABEL_DEFINITIONS.length, created, updated, unchanged, deleted, dryRun, prune };
}

syncLabels()
  .then((result) => {
    console.log(JSON.stringify(result, null, 2));
  })
  .catch((error) => {
    console.error(`Error sincronizando etiquetas: ${error.message}`);
    process.exit(1);
  });
