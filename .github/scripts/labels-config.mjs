/**
 * Fuente unica de verdad del sistema de etiquetas de HyterServices/Stellar-Monitor.
 * Las definiciones (nombre, color, descripcion y tipo) viven en `.github/labels.json`;
 * aqui se derivan las constantes y las reglas de coherencia.
 * Lo usan label-gate.mjs, pr-review.mjs, sync-labels.mjs y las pruebas locales.
 */
import labelCatalog from '../labels.json' with { type: 'json' };

/** Metadatos para crear/actualizar etiquetas en GitHub (color sin #). */
export const LABEL_DEFINITIONS = labelCatalog.map(({ name, color, description, type }) => ({
  name,
  color,
  description,
  type,
}));

/** Etiquetas de clasificacion: al menos una es obligatoria en cada PR. */
export const CLASSIFICATION_LABELS = labelCatalog
  .filter((l) => l.type === 'classification')
  .map((l) => l.name);

/** Etiquetas de estado: nunca cuentan como clasificacion. */
export const STATE_LABELS = labelCatalog.filter((l) => l.type === 'state').map((l) => l.name);

/**
 * Pares de etiquetas contradictorias. Si un PR las tiene a la vez, se exige
 * la revision de un mantenedor y el Label Gate falla.
 */
export const CONFLICTING_PAIRS = [
  // Familias de bug frente a nueva funcionalidad.
  ['bug', 'feature'],
  ['bug', 'enhancement'],
  ['bug-fixed', 'feature'],
  ['bug-fixed', 'enhancement'],
  ['fix', 'feature'],
  ['fix', 'enhancement'],
  ['hotfix', 'feature'],
  ['hotfix', 'enhancement'],
  // Refactor no es una funcionalidad nueva.
  ['refactor', 'feature'],
  ['refactor', 'enhancement'],
  // Duplicado/invalido no deberia convivir con una clasificacion funcional.
  ['duplicate', 'feature'], ['duplicate', 'enhancement'], ['duplicate', 'improvement'],
  ['duplicate', 'bug'], ['duplicate', 'bug-fixed'], ['duplicate', 'fix'], ['duplicate', 'hotfix'],
  ['duplicate', 'security'], ['duplicate', 'vulnerability'], ['duplicate', 'performance'],
  ['duplicate', 'optimization'], ['duplicate', 'refactor'], ['duplicate', 'code-quality'],
  ['duplicate', 'dependencies'], ['duplicate', 'documentation'], ['duplicate', 'tests'],
  ['duplicate', 'build'], ['duplicate', 'ci/cd'], ['duplicate', 'breaking-change'],
  ['invalid', 'duplicate'],
  ['invalid', 'feature'], ['invalid', 'enhancement'], ['invalid', 'improvement'],
  ['invalid', 'bug'], ['invalid', 'bug-fixed'], ['invalid', 'fix'], ['invalid', 'hotfix'],
  ['invalid', 'security'], ['invalid', 'vulnerability'], ['invalid', 'performance'],
  ['invalid', 'optimization'], ['invalid', 'refactor'], ['invalid', 'code-quality'],
  ['invalid', 'dependencies'], ['invalid', 'documentation'], ['invalid', 'tests'],
  ['invalid', 'build'], ['invalid', 'ci/cd'], ['invalid', 'breaking-change'],
  // Estados contradictorios.
  ['approved', 'blocked'],
  ['approved', 'needs-changes'],
  ['approved', 'needs-review'],
  ['needs-review', 'needs-changes'],
  ['needs-review', 'blocked'],
];

const CODE_CLASSIFICATION_LABELS = [
  'feature', 'enhancement', 'improvement', 'bug', 'bug-fixed', 'fix', 'hotfix',
  'security', 'vulnerability', 'performance', 'optimization', 'refactor',
  'code-quality', 'breaking-change',
];

export function normalizeLabel(label) {
  return String(label || '').trim().toLowerCase();
}

/**
 * Evalua las etiquetas de un PR.
 * @param {string[]} labelNames
 * @returns {{valid: boolean, classification: string[], state: string[], unknown: string[],
 *            conflicts: Array<[string,string]>, errors: string[]}}
 */
export function evaluateLabels(labelNames) {
  const labels = [...new Set((labelNames || []).map(normalizeLabel).filter(Boolean))];
  const classification = labels.filter((l) => CLASSIFICATION_LABELS.includes(l));
  const state = labels.filter((l) => STATE_LABELS.includes(l));
  const unknown = labels.filter((l) => !CLASSIFICATION_LABELS.includes(l) && !STATE_LABELS.includes(l));
  const conflicts = [];
  for (const [a, b] of CONFLICTING_PAIRS) {
    if (labels.includes(a) && labels.includes(b)) {
      conflicts.push([a, b]);
    }
  }
  const errors = [];
  if (labels.length === 0) {
    errors.push('El PR no tiene ninguna etiqueta.');
  } else if (classification.length === 0) {
    errors.push('El PR no tiene ninguna etiqueta de clasificacion valida (las etiquetas de estado no cuentan).');
  }
  if (conflicts.length > 0) {
    errors.push('Hay etiquetas contradictorias; hay que corregirlas a mano.');
  }
  if (classification.includes('duplicate') && classification.length > 1) {
    // Ya cubierto por CONFLICTING_PAIRS; se mantiene por claridad defensiva.
  }
  return {
    valid: errors.length === 0,
    classification,
    state,
    unknown,
    conflicts,
    errors,
  };
}

export function isDocsFile(file) {
  const f = String(file || '').toLowerCase();
  return (
    f.startsWith('docs/') ||
    f.endsWith('.md') ||
    f.endsWith('.mdx') ||
    f.endsWith('.txt') && (f.startsWith('docs/') || /^(readme|license|changelog)/.test(f)) ||
    f.startsWith('.github/issue_template/') ||
    f === '.github/pull_request_template.md'
  );
}

export function isTestFile(file) {
  const f = String(file || '');
  return f.includes('/src/test/') || /(^|\/)src\/test\//.test(f) || /Test\.java$/.test(f);
}

export function isDependencyFile(file) {
  const f = String(file || '').toLowerCase();
  return (
    f === 'pom.xml' ||
    f.endsWith('/pom.xml') ||
    f === 'package.json' ||
    f === 'package-lock.json' ||
    f === 'pnpm-lock.yaml' ||
    f === 'yarn.lock' ||
    /^requirements.*\.txt$/.test(f.split('/').pop())
  );
}

export function isWorkflowFile(file) {
  const f = String(file || '');
  return /^\.github\/workflows\//.test(f);
}

export function isSensitiveConfigFile(file) {
  const f = String(file || '');
  return (
    /^\.github\/workflows\//.test(f) ||
    /^\.github\/scripts\//.test(f) ||
    /^\.github\/actions\//.test(f) ||
    /^\.github\/(CODEOWNERS|dependabot\.yml|dependabot\.yaml)$/i.test(f) ||
    /^\.github\/ISSUE_TEMPLATE\//.test(f) ||
    /^\.github\/PULL_REQUEST_TEMPLATE\.md$/i.test(f)
  );
}

export function isBinaryOrArchive(file) {
  const f = String(file || '').toLowerCase();
  return (
    f.endsWith('.jar') || f.endsWith('.class') || f.endsWith('.zip') || f.endsWith('.tar') ||
    f.endsWith('.gz') || f.endsWith('.tgz') || f.endsWith('.dll') || f.endsWith('.so') ||
    f.endsWith('.exe') || f.endsWith('.bin') || f.endsWith('.pem') || f.endsWith('.p12') ||
    f.endsWith('.jks') || f.endsWith('.keystore')
  );
}

/**
 * Sugiere etiquetas de clasificacion a partir de las rutas modificadas.
 * Es una ayuda determinista: no sustituye la decision del mantenedor.
 */
export function suggestLabels(files) {
  const list = (files || []).map((f) => (typeof f === 'string' ? f : f.filename));
  if (list.length === 0) return [];
  const suggestions = new Set();
  const allDocs = list.every(isDocsFile);
  const allTests = list.every(isTestFile);
  const allDeps = list.every(isDependencyFile);
  const allWorkflows = list.every((f) => isWorkflowFile(f) || f === '.github/dependabot.yml' || f === '.github/dependabot.yaml');

  if (allDocs) suggestions.add('documentation');
  if (allTests) suggestions.add('tests');
  if (allDeps) suggestions.add('dependencies');
  if (allWorkflows) suggestions.add('ci/cd');

  if (list.some((f) => isWorkflowFile(f))) suggestions.add('ci/cd');
  if (list.some(isTestFile)) suggestions.add('tests');
  if (list.some(isDependencyFile)) suggestions.add('dependencies');
  if (list.some((f) => /(^|\/)src\/main\/java\//.test(f))) suggestions.add('code-quality');
  if (list.some((f) => /^api\/lib\/|^proxy\/lib\/|^spigot\/lib\//.test(f))) suggestions.add('build');

  return [...suggestions];
}

/**
 * Comprueba coherencia entre etiquetas y archivos modificados.
 * Devuelve avisos y errores de coherencia (los errores exigen que lo revise un mantenedor).
 */
export function checkCoherence(files, labelNames) {
  const list = (files || []).map((f) => (typeof f === 'string' ? f : f.filename));
  const labels = new Set((labelNames || []).map(normalizeLabel));
  const review = [];
  const warnings = [];

  if (list.length === 0) return { review, warnings };

  const allDocs = list.every(isDocsFile);
  const allTests = list.every(isTestFile);
  const allDeps = list.every(isDependencyFile);
  const allWorkflows = list.every((f) => isWorkflowFile(f) || /^\.github\/(dependabot\.(yml|yaml))$/.test(f));
  const touchesCode = list.some((f) => /(^|\/)src\/main\//.test(f) || /^api\/src\/main\/|^proxy\/src\/main\/|^spigot\/src\/main\//.test(f));
  const hasAnyCodeLabel = CODE_CLASSIFICATION_LABELS.some((l) => labels.has(l));

  const ignored = labels.has('duplicate') || labels.has('invalid');

  if (!ignored) {
    if (allDocs && !labels.has('documentation')) {
      review.push('El PR solo modifica documentacion pero no tiene la etiqueta `documentation`.');
    }
    if (allWorkflows && !labels.has('ci/cd')) {
      review.push('El PR solo modifica workflows/CI pero no tiene la etiqueta `ci/cd`.');
    }
    if (allTests && !labels.has('tests')) {
      review.push('El PR solo modifica pruebas pero no tiene la etiqueta `tests`.');
    }
    if (allDeps && !labels.has('dependencies') && !labels.has('build')) {
      review.push('El PR solo modifica dependencias/compilacion pero no tiene `dependencies` ni `build`.');
    }
    if (touchesCode && !hasAnyCodeLabel) {
      review.push('El PR modifica codigo fuente (`src/main`) pero ninguna etiqueta de clasificacion describe un cambio de codigo (feature, bug, fix, refactor, etc.).');
    }
  }

  return { review, warnings };
}
