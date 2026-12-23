#!/usr/bin/env node
/**
 * Autopruebas de los scripts de .github/scripts (sin dependencias externas).
 * Se ejecutan en local y en CI (job "Scripts Self-Test") para validar la logica
 * de etiquetas, analisis de PRs, releases y notificaciones sin tocar GitHub.
 *
 * Uso: node .github/scripts/selftest.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LABEL_DEFINITIONS,
  CLASSIFICATION_LABELS,
  STATE_LABELS,
  evaluateLabels,
  suggestLabels,
  checkCoherence,
  normalizeLabel,
} from './labels-config.mjs';
import {
  extractAddedLines,
  scanTextForSecrets,
  scanPatchForSecrets,
  scanWorkflowChanges,
  analyzePr,
  computeVerdict,
  isTrustedAuthor,
} from './pr-analysis.mjs';
import { normalizeWebhookUrl, validateWebhookUrl, buildEmbed, sendDiscord, resolveWebhookUrl, WEBHOOK_CHANGES_ENV, WEBHOOK_LOGS_ENV, COLORS } from './lib/discord.mjs';
import { extractChangelogSection, releaseUploadHost } from './create-release.mjs';
import { parseMavenDeps } from './security-scan.mjs';
import { buildProtectionPayload, REQUIRED_CHECKS } from './apply-branch-protection.mjs';
import { buildPrEmbed } from './notify-pr.mjs';
import { buildReviewEmbed } from './notify-review.mjs';
import { buildCiEmbed, isCompilationFailureLog, extractCompileErrorSnippet, stripAnsi } from './notify-ci.mjs';
import { cleanMarkdown, extractSection, changelogCategory, detectModules, buildTestGuidance, buildChangelogEmbed } from './notify-changelog.mjs';
import { evaluateAutoMerge, latestCheckRunsByname, REQUIRED_CHECKS as AUTO_MERGE_CHECKS } from './auto-merge-dependabot.mjs';
import { buildSyntheticEvent } from './synthesize-pr-event.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL  ${name}: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// Etiquetas
// ---------------------------------------------------------------------------
const REQUIRED_LABELS = [
  'feature', 'enhancement', 'improvement', 'bug', 'bug-fixed', 'fix', 'hotfix',
  'security', 'vulnerability', 'performance', 'optimization', 'refactor',
  'code-quality', 'dependencies', 'documentation', 'tests', 'build', 'ci/cd',
  'breaking-change', 'duplicate', 'invalid',
  'needs-review', 'needs-changes', 'blocked', 'approved',
];

await test('labels.json contiene exactamente las 25 etiquetas requeridas', () => {
  assert.equal(LABEL_DEFINITIONS.length, 25);
  assert.deepEqual(LABEL_DEFINITIONS.map((l) => l.name), REQUIRED_LABELS);
  assert.equal(CLASSIFICATION_LABELS.length, 21);
  assert.deepEqual(STATE_LABELS, ['needs-review', 'needs-changes', 'blocked', 'approved']);
  for (const l of LABEL_DEFINITIONS) {
    assert.match(l.color, /^[0-9A-F]{6}$/);
    assert.ok(l.description.length > 5);
    assert.ok(['classification', 'state'].includes(l.type));
  }
  assert.equal(new Set(LABEL_DEFINITIONS.map((l) => l.name)).size, 25);
});

await test('evaluateLabels: sin etiquetas falla', () => {
  const r = evaluateLabels([]);
  assert.equal(r.valid, false);
  assert.match(r.errors[0], /ninguna etiqueta/);
});

await test('evaluateLabels: solo etiquetas de estado no cuentan como clasificacion', () => {
  for (const state of STATE_LABELS) {
    const r = evaluateLabels([state]);
    assert.equal(r.valid, false, `estado ${state} no debe contar`);
    assert.equal(r.classification.length, 0);
    assert.equal(r.state.length, 1);
  }
});

await test('evaluateLabels: una clasificacion valida es suficiente', () => {
  for (const label of CLASSIFICATION_LABELS) {
    const r = evaluateLabels([label]);
    assert.equal(r.valid, true, `${label} deberia ser valida`);
  }
});

await test('evaluateLabels: etiqueta desconocida no cuenta como clasificacion', () => {
  const r = evaluateLabels(['question', 'java', 'help wanted']);
  assert.equal(r.valid, false);
  assert.equal(r.unknown.length, 3);
});

await test('evaluateLabels: combinaciones contradictorias fallan', () => {
  const pairs = [
    ['bug', 'feature'],
    ['bug-fixed', 'enhancement'],
    ['fix', 'feature'],
    ['hotfix', 'enhancement'],
    ['refactor', 'feature'],
    ['duplicate', 'bug'],
    ['duplicate', 'invalid'],
    ['invalid', 'documentation'],
    ['approved', 'blocked'],
    ['approved', 'needs-changes'],
    ['approved', 'needs-review'],
    ['needs-review', 'needs-changes'],
    ['needs-review', 'blocked'],
  ];
  for (const pair of pairs) {
    const r = evaluateLabels(pair);
    assert.equal(r.valid, false, `${pair.join(' + ')} deberia ser contradictoria`);
    assert.ok(r.conflicts.length >= 1);
  }
});

await test('evaluateLabels: combinaciones compatibles pasan', () => {
  for (const pair of [
    ['bug', 'bug-fixed'],
    ['security', 'feature'],
    ['breaking-change', 'feature'],
    ['dependencies', 'ci/cd'],
    ['feature', 'documentation'],
    ['feature', 'approved'],
  ]) {
    assert.equal(evaluateLabels(pair).valid, true, `${pair.join(' + ')} no deberia ser contradictoria`);
  }
});

await test('evaluateLabels: normaliza mayusculas y espacios', () => {
  const r = evaluateLabels(['  Bug ', 'FEATURE']);
  assert.equal(r.valid, false);
  assert.equal(normalizeLabel('  Bug '), 'bug');
});

await test('suggestLabels sugiere por rutas y no duplica', () => {
  assert.deepEqual(suggestLabels([{ filename: 'README.md' }, { filename: 'docs/guia.md' }]), ['documentation']);
  assert.deepEqual(suggestLabels([{ filename: 'api/src/test/java/A.java' }]), ['tests']);
  assert.ok(suggestLabels([{ filename: 'pom.xml' }]).includes('dependencies'));
  assert.ok(suggestLabels([{ filename: '.github/workflows/build.yml' }]).includes('ci/cd'));
  assert.deepEqual(suggestLabels([]), []);
});

await test('checkCoherence detecta documentacion sin etiqueta documentation', () => {
  const r = checkCoherence([{ filename: 'README.md' }], ['feature']);
  assert.equal(r.review.length, 1);
  assert.match(r.review[0], /documentation/);
  const ok = checkCoherence([{ filename: 'README.md' }], ['documentation']);
  assert.equal(ok.review.length, 0);
  const codeNoLabel = checkCoherence([{ filename: 'api/src/main/java/X.java' }], ['documentation']);
  assert.equal(codeNoLabel.review.length, 1);
});

// ---------------------------------------------------------------------------
// Analisis de PR: secretos, archivos y workflows
// ---------------------------------------------------------------------------
const fakeGithubToken = ['gh', 'p', '_', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'].join('');
const fakeDiscordHook = ['https://discord.com/api/', 'webhooks/', '123456789012345678', '/', 'aBcDeFgHiJkLmNoPqRsTuVwXyZ012345'].join('');
const fakeCredentialLine = ['pass', 'word = "', 'S3cr3tValue!23', '"'].join('');

await test('scanTextForSecrets detecta tokens GitHub y webhooks Discord sin exponer valores', () => {
  const hits1 = scanTextForSecrets(`const t = "${fakeGithubToken}";`);
  assert.ok(hits1.some((h) => h.id === 'github-pat'));
  assert.ok(!JSON.stringify(hits1).includes(fakeGithubToken), 'el hallazgo no debe contener el valor');
  const hits2 = scanTextForSecrets(`hook: ${fakeDiscordHook}`);
  assert.ok(hits2.some((h) => h.id === 'discord-webhook'));
  assert.ok(!JSON.stringify(hits2).includes(fakeDiscordHook));
});

await test('scanTextForSecrets detecta credenciales genericas y respeta placeholders', () => {
  assert.ok(scanTextForSecrets(fakeCredentialLine).some((h) => h.id === 'generic-credential'));
  for (const placeholder of ['changeme', 'your_token_here', '${REDIS_PASSWORD}', '<password>', 'xxxxxxxx']) {
    const line = ['pass', 'word = "', placeholder, '"'].join('');
    assert.equal(scanTextForSecrets(line).length, 0, `placeholder no deberia marcarse: ${placeholder}`);
  }
  assert.equal(scanTextForSecrets('String redisPassword = System.getenv("REDIS_PASSWORD");').length, 0);
});

await test('extractAddedLines numera lineas y omite eliminadas', () => {
  const patch = '@@ -10,3 +10,4 @@\n contexto\n-eliminada\n+primera\n+segunda\n contexto2';
  const lines = extractAddedLines(patch);
  assert.deepEqual(lines, [
    { lineNumber: 11, text: 'primera' },
    { lineNumber: 12, text: 'segunda' },
  ]);
});

await test('scanPatchForSecrets marca la linea anadida correcta', () => {
  const patch = `@@ -1,2 +1,3 @@\n linea\n+${fakeCredentialLine}\n+linea normal`;
  const hits = scanPatchForSecrets('config.yml', patch);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 2);
  assert.equal(hits[0].file, 'config.yml');
});

await test('scanWorkflowChanges bloquea acciones sin SHA, write-all y secretos en run', () => {
  const unpinned = scanWorkflowChanges('.github/workflows/x.yml', '@@ -1 +1 @@\n+      - uses: actions/checkout@v7');
  assert.ok(unpinned.blocking.some((b) => b.id === 'workflow-unpinned-action'));
  const pinned = scanWorkflowChanges('.github/workflows/x.yml', '@@ -1 +1 @@\n+      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7');
  assert.equal(pinned.blocking.length, 0);
  const local = scanWorkflowChanges('.github/workflows/x.yml', '@@ -1 +1 @@\n+      - uses: ./.github/actions/local');
  assert.equal(local.blocking.length, 0);
  const writeAll = scanWorkflowChanges('.github/workflows/x.yml', '@@ -1 +1 @@\n+permissions: write-all');
  assert.ok(writeAll.blocking.some((b) => b.id === 'workflow-write-all'));
  const inline = scanWorkflowChanges('.github/workflows/x.yml', '@@ -1 +1 @@\n+        run: echo ${{ secrets.TOKEN }}');
  assert.ok(inline.blocking.some((b) => b.id === 'workflow-secret-interpolation'));
  const multiline = scanWorkflowChanges('.github/workflows/x.yml', '@@ -1 +3 @@\n+        run: |\n+          echo "${{ secrets.TOKEN }}"\n+        env:\n+          X: ${{ secrets.OK }}');
  assert.equal(multiline.blocking.filter((b) => b.id === 'workflow-secret-interpolation').length, 1);
  const safeEnv = scanWorkflowChanges('.github/workflows/x.yml', '@@ -1 +1 @@\n+          DISCORD_WEBHOOK_URL: ${{ secrets.DISCORD_WEBHOOK_URL }}');
  assert.equal(safeEnv.blocking.length, 0);
});

await test('scanWorkflowChanges avisa de pull_request_target e interpolacion no confiable', () => {
  const r = scanWorkflowChanges('.github/workflows/x.yml', '@@ -1 +2 @@\n+on: pull_request_target\n+  run: echo ${{ github.event.pull_request.title }}');
  assert.ok(r.review.some((x) => x.id === 'workflow-pull-request-target'));
  assert.ok(r.review.some((x) => x.id === 'workflow-untrusted-interpolation'));
});

function makePr(overrides = {}) {
  return {
    number: 42,
    title: 'docs: actualizar guia de configuracion',
    body: 'Se actualiza la documentacion de configuracion y comandos para aclarar el uso de Redis y el mantenimiento global en redes grandes.',
    labels: [{ name: 'documentation' }],
    user: { login: 'colaborador' },
    author_association: 'FIRST_TIME_CONTRIBUTOR',
    draft: false,
    head: { sha: 'a'.repeat(40), ref: 'docs/guia', repo: { full_name: 'colaborador/Stellar-Monitor' } },
    base: { ref: 'main', repo: { full_name: 'HyterServices/Stellar-Monitor' } },
    ...overrides,
  };
}

const docsOnlyFiles = [
  { filename: 'README.md', status: 'modified', additions: 5, deletions: 1, changes: 6, patch: '@@ -1,2 +1,4 @@\n # Stellar\n+Documentacion nueva\n+Mas documentacion' },
];

await test('analyzePr: PR de documentacion bien descrito y etiquetado es Listo para revisión', () => {
  const analysis = analyzePr({ pr: makePr(), files: docsOnlyFiles, trusted: false });
  assert.equal(analysis.blocking.length, 0);
  assert.equal(analysis.needsChanges.length, 0);
  assert.equal(analysis.review.length, 0);
  assert.equal(computeVerdict(analysis), 'Listo para revisión');
});

await test('analyzePr: PR sin descripcion util es Faltan cambios', () => {
  const pr = makePr({ body: '<!-- plantilla -->\n## Resumen\n- [x] He leido CONTRIBUTING.md' });
  const analysis = analyzePr({ pr, files: docsOnlyFiles, trusted: false });
  assert.ok(analysis.needsChanges.some((n) => n.id === 'description-missing'));
  assert.equal(computeVerdict(analysis), 'Faltan cambios');
});

await test('analyzePr: PR vacio es Faltan cambios', () => {
  const analysis = analyzePr({ pr: makePr(), files: [], trusted: false });
  assert.ok(analysis.needsChanges.some((n) => n.id === 'empty-pr'));
});

await test('analyzePr: secreto en el diff es Bloqueado y no expone el valor', () => {
  const files = [{
    filename: 'api/src/main/java/X.java',
    status: 'modified', additions: 1, deletions: 0, changes: 1,
    patch: `@@ -1 +1,2 @@\n+const token = "${fakeGithubToken}";`,
  }];
  const pr = makePr({ title: 'fix: algo', labels: [{ name: 'fix' }], author_association: 'CONTRIBUTOR' });
  const analysis = analyzePr({ pr, files, trusted: true });
  assert.equal(analysis.securityFindings.length, 1);
  assert.ok(analysis.blocking.some((b) => b.id === 'secret-github-pat'));
  assert.equal(computeVerdict(analysis), 'Bloqueado');
  assert.ok(!JSON.stringify(analysis).includes(fakeGithubToken));
});

await test('analyzePr: colaborador externo no puede tocar workflows; mantenedor si (con avisos)', () => {
  const files = [{
    filename: '.github/workflows/build.yml',
    status: 'modified', additions: 1, deletions: 0, changes: 1,
    patch: '@@ -1 +1,2 @@\n+      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7',
  }];
  const external = analyzePr({ pr: makePr({ title: 'ci: prueba', labels: [{ name: 'ci/cd' }] }), files, trusted: false });
  assert.ok(external.blocking.some((b) => b.id === 'external-sensitive-file'));
  const maintainer = analyzePr({ pr: makePr({ title: 'ci: prueba', labels: [{ name: 'ci/cd' }], author_association: 'MEMBER' }), files, trusted: true });
  assert.equal(maintainer.blocking.length, 0);
  assert.ok(maintainer.warnings.some((w) => w.id === 'maintainer-sensitive-file'));
});

await test('analyzePr: binarios, archivos de credenciales y cambios de workflow inseguros se bloquean', () => {
  const binary = analyzePr({ pr: makePr({ title: 'build: jar', labels: [{ name: 'build' }] }), files: [{ filename: 'api/lib/vspigot-server.jar', status: 'modified', additions: 0, deletions: 0, changes: 0 }], trusted: true });
  assert.ok(binary.blocking.some((b) => b.id === 'binary-file'));
  const envFile = analyzePr({ pr: makePr({ title: 'chore: env', labels: [{ name: 'fix' }] }), files: [{ filename: '.env', status: 'added', additions: 1, deletions: 0, changes: 1, patch: '@@ -0,0 +1 @@\n+X=1' }], trusted: true });
  assert.ok(envFile.blocking.some((b) => b.id === 'credential-file'));
  const wf = analyzePr({
    pr: makePr({ title: 'ci: cambio', labels: [{ name: 'ci/cd' }], author_association: 'MEMBER' }),
    files: [{ filename: '.github/workflows/z.yml', status: 'added', additions: 1, deletions: 0, changes: 1, patch: '@@ -0,0 +1 @@\n+      - uses: some/action@main' }],
    trusted: true,
  });
  assert.ok(wf.blocking.some((b) => b.id === 'workflow-unpinned-action'));
});

await test('analyzePr: intencion "solo documentacion" con cambios de codigo requiere revision', () => {
  const files = [{ filename: 'proxy/src/main/java/X.java', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1,2 @@\n+// cambio' }];
  const pr = makePr({
    title: 'docs: solo documentacion',
    body: 'Este cambio es solo documentacion segun la descripcion del autor, pero toca codigo fuente.',
    labels: [{ name: 'documentation' }],
  });
  const analysis = analyzePr({ pr, files, trusted: false });
  assert.ok(analysis.review.some((r) => r.id === 'intent-mismatch-docs'));
  assert.equal(computeVerdict(analysis), 'Revisar a mano');
});

await test('analyzePr: etiquetas incoherentes con las rutas modificadas generan revision', () => {
  const pr = makePr({ labels: [{ name: 'fix' }], body: 'Se corrige la documentacion de configuracion y comandos para aclarar el uso de Redis.' });
  const analysis = analyzePr({ pr, files: docsOnlyFiles, trusted: false });
  assert.ok(analysis.review.some((r) => r.id === 'label-coherence'));
  assert.equal(computeVerdict(analysis), 'Revisar a mano');
});

await test('isTrustedAuthor: miembros/colaboradores y Dependabot interno son confiables; forks no', () => {
  assert.equal(isTrustedAuthor({ author_association: 'OWNER' }), true);
  assert.equal(isTrustedAuthor({ author_association: 'COLLABORATOR' }), true);
  assert.equal(isTrustedAuthor({ author_association: 'NONE', user: { login: 'externo' } }), false);
  assert.equal(isTrustedAuthor({ author_association: 'NONE', user: { login: 'dependabot[bot]' }, head: { repo: { full_name: 'HyterServices/Stellar-Monitor' } }, base: { repo: { full_name: 'HyterServices/Stellar-Monitor' } } }), true);
  assert.equal(isTrustedAuthor({ author_association: 'NONE', user: { login: 'dependabot[bot]' }, head: { repo: { full_name: 'otro/Stellar-Monitor' } }, base: { repo: { full_name: 'HyterServices/Stellar-Monitor' } } }), false);
});

// ---------------------------------------------------------------------------
// Discord y release
// ---------------------------------------------------------------------------
await test('normalizeWebhookUrl quita /github y validateWebhookUrl valida el formato', () => {
  assert.equal(normalizeWebhookUrl(`${fakeDiscordHook}/github`), fakeDiscordHook);
  assert.equal(normalizeWebhookUrl(`${fakeDiscordHook}/`), fakeDiscordHook);
  assert.equal(validateWebhookUrl(fakeDiscordHook), true);
  assert.equal(validateWebhookUrl('https://example.com/api/webhooks/1/x'), false);
  assert.equal(validateWebhookUrl('http://discord.com/api/webhooks/1/x'), false);
});

await test('resolveWebhookUrl prioriza el canal pedido y cae al siguiente configurado', () => {
  const prevChanges = process.env[WEBHOOK_CHANGES_ENV];
  const prevLogs = process.env[WEBHOOK_LOGS_ENV];
  const logsHook = fakeDiscordHook.replace('123456789012345678', '987654321098765432');
  try {
    delete process.env[WEBHOOK_CHANGES_ENV];
    delete process.env[WEBHOOK_LOGS_ENV];
    assert.equal(resolveWebhookUrl(WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV), '');
    process.env[WEBHOOK_CHANGES_ENV] = fakeDiscordHook;
    assert.equal(resolveWebhookUrl(WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV), fakeDiscordHook);
    process.env[WEBHOOK_LOGS_ENV] = `${logsHook}/github`;
    assert.equal(resolveWebhookUrl(WEBHOOK_LOGS_ENV, WEBHOOK_CHANGES_ENV), logsHook);
    assert.equal(resolveWebhookUrl(WEBHOOK_CHANGES_ENV, WEBHOOK_LOGS_ENV), fakeDiscordHook);
  } finally {
    if (prevChanges === undefined) delete process.env[WEBHOOK_CHANGES_ENV]; else process.env[WEBHOOK_CHANGES_ENV] = prevChanges;
    if (prevLogs === undefined) delete process.env[WEBHOOK_LOGS_ENV]; else process.env[WEBHOOK_LOGS_ENV] = prevLogs;
  }
});

await test('buildEmbed tiene identidad HyterServices, limites y campos vacios filtrados', () => {
  const embed = buildEmbed({
    title: 'Titulo',
    description: 'Desc',
    color: COLORS.brand,
    fields: [{ name: 'A', value: '1', inline: true }, { name: 'B', value: '', inline: true }, { name: 'C', value: 'x'.repeat(2000) }],
  });
  assert.equal(embed.author.name, 'HyterServices');
  assert.equal(embed.author.url, 'https://github.com/HyterServices');
  assert.equal(embed.fields.length, 2);
  assert.ok(embed.fields[1].value.length <= 1024);
  assert.ok(embed.footer.text.includes('Stellar-Monitor'));
});

await test('sendDiscord falla con error claro si no hay webhook configurado (sin red)', async () => {
  await assert.rejects(() => sendDiscord({ embed: buildEmbed({ title: 'x' }), webhookUrl: '' }), /DISCORD_WEBHOOK_URL/);
  await assert.rejects(() => sendDiscord({ embed: buildEmbed({ title: 'x' }), webhookUrl: 'https://example.com/hook' }), /formato/);
});

await test('notify-pr genera embeds para opened, synchronize, review_requested y closed/merged', () => {
  const basePr = {
    number: 12, title: 'docs: aclarar comandos', html_url: 'https://github.com/HyterServices/Stellar-Monitor/pull/12',
    user: { login: 'externo', html_url: 'https://github.com/externo' },
    body: 'Descripcion de prueba suficientemente larga para el ejemplo de la notificacion de Discord.',
    labels: [{ name: 'documentation' }],
    head: { ref: 'docs', label: 'externo:docs', sha: 'abcdef1234567890', repo: { full_name: 'externo/Stellar-Monitor' } },
    base: { ref: 'main', repo: { full_name: 'HyterServices/Stellar-Monitor' } },
    draft: false,
  };
  const ev = (action, extra = {}, prExtra = {}) => ({ action, repository: { full_name: 'HyterServices/Stellar-Monitor' }, pull_request: { ...basePr, ...prExtra }, ...extra });
  assert.match(buildPrEmbed(ev('opened')).title, /Nuevo PR #12/);
  assert.match(buildPrEmbed(ev('synchronize')).description, /nuevos commits/);
  assert.match(buildPrEmbed(ev('ready_for_review')).title, /listo para revision/);
  assert.match(buildPrEmbed(ev('review_requested', { requested_reviewer: { login: 'DsDifo-beep' } })).title, /Revision solicitada/);
  const merged = buildPrEmbed(ev('closed', {}, { merged: true, merged_by: { login: 'DsDifo-beep' }, merge_commit_sha: '1234567890' }));
  assert.match(merged.title, /integrado en main/);
  assert.match(buildPrEmbed(ev('closed', {}, { merged: false })).title, /cerrado sin integrar/);
  assert.equal(buildPrEmbed(ev('labeled')), null);
});

await test('notify-review genera embeds para los cuatro veredictos', () => {
  const base = {
    verdict: 'Listo para revisión',
    runUrl: 'https://github.com/HyterServices/Stellar-Monitor/actions/runs/1',
    pr: { number: 5, title: 'Docs', url: 'https://github.com/HyterServices/Stellar-Monitor/pull/5', author: 'externo', authorAssociation: 'NONE', isFork: true, labels: ['documentation'], additions: 2, deletions: 1, changedFiles: 1 },
    counts: { blocking: 0, needsChanges: 0, review: 0, warnings: 0, securityFindings: 0 },
    blocking: [], needsChanges: [], review: [], warnings: [],
  };
  assert.match(buildReviewEmbed(base).title, /Listo para revision/);
  assert.match(buildReviewEmbed({ ...base, verdict: 'Faltan cambios', needsChanges: [{ message: 'falta descripcion' }] }).title, /Faltan cambios/);
  const blocked = buildReviewEmbed({ ...base, verdict: 'Bloqueado', blocking: [{ message: 'posible secreto' }], counts: { ...base.counts, blocking: 1, securityFindings: 1 } });
  assert.match(blocked.title, /Bloqueado/);
  assert.ok(blocked.fields.some((f) => f.name.includes('Seguridad')));
  assert.match(buildReviewEmbed({ ...base, verdict: 'Revisar a mano', review: [{ message: 'revisar' }] }).title, /Revisar a mano/);
});

await test('notify-ci genera embeds de exito/fallo/seguridad e ignora eventos no vigilados', async () => {
  const ctx = { owner: 'HyterServices', repo: 'Stellar-Monitor', serverUrl: 'https://github.com' };
  const run = (over = {}) => ({
    name: 'CI · Build & Tests', event: 'pull_request', conclusion: 'success', head_branch: 'feat', head_sha: 'abcdef1234567890',
    html_url: 'https://github.com/HyterServices/Stellar-Monitor/actions/runs/1', pull_requests: [{ number: 7 }], actor: { login: 'externo' },
    ...over,
  });
  assert.match((await buildCiEmbed(ctx, { workflow_run: run() })).title, /Validaciones superadas/);
  assert.match((await buildCiEmbed(ctx, { workflow_run: run({ conclusion: 'failure' }) })).title, /Validaciones fallidas/);
  const sec = await buildCiEmbed(ctx, { workflow_run: run({ name: 'Security · Audit', conclusion: 'failure' }) });
  assert.match(sec.title, /Alerta de seguridad/);
  assert.equal(await buildCiEmbed(ctx, { workflow_run: run({ name: 'Security · Audit', event: 'schedule', conclusion: 'success' }) }), null);
  assert.equal(await buildCiEmbed(ctx, { workflow_run: run({ name: 'Otro workflow' }) }), null);
});

await test('notify-ci detecta errores de compilacion, extrae extracto sin ANSI y los distingue de tests fallidos', async () => {
  const compileLog = [
    '2026-12-22T19:00:00.0000000Z [INFO] BUILD FAILURE',
    '2026-12-22T19:00:00.0000001Z [ERROR] Failed to execute goal org.apache.maven.plugins:maven-compiler-plugin:3.13.0:compile (default-compile) on project stellar-api: Compilation failure',
    '2026-12-22T19:00:00.0000002Z [ERROR] /home/runner/work/x/api/src/main/java/X.java:[12,5] cannot find symbol',
    '2026-12-22T19:00:00.0000003Z   symbol:   class Missing',
    '2026-12-22T19:00:00.0000004Z   location: class X',
    '2026-12-22T19:00:00.0000005Z [ERROR] -> [Help 1]',
  ].join('\n');
  assert.equal(isCompilationFailureLog(compileLog), true);
  const snippet = extractCompileErrorSnippet(`\u001b[31m${compileLog}\u001b[0m`);
  assert.match(snippet, /Compilation failure/);
  assert.match(snippet, /X\.java:\[12,5\] cannot find symbol/);
  assert.match(snippet, /symbol:\s+class Missing/);
  assert.ok(!snippet.includes('\u001b'));
  assert.equal(stripAnsi('\u001b[31mrojo\u001b[0m'), 'rojo');

  const testLog = [
    '2026-12-22T19:00:00.0000000Z [ERROR] Tests run: 5, Failures: 1, Errors: 0, Skipped: 0',
    '2026-12-22T19:00:00.0000001Z [ERROR] Failed to execute goal org.apache.maven.plugins:maven-surefire-plugin:3.2.5:test (default-test) on project stellar-api',
  ].join('\n');
  assert.equal(isCompilationFailureLog(testLog), false);
  assert.equal(extractCompileErrorSnippet(testLog), '');

  const ctx = { owner: 'HyterServices', repo: 'Stellar-Monitor', serverUrl: 'https://github.com' };
  const run = (over = {}) => ({
    name: 'CI · Build & Tests', event: 'pull_request', conclusion: 'failure', head_branch: 'feat', head_sha: 'abcdef1234567890',
    html_url: 'https://github.com/HyterServices/Stellar-Monitor/actions/runs/1', pull_requests: [{ number: 7 }], actor: { login: 'externo' },
    ...over,
  });
  const embed = await buildCiEmbed(
    ctx,
    { workflow_run: run() },
    { inspectLogs: false, compileFailure: { compileError: true, job: 'Build & Tests (JDK 17)', snippet } }
  );
  assert.match(embed.title, /Error de compilacion/);
  assert.ok(embed.fields.some((f) => /Error de compilacion/.test(f.name) && f.value.includes('cannot find symbol')));

  const generic = await buildCiEmbed(ctx, { workflow_run: run() }, { inspectLogs: false });
  assert.match(generic.title, /Validaciones fallidas/);
  assert.ok(!generic.fields.some((f) => /Error de compilacion/.test(f.name)));
});

await test('notify-changelog limpia markdown y extrae secciones por titulo (con acentos)', () => {
  const body = [
    '## Resumen',
    '<!-- pista de plantilla -->',
    'Los spawners de zona ahora esperan al switch y a la luna de sangre.',
    '',
    '## Motivación y contexto',
    'Esto no debe aparecer.',
    '',
    '## Cómo se probó',
    '- [x] Leí CONTRIBUTING.md',
    'con `Switch: world.x` apagado no aparece nada; al prenderlo, salen bichos.',
    '',
    '## Checklist',
    '- [x] otro',
  ].join('\n');
  assert.match(extractSection(body, 'Resumen'), /spawners de zona/);
  assert.ok(!cleanMarkdown(extractSection(body, 'Resumen')).includes('plantilla'), 'la pista HTML no debe salir en el limpio');
  assert.match(extractSection(body, 'Cómo se probó'), /Switch: world\.x/);
  assert.ok(!extractSection(body, 'Como se probo').includes('Motivación'));
  const clean = cleanMarkdown('## Subtitulo\n- [x] tachado\n- item uno\n> cita\nnormal');
  assert.ok(!clean.includes('[x]'));
  assert.match(clean, /• item uno/);
  assert.match(clean, /normal/);
});

await test('notify-changelog categoriza por etiquetas y detecta modulos', () => {
  assert.equal(changelogCategory(['feature']).emoji, '✨');
  assert.equal(changelogCategory(['fix', 'ci/cd']).word, 'Corregido');
  assert.equal(changelogCategory(['dependencies']).word, 'Mantenimiento');
  assert.equal(changelogCategory(['security']).emoji, '🔒');
  assert.equal(changelogCategory(['tests']).word, 'Pruebas');
  assert.equal(changelogCategory([]).word, 'Integrado');
  assert.equal(changelogCategory(['breaking-change']).emoji, '💥');
  const mods = detectModules([{ filename: 'proxy/src/main/java/X.java' }, { filename: 'spigot/pom.xml' }, { filename: 'README.md' }]);
  assert.ok(mods.includes('proxy') && mods.includes('spigot') && mods.includes('documentación'));
  assert.ok(!mods.includes('api'));
});

await test('notify-changelog arma el embed con que cambio y que probar', () => {
  const pr = {
    number: 99,
    html_url: 'https://github.com/HyterServices/Stellar-Monitor/pull/99',
    title: 'feat: spawners de zona con switch',
    body: '## Resumen\nLos spawners de zona esperan al switch y a la luna de sangre.\n\n## Cómo se probó\nBajar al Nether con el switch apagado y prenderlo con el comando.',
    labels: [{ name: 'feature' }],
    user: { login: 'DsDifo-beep' },
    merged_by: { login: 'DsDifo-beep' },
    merge_commit_sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  };
  const files = [{ filename: 'api/src/main/java/X.java' }, { filename: 'proxy/src/main/java/Y.java' }];
  const embed = buildChangelogEmbed({ pr, files, repoName: 'Stellar-Monitor' });
  assert.equal(embed.title, '✨ Nuevo · Stellar-Monitor');
  assert.match(embed.description, /spawners de zona esperan/);
  const probar = embed.fields.find((f) => f.name.includes('Qué probar'));
  assert.ok(probar, 'debe existir el campo de que probar');
  assert.match(probar.value, /Bajar al Nether/);
  assert.match(probar.value, /stellar-api, stellar-proxy/);
  assert.ok(embed.fields.some((f) => f.name === 'Pull Request' && f.value.includes('#99')));
});

await test('notify-changelog oculta el contenido si el PR trae un patron de secreto', () => {
  const pr = {
    number: 100,
    html_url: 'https://github.com/HyterServices/Stellar-Monitor/pull/100',
    title: 'docs: ejemplo',
    body: `## Resumen\nUsa este token: ${fakeGithubToken}\n\n## Cómo se probó\nnada`,
    labels: [{ name: 'documentation' }],
    user: { login: 'DsDifo-beep' },
    merged_by: { login: 'DsDifo-beep' },
    merge_commit_sha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  };
  const embed = buildChangelogEmbed({ pr, files: [{ filename: 'README.md' }], repoName: 'Stellar-Monitor' });
  assert.ok(!JSON.stringify(embed).includes(fakeGithubToken), 'no debe exponer el secreto');
  assert.match(embed.description, /omitió/i);
});

await test('auto-merge: PR de Dependabot solo-pom con CI verde es elegible', () => {
  const pr = { user: { login: 'dependabot[bot]' }, labels: [{ name: 'dependencies' }], draft: false, mergeable: true };
  const files = [{ filename: 'pom.xml', patch: '@@ -1 +1 @@\n-<version>2.8.9</version>\n+<version>2.15.0</version>' }];
  const checkRuns = AUTO_MERGE_CHECKS.map((name) => ({ name, status: 'completed', conclusion: 'success', started_at: '2026-01-01T00:00:00Z' }));
  const statuses = [{ context: 'stellar/review', state: 'success' }, { context: 'stellar/label-gate', state: 'success' }];
  const r = evaluateAutoMerge({ pr, files, checkRuns, statuses });
  assert.equal(r.eligible, true);
  assert.deepEqual(r.reasons, []);
});

await test('auto-merge: rechaza si el diff toca BungeeCord/vspigot/system aunque este verde', () => {
  const pr = { user: { login: 'dependabot[bot]' }, labels: [{ name: 'dependencies' }], draft: false, mergeable: true };
  const files = [{ filename: 'proxy/pom.xml', patch: '@@ -1 +1 @@\n-<version>1.12-SNAPSHOT</version>\n+<version>1.21-R0.4</version>\n+<systemPath>lib/bungeecord-api-1.21.jar</systemPath>' }];
  const checkRuns = AUTO_MERGE_CHECKS.map((name) => ({ name, status: 'completed', conclusion: 'success' }));
  const statuses = [{ context: 'stellar/review', state: 'success' }, { context: 'stellar/label-gate', state: 'success' }];
  const r = evaluateAutoMerge({ pr, files, checkRuns, statuses });
  assert.equal(r.eligible, false);
  assert.ok(r.reasons.some((x) => /plataforma|system/i.test(x)));
});

await test('auto-merge: rechaza no-pom, check fallido, autor distinto o status ausente', () => {
  const base = { user: { login: 'dependabot[bot]' }, labels: [{ name: 'dependencies' }], draft: false, mergeable: true };
  const green = AUTO_MERGE_CHECKS.map((name) => ({ name, status: 'completed', conclusion: 'success' }));
  const st = [{ context: 'stellar/review', state: 'success' }, { context: 'stellar/label-gate', state: 'success' }];
  const pom = [{ filename: 'pom.xml', patch: '+x' }];
  assert.equal(evaluateAutoMerge({ pr: base, files: [{ filename: 'src/main/java/X.java', patch: '+x' }], checkRuns: green, statuses: st }).eligible, false);
  const red = green.map((c) => (c.name === 'Build & Tests (JDK 17)' ? { ...c, conclusion: 'failure' } : c));
  assert.equal(evaluateAutoMerge({ pr: base, files: pom, checkRuns: red, statuses: st }).eligible, false);
  assert.equal(evaluateAutoMerge({ pr: { ...base, user: { login: 'persona' } }, files: pom, checkRuns: green, statuses: st }).eligible, false);
  assert.equal(evaluateAutoMerge({ pr: base, files: pom, checkRuns: green, statuses: [{ context: 'stellar/review', state: 'success' }] }).eligible, false);
  assert.equal(evaluateAutoMerge({ pr: base, files: pom, checkRuns: green.filter((c) => c.name !== 'Scripts Self-Test'), statuses: st }).eligible, false);
});

await test('auto-merge: latestCheckRunsByname se queda con el mas reciente por nombre', () => {
  const runs = [
    { name: 'Build & Tests (JDK 17)', status: 'completed', conclusion: 'failure', started_at: '2026-01-01T00:00:00Z' },
    { name: 'Build & Tests (JDK 17)', status: 'completed', conclusion: 'success', started_at: '2026-01-02T00:00:00Z' },
  ];
  assert.equal(latestCheckRunsByname(runs).get('Build & Tests (JDK 17)').conclusion, 'success');
});

await test('extractChangelogSection extrae la seccion 1.0.0 real de CHANGELOG.md', () => {
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const notes = extractChangelogSection(changelog, '1.0.0');
  assert.match(notes, /Primera release versionada/);
  assert.ok(!notes.includes('## [Unreleased]'));
  assert.ok(!/^\[Unreleased\]:/m.test(notes));
  assert.throws(() => extractChangelogSection(changelog, '9.9.9'), /no contiene/);
});

await test('releaseUploadHost usa uploads.github.com para adjuntos (api.github.com da 404)', () => {
  assert.equal(releaseUploadHost('https://api.github.com'), 'https://uploads.github.com');
  assert.equal(releaseUploadHost('https://api.github.com/'), 'https://uploads.github.com');
  assert.equal(releaseUploadHost('https://ghe.example.com/api/v3'), 'https://ghe.example.com/api/v3');
});

await test('CHANGELOG.md tiene seccion para la version actual de pom.xml', () => {
  const pom = fs.readFileSync(path.join(ROOT, 'pom.xml'), 'utf8');
  const version = pom.match(/<artifactId>stellar<\/artifactId>\s*<version>([^<]+)<\/version>/)[1];
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  assert.ok(extractChangelogSection(changelog, version).length > 50);
});

await test('parseMavenDeps filtra scopes runtime/compile, jar y versiones unknown', () => {
  const sample = [
    '[INFO]    com.google.code.gson:gson:jar:2.8.9:compile',
    '[INFO]    redis.clients:jedis:jar:2.9.0:compile',
    '[INFO]    org.apache.commons:commons-pool2:jar:2.4.2:runtime',
    '[INFO]    org.junit.jupiter:junit-jupiter:jar:5.10.2:test',
    '[INFO]    net.valorhcf:vspigot-server:jar:1.7.10-R0.1-SNAPSHOT:system',
    '[INFO]    org.projectlombok:lombok:jar:1.18.34:provided',
    'com.example:unknown:jar:unknown:compile',
    'com.example:dup:jar:1.0:compile',
    'com.example:dup:jar:1.0:runtime',
  ].join('\n');
  const deps = parseMavenDeps(sample);
  assert.deepEqual(deps.map((d) => `${d.groupId}:${d.artifactId}@${d.version}`), [
    'com.google.code.gson:gson@2.8.9',
    'redis.clients:jedis@2.9.0',
    'org.apache.commons:commons-pool2@2.4.2',
    'com.example:dup@1.0',
  ]);
});

await test('apply-branch-protection define checks requeridos y aprobacion de un mantenedor', () => {
  const payload = buildProtectionPayload();
  assert.equal(payload.required_status_checks.strict, true);
  assert.deepEqual(payload.required_status_checks.contexts, REQUIRED_CHECKS);
  assert.equal(payload.required_pull_request_reviews.required_approving_review_count, 1);
  assert.equal(payload.required_pull_request_reviews.require_code_owner_reviews, true);
  assert.equal(payload.enforce_admins, false);
});

await test('synthesize-pr-event arma un evento pull_request consumible por los scripts de revision', () => {
  const pr = {
    number: 7,
    state: 'open',
    user: { login: 'autor' },
    head: { sha: 'abc1234def', repo: { full_name: 'HyterServices/Stellar-Monitor' } },
    base: { sha: '1112223', repo: { full_name: 'HyterServices/Stellar-Monitor' } },
    labels: [{ name: 'documentation' }],
  };
  const event = buildSyntheticEvent(pr, { full_name: 'HyterServices/Stellar-Monitor' });
  assert.equal(event.action, 'synchronize');
  assert.equal(event.number, 7);
  assert.equal(event.pull_request, pr);
  assert.equal(event.sender.login, 'autor');
  assert.equal(event.repository.full_name, 'HyterServices/Stellar-Monitor');
  // Los scripts de revision exigen event.pull_request con estos campos minimos.
  assert.ok(event.pull_request.head.sha);
  assert.ok(Array.isArray(event.pull_request.labels));
});

// ---------------------------------------------------------------------------
// Consistencia de workflows (estatico)
// ---------------------------------------------------------------------------
await test('todos los workflows fijan actions de GitHub a SHA completo', () => {
  const wfDir = path.join(ROOT, '.github', 'workflows');
  const files = fs.readdirSync(wfDir).filter((f) => /\.ya?ml$/.test(f));
  assert.ok(files.length >= 10);
  for (const file of files) {
    const text = fs.readFileSync(path.join(wfDir, file), 'utf8');
    const uses = [...text.matchAll(/^\s*(?:-\s*)?uses:\s*['"]?([^\s'"#]+)['"]?/gm)].map((m) => m[1]);
    for (const ref of uses) {
      assert.match(ref, /@[0-9a-f]{40}$/, `${file}: uso sin SHA completo: ${ref}`);
      assert.match(ref, /^actions\/(checkout|setup-java|setup-node|upload-artifact|download-artifact|github-script)@/, `${file}: accion no permitida por la politica: ${ref}`);
    }
    assert.ok(!/permissions:\s*write-all/.test(text), `${file}: no debe usar write-all`);
    assert.ok(!/pull_request_target:[\s\S]*?^\s*run:.*\$\{\{\s*github\.event\.pull_request\.(title|body|head\.ref)/m.test(text), `${file}: posible inyeccion`);
  }
});

await test('workflows con pull_request_target no hacen checkout del codigo del PR', () => {
  const wfDir = path.join(ROOT, '.github', 'workflows');
  for (const file of fs.readdirSync(wfDir).filter((f) => /\.ya?ml$/.test(f))) {
    const text = fs.readFileSync(path.join(wfDir, file), 'utf8');
    if (!/pull_request_target:/.test(text)) continue;
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*ref:\s*/.test(line)) {
        assert.ok(/\$\{\{\s*github\.event\.pull_request\.base\.sha\s*\}\}/.test(line) || /\$\{\{\s*github\.event\.repository\.default_branch\s*\}\}/.test(line), `${file}: ref no confiable en pull_request_target: ${line.trim()}`);
      }
    }
    assert.ok(!/ref:\s*\$\{\{\s*github\.event\.pull_request\.head/.test(text), `${file}: checkout del head del PR en pull_request_target`);
  }
});

// ---------------------------------------------------------------------------
// Resultado
// ---------------------------------------------------------------------------
console.log('');
console.log(`Autopruebas: ${passed} superadas, ${failures.length} fallidas.`);
if (failures.length > 0) {
  for (const f of failures) console.error(`- ${f.name}: ${f.error.stack || f.error.message}`);
  process.exit(1);
}
