#!/usr/bin/env node
/**
 * Crea una GitHub Release controlada:
 *  - Verifica que el tag y la release no existan (evita duplicados).
 *  - Extrae las notas de CHANGELOG.md para la version indicada.
 *  - Crea la release como borrador, adjunta los artefactos y la publica.
 *
 * Variables: VERSION, TAG (opcional), PRERELEASE (true/false), CHANGELOG_FILE,
 * RELEASE_ASSETS (lista separada por comas), GITHUB_TOKEN, GITHUB_REPOSITORY.
 * DRY_RUN=1 valida sin llamar a la API.
 */
import fs from 'node:fs';
import path from 'node:path';
import { repoContext, githubApi } from './lib/github.mjs';

export function extractChangelogSection(markdown, version) {
  const lines = String(markdown || '').split(/\r?\n/);
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const header = new RegExp(`^##\\s+\\[?v?${escaped}\\]?(?:\\s+-\\s+.*)?$`);
  const anyHeader = /^##\s+/;
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (header.test(lines[i].trim())) {
      start = i + 1;
      break;
    }
  }
  if (start === -1) {
    throw new Error(`CHANGELOG.md no contiene una seccion "## [${version}]".`);
  }
  const body = [];
  for (let i = start; i < lines.length; i += 1) {
    if (anyHeader.test(lines[i])) break;
    body.push(lines[i]);
  }
  // Quita definiciones de enlaces de referencia al final (lineas [x]: url).
  const cleaned = body.join('\n').replace(/^\[[^\]]+\]:\s+\S+.*$/gm, '').trim();
  if (!cleaned) {
    throw new Error(`La seccion de CHANGELOG para ${version} esta vacia.`);
  }
  return cleaned;
}

function normalizeVersion(version) {
  const v = String(version || '').trim().replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+$/.test(v)) {
    throw new Error(`Version invalida "${version}". Usa SemVer MAJOR.MINOR.PATCH (sin prefijo v, sin -SNAPSHOT).`);
  }
  return v;
}

/**
 * Host para subir adjuntos de releases. La API publica de GitHub (api.github.com)
 * responde 404 al subir adjuntos en este repositorio; el host de subidas
 * uploads.github.com es el endpoint oficial para ese paso.
 */
export function releaseUploadHost(apiUrl) {
  const base = String(apiUrl || 'https://api.github.com').replace(/\/$/, '');
  if (base === 'https://api.github.com') return 'https://uploads.github.com';
  return base;
}

async function main() {
  const dryRun = process.env.DRY_RUN === '1';
  const version = normalizeVersion(process.env.VERSION);
  const tag = `v${version}`;
  const prerelease = String(process.env.PRERELEASE || 'false').toLowerCase() === 'true';
  const changelogFile = process.env.CHANGELOG_FILE || 'CHANGELOG.md';
  const notes = extractChangelogSection(fs.readFileSync(changelogFile, 'utf8'), version);
  const assetPaths = String(process.env.RELEASE_ASSETS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (assetPaths.length === 0) throw new Error('RELEASE_ASSETS esta vacio.');
  const assets = assetPaths.map((p) => {
    if (!fs.existsSync(p)) throw new Error(`Artefacto no encontrado: ${p}`);
    const stat = fs.statSync(p);
    if (!stat.isFile() || stat.size === 0) throw new Error(`Artefacto invalido o vacio: ${p}`);
    return { path: p, name: path.basename(p), size: stat.size };
  });

  const body = [
    notes,
    '',
    '---',
    '',
    '### Artefactos',
    '',
    '| Archivo | Tamano |',
    '|---|---|',
    ...assets.map((a) => `| \`${a.name}\` | ${(a.size / 1024).toFixed(1)} KiB |`),
    '',
    `Version \`${version}\` generada desde \`main\` mediante el workflow manual de releases de HyterServices. Requiere Java 8+ en el servidor (el proyecto compila con \`--release 8\`).`,
    '',
    '> Verifica los cambios y prueba los artefactos en un entorno de staging antes de desplegarlos en produccion.',
  ].join('\n');

  if (dryRun) {
    console.log(JSON.stringify({ dryRun: true, version, tag, prerelease, notesLength: notes.length, assets: assets.map((a) => a.name) }, null, 2));
    return;
  }

  const ctx = repoContext({});
  const allowExistingTag = process.env.ALLOW_EXISTING_TAG === '1';
  const existingRef = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/git/ref/tags/${encodeURIComponent(tag)}`, { allowNotFound: true });
  if (existingRef && !allowExistingTag) throw new Error(`El tag ${tag} ya existe; no se crea una release duplicada.`);
  const existingRelease = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/releases/tags/${encodeURIComponent(tag)}`, { allowNotFound: true });
  if (existingRelease) throw new Error(`La release ${tag} ya existe; no se crea una release duplicada.`);

  let release = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/releases`, {
    method: 'POST',
    body: {
      tag_name: tag,
      name: `Stellar-Monitor ${tag}`,
      body,
      draft: true,
      prerelease,
    },
  });
  console.log(`Borrador de release creado (id ${release.id}).`);

  try {
    const uploaded = [];
    const uploadHost = releaseUploadHost(ctx.apiUrl);
    for (const asset of assets) {
      const data = fs.readFileSync(asset.path);
      const res = await fetch(`${uploadHost}/repos/${ctx.owner}/${ctx.repo}/releases/${release.id}/assets?name=${encodeURIComponent(asset.name)}`, {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${ctx.token}`,
          'Content-Type': 'application/octet-stream',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'HyterServices-Stellar-Release',
        },
        body: data,
      });
      const text = await res.text();
      if (!res.ok) {
        throw new Error(`No se pudo adjuntar ${asset.name}: HTTP ${res.status} ${text.slice(0, 200)}`);
      }
      const info = JSON.parse(text);
      uploaded.push({ name: info.name, size: info.size, url: info.browser_download_url });
      console.log(`Adjuntado ${info.name} (${info.size} bytes).`);
    }

    release = await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/releases/${release.id}`, {
      method: 'PATCH',
      body: {
        draft: false,
        prerelease,
        make_latest: prerelease ? 'false' : 'true',
      },
    });
    const result = {
      version,
      tag,
      prerelease,
      name: release.name,
      url: release.html_url,
      publishedAt: release.published_at,
      notesExcerpt: notes.slice(0, 900),
      assets: uploaded,
    };
    fs.writeFileSync(process.env.RELEASE_RESULT_PATH || 'release-result.json', `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    console.log(`Release ${tag} publicada: ${release.html_url}`);
  } catch (error) {
    // Limpieza: si algo falla antes de publicar, se elimina el borrador para no dejar basura.
    try {
      await githubApi(ctx, `/repos/${ctx.owner}/${ctx.repo}/releases/${release.id}`, { method: 'DELETE' });
      console.error('El borrador de release fue eliminado tras el fallo.');
    } catch (cleanupError) {
      console.error(`No se pudo eliminar el borrador de release: ${cleanupError.message}`);
    }
    throw error;
  }
}

const isDirectRun = process.argv[1] && /create-release\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  main().catch((error) => {
    console.error(`Error creando la release: ${error.message}`);
    process.exit(1);
  });
}
