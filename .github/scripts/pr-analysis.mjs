/**
 * Analisis determinista de PRs: secretos, archivos sensibles, patrones de riesgo,
 * intencion declarada frente a cambios reales y heuristicas de posible IA.
 * Sin dependencias externas y facil de probar.
 */
import {
  checkCoherence,
  isBinaryOrArchive,
  isSensitiveConfigFile,
  isTestFile,
  isWorkflowFile,
  normalizeLabel,
  suggestLabels,
} from './labels-config.mjs';

const PLACEHOLDER_VALUE = /^(?:changeme|change[_-]?me|example.*|examples?|your[_-].*|placeholder.*|password|secret|token|none|null|false|true|dummy|test|sample|demo|redacted|xxx+|\*+|<[^>]+>|\$\{.*\}|%.*%|\$\(.*\))$/i;

/** Patrones de secretos. Se aplican solo a lineas anadidas del diff. */
export const SECRET_PATTERNS = [
  { id: 'github-pat', title: 'Token de acceso de GitHub', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/g, severity: 'critical' },
  { id: 'github-fine-grained-pat', title: 'Token fine-grained de GitHub', regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g, severity: 'critical' },
  { id: 'aws-access-key', title: 'Access key de AWS', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, severity: 'critical' },
  { id: 'private-key', title: 'Clave privada PEM', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g, severity: 'critical' },
  { id: 'discord-webhook', title: 'URL de webhook de Discord', regex: /https:\/\/(?:discord|discordapp)\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]{20,}/g, severity: 'critical' },
  { id: 'slack-token', title: 'Token de Slack', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, severity: 'critical' },
  { id: 'api-secret-key', title: 'Clave de API tipo sk-', regex: /\bsk-(?:proj-|ant-|live-)?[A-Za-z0-9_-]{24,}\b/g, severity: 'critical' },
  { id: 'google-api-key', title: 'Clave de API de Google', regex: /\bAIza[0-9A-Za-z_-]{35}\b/g, severity: 'critical' },
  { id: 'jwt', title: 'Token JWT', regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, severity: 'critical' },
  { id: 'generic-credential', title: 'Credencial hardcodeada (password/secret/token/api_key)', regex: /\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)\b\s*[:=]\s*["']([^"'\s${}]{8,})["']/gi, severity: 'critical', captureGroup: 1, ignorePlaceholders: true },
];

/** Patrones de codigo potencialmente peligroso. */
export const RISKY_PATTERNS = [
  { id: 'pipe-to-shell', title: 'Descarga y ejecucion directa en shell (curl/wget | sh)', regex: /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b/i },
  { id: 'powershell-iex', title: 'Ejecucion dinamica en PowerShell (iex/Invoke-Expression)', regex: /\b(?:Invoke-Expression|iex)\s*[\(\s]/i },
  { id: 'process-exec', title: 'Ejecucion de procesos del sistema (Runtime.exec / ProcessBuilder / child_process)', regex: /\b(?:Runtime\.getRuntime\(\)\.exec|new\s+ProcessBuilder|child_process|os\.system|subprocess\.(?:run|call|Popen|check_output))\b/ },
  { id: 'eval', title: 'Evaluacion dinamica de codigo (eval / new Function)', regex: /\b(?:eval\s*\(|new\s+Function\s*\()/ },
  { id: 'reverse-shell', title: 'Patron de shell inversa o exfiltracion', regex: /(?:nc\s+-e\b|\/dev\/tcp\/|bash\s+-i\s+>&|mkfifo\s+\/tmp\/)/ },
  { id: 'base64-exec', title: 'Posible payload ofuscado en Base64 ejecutado en shell', regex: /\bbase64\s+(?:-d|--decode)\b[^\n]*\|\s*(?:ba|z|da)?sh\b/i },
];

function cleanAddedLine(line) {
  // Quita el prefijo '+' del diff.
  return line.startsWith('+') ? line.slice(1) : line;
}

/**
 * Recorre un patch y devuelve lineas anadidas con su numero aproximado en el archivo nuevo.
 * @returns {Array<{lineNumber: number|null, text: string}>}
 */
export function extractAddedLines(patch) {
  const out = [];
  if (!patch) return out;
  let newLine = null;
  for (const raw of String(patch).split(/\r?\n/)) {
    if (raw.startsWith('@@')) {
      const match = raw.match(/\+(\d+)(?:,\d+)?/);
      newLine = match ? Number(match[1]) : null;
      continue;
    }
    if (raw.startsWith('+++') || raw.startsWith('---')) continue;
    if (raw.startsWith('+')) {
      out.push({ lineNumber: newLine, text: raw.slice(1) });
      if (newLine !== null) newLine += 1;
    } else if (raw.startsWith('-')) {
      // linea eliminada: no avanza el contador del archivo nuevo
    } else if (raw.startsWith(' ')) {
      if (newLine !== null) newLine += 1;
    }
  }
  return out;
}

function looksLikePlaceholder(value) {
  const v = String(value || '').trim();
  if (!v) return true;
  if (PLACEHOLDER_VALUE.test(v)) return true;
  if (/(?:process\.env|secrets\.|os\.environ|getenv|System\.getenv|\$\{\{)/.test(v)) return true;
  if (/^(.)\1+$/.test(v)) return true;
  return false;
}

export function scanTextForSecrets(text) {
  const findings = [];
  for (const pattern of SECRET_PATTERNS) {
    const regex = new RegExp(pattern.regex.source, pattern.regex.flags.includes('g') ? pattern.regex.flags : `${pattern.regex.flags}g`);
    let match;
    while ((match = regex.exec(text)) !== null) {
      const value = pattern.captureGroup ? match[pattern.captureGroup] : match[0];
      if (pattern.ignorePlaceholders && looksLikePlaceholder(value)) {
        continue;
      }
      findings.push({ id: pattern.id, title: pattern.title, severity: pattern.severity });
      // Evita bucles infinitos con coincidencias vacias.
      if (match.index === regex.lastIndex) regex.lastIndex += 1;
    }
  }
  return findings;
}

export function scanPatchForSecrets(file, patch) {
  const findings = [];
  for (const { lineNumber, text } of extractAddedLines(patch)) {
    for (const hit of scanTextForSecrets(text)) {
      findings.push({ ...hit, file, line: lineNumber });
    }
  }
  return findings;
}

/**
 * Valida seguridad de cambios en workflows anadidos en el diff.
 */
export function scanWorkflowChanges(file, patch) {
  const blocking = [];
  const review = [];
  const added = extractAddedLines(patch);
  let runBlockIndent = null;
  for (const { lineNumber, text } of added) {
    const usesMatch = text.match(/^\s*(?:-\s*)?uses:\s*['"]?([^\s'"#]+)['"]?/);
    if (usesMatch) {
      const ref = usesMatch[1];
      if (!/^\.\//.test(ref) && !/@[0-9a-f]{40}$/i.test(ref)) {
        blocking.push({
          id: 'workflow-unpinned-action',
          file,
          line: lineNumber,
          message: `Uso de accion sin fijar a SHA completo (${ref.slice(0, 80)}). La politica del repositorio exige acciones fijadas a un SHA de 40 caracteres.`,
        });
      }
    }
    if (/^\s*permissions:\s*write-all\s*$/i.test(text)) {
      blocking.push({
        id: 'workflow-write-all',
        file,
        line: lineNumber,
        message: '`permissions: write-all` no esta permitido; declara permisos minimos por job.',
      });
    }
    if (runBlockIndent !== null) {
      const indent = (text.match(/^\s*/) || [''])[0].length;
      if (text.trim() !== '' && indent <= runBlockIndent) runBlockIndent = null;
    }
    const runBlockStart = text.match(/^(\s*)(?:-\s*)?(?:run|script):\s*[|>][-+]?\s*$/);
    if (runBlockStart) runBlockIndent = runBlockStart[1].length;
    const inRunOrScript = /^\s*(?:-\s*)?(?:run|script):/.test(text) || runBlockIndent !== null;
    if (/\$\{\{[^}]*secrets\.[^}]*\}\}/.test(text) && inRunOrScript) {
      blocking.push({
        id: 'workflow-secret-interpolation',
        file,
        line: lineNumber,
        message: 'Interpolacion directa de `secrets.` en `run`/`script`; puede filtrar secretos. Usa variables de entorno.',
      });
    }
    if (/^\s*run:\s*\|/.test(text) && /secrets\./.test(text)) {
      blocking.push({
        id: 'workflow-secrets-in-run',
        file,
        line: lineNumber,
        message: 'Uso de `secrets.` dentro de un bloque `run`; los secretos deben pasarse por `env`.',
      });
    }
    if (/\$\{\{[^}]*github\.event\.pull_request\.(?:head\.(?:ref|label|repo)|title|body)[^}]*\}\}/.test(text)) {
      review.push({
        id: 'workflow-untrusted-interpolation',
        file,
        line: lineNumber,
        message: 'Interpolacion de datos controlados por el PR en una expresion `${{ }}`; puede permitir inyeccion de comandos. Pasa los datos por variables de entorno.',
      });
    }
    if (/\bpull_request_target\b/.test(text) && !/^\s*#/.test(text)) {
      review.push({
        id: 'workflow-pull-request-target',
        file,
        line: lineNumber,
        message: 'El PR anade o modifica un workflow con `pull_request_target`; requiere revision humana cuidadosa para no exponer secretos a codigo no confiable.',
      });
    }
    if (/\bwrite-all\b/.test(text) && !/permissions/.test(text)) {
      // sin accion
    }
  }
  return { blocking, review };
}

const TRUSTED_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
// Dependabot abre PRs internos (misma rama del repositorio) para actualizar dependencias y SHA de actions.
// Sus cambios pasan por el analisis de workflows (acciones sin fijar, write-all, secretos) y por revision humana.
const TRUSTED_BOTS = new Set(['dependabot[bot]']);

export function isTrustedAuthor(pr) {
  const assoc = String(pr.author_association || pr.authorAssociation || '').toUpperCase();
  if (TRUSTED_ASSOCIATIONS.has(assoc)) return true;
  const login = String(pr.user?.login || '').toLowerCase();
  if (TRUSTED_BOTS.has(login)) {
    const head = pr.head?.repo?.full_name;
    const base = pr.base?.repo?.full_name;
    return !head || !base || head === base;
  }
  return false;
}

const SENSITIVE_CREDENTIAL_FILES = /(^|\/)(?:\.env(?:\..+)?|id_rsa|id_ed25519|credentials\.json|secrets?\.(?:ya?ml|json|properties|txt)|.*\.(?:pem|key|p12|pfx|jks|keystore))$/i;

/**
 * Analiza archivos sensibles y cambios de workflow.
 */
export function analyzeSensitiveFiles(files, trusted) {
  const blocking = [];
  const review = [];
  const warnings = [];

  for (const file of files) {
    const name = file.filename;
    if (isBinaryOrArchive(name)) {
      blocking.push({
        id: 'binary-file',
        file: name,
        message: 'El PR modifica un archivo binario, archivo comprimido o almacen de claves. Los binarios (incluidos los JAR de `lib/`) requieren un proceso de mantencion controlado y no se admiten en PR normales.',
      });
      continue;
    }
    if (SENSITIVE_CREDENTIAL_FILES.test(name)) {
      blocking.push({
        id: 'credential-file',
        file: name,
        message: 'El PR modifica o anade un archivo de credenciales/claves. No se permite en PRs; retiralo y rota cualquier secreto expuesto.',
      });
      continue;
    }
    if (isSensitiveConfigFile(name)) {
      if (!trusted) {
        blocking.push({
          id: 'external-sensitive-file',
          file: name,
          message: 'Un colaborador externo no puede modificar archivos de automatizacion, plantillas o configuracion de seguridad del repositorio (`.github/workflows`, `.github/scripts`, CODEOWNERS, Dependabot, plantillas). Un mantenedor debe aplicar el cambio.',
        });
      } else {
        warnings.push({
          id: 'maintainer-sensitive-file',
          file: name,
          message: 'Modifica un archivo de automatizacion/configuracion sensible; requiere revision humana cuidadosa.',
        });
      }
    }
    if (isWorkflowFile(name)) {
      const wf = scanWorkflowChanges(name, file.patch);
      blocking.push(...wf.blocking);
      // Para autores externos, cualquier cambio en workflows es bloqueante; no duplicar avisos.
      if (trusted) {
        review.push(...wf.review);
      }
    }
    if (file.patch === undefined && Number(file.changes || 0) > 0 && !isBinaryOrArchive(name)) {
      warnings.push({
        id: 'patch-unavailable',
        file: name,
        message: 'GitHub no entrego el diff de este archivo (probablemente es grande); el analisis automatico no pudo inspeccionarlo. Revisalo manualmente.',
      });
    }
  }
  return { blocking, review, warnings };
}

/**
 * Analisis determinista completo de un PR.
 * @param {object} params
 * @param {object} params.pr Datos del pull_request del evento.
 * @param {Array<object>} params.files Archivos de /pulls/{n}/files.
 * @param {boolean} params.trusted Si el autor es miembro/colaborador con permisos.
 */
export function analyzePr({ pr, files, trusted }) {
  const blocking = [];
  const needsChanges = [];
  const review = [];
  const warnings = [];
  const securityFindings = [];
  const labelNames = (pr.labels || []).map((l) => l.name || l);

  const stats = files.reduce(
    (acc, f) => {
      acc.additions += Number(f.additions || 0);
      acc.deletions += Number(f.deletions || 0);
      acc.changes += Number(f.changes || 0);
      return acc;
    },
    { additions: 0, deletions: 0, changes: 0 }
  );

  // 1. Secretos en lineas anadidas.
  let scannedChars = 0;
  for (const file of files) {
    if (!file.patch) continue;
    const patch = String(file.patch);
    scannedChars += patch.length;
    if (scannedChars > 2_000_000) {
      warnings.push({ id: 'diff-truncated', message: 'El diff supera el limite de analisis (2 MB de parches); se omitio el escaneo del resto. Se requiere revision humana.' });
      review.push({ id: 'large-diff', message: 'Diff demasiado grande para el analisis automatico completo.' });
      break;
    }
    const hits = scanPatchForSecrets(file.filename, patch);
    for (const hit of hits) {
      securityFindings.push(hit);
    }
    for (const { lineNumber, text } of extractAddedLines(patch)) {
      for (const risk of RISKY_PATTERNS) {
        if (risk.regex.test(text)) {
          review.push({
            id: `risky-${risk.id}`,
            file: file.filename,
            line: lineNumber,
            message: `Patron potencialmente riesgoso: ${risk.title}. Verifica que sea intencional y seguro.`,
          });
        }
      }
    }
  }
  for (const hit of securityFindings) {
    blocking.push({
      id: `secret-${hit.id}`,
      file: hit.file,
      line: hit.line,
      message: `Posible secreto detectado (${hit.title}) en una linea anadida${hit.line ? ` (linea ~${hit.line})` : ''}. Se ha ocultado el valor. Retira el secreto, rota la credencial y reescribe el historial si aplica.`,
    });
  }

  // 2. Archivos sensibles y workflows.
  const sensitive = analyzeSensitiveFiles(files, trusted);
  blocking.push(...sensitive.blocking);
  review.push(...sensitive.review);
  warnings.push(...sensitive.warnings);

  // 3. Tamano / vacio.
  if (files.length === 0 || stats.changes === 0) {
    needsChanges.push({ id: 'empty-pr', message: 'El PR no contiene cambios de archivos o el diff esta vacio.' });
  }
  if (files.length > 60 || stats.changes > 3000) {
    review.push({
      id: 'large-pr',
      message: `PR grande (${files.length} archivos, ${stats.changes} lineas cambiadas). Se recomienda dividirlo o revisarlo manualmente con especial atencion.`,
    });
  }

  // 4. Intencion vs descripcion.
  const rawBody = String(pr.body || '');
  const bodyWithoutComments = rawBody.replace(/<!--[\s\S]*?-->/g, '').trim();
  const bodyWithoutTemplate = bodyWithoutComments
    .replace(/^\s*[-*]\s*\[[ xX]\].*$/gm, '')
    .replace(/^\s*#{1,6}.*$/gm, '')
    .trim();
  if (bodyWithoutTemplate.length < 40) {
    needsChanges.push({
      id: 'description-missing',
      message: 'La descripcion del PR esta vacia o es demasiado corta. Explica que cambia, por que y como se probo (minimo 40 caracteres utiles).',
    });
  }

  const text = `${pr.title || ''}\n${bodyWithoutComments}`.toLowerCase();
  const touchesMainCode = files.some((f) => /(^|\/)src\/main\//.test(f.filename));
  const touchesNonTest = files.some((f) => !isTestFile(f.filename));
  if (/(solo\s+documentaci[oó]n|solo\s+docs?|docs?\s+only|documentation\s+only|only\s+documentation)/i.test(text) && touchesMainCode) {
    review.push({ id: 'intent-mismatch-docs', message: 'La descripcion indica que solo cambia documentacion, pero el PR modifica codigo fuente. Revisa que la intencion declarada coincida con el diff.' });
  }
  if (/(solo\s+tests?|solo\s+pruebas?|tests?\s+only|only\s+tests?)/i.test(text) && touchesNonTest) {
    review.push({ id: 'intent-mismatch-tests', message: 'La descripcion indica que solo cambian pruebas, pero el PR modifica otros archivos.' });
  }
  if (/(sin\s+cambios\s+de\s+c[oó]digo|no\s+code\s+changes?)/i.test(text) && touchesMainCode) {
    review.push({ id: 'intent-mismatch-code', message: 'La descripcion indica que no hay cambios de codigo, pero el PR modifica `src/main`.' });
  }
  if (/(no\s+(?:tests?|pruebas?)|sin\s+(?:tests?|pruebas?)|no\s+requiere\s+(?:tests?|pruebas?))/i.test(text) && touchesMainCode) {
    warnings.push({ id: 'no-tests-declared', message: 'El autor indica que no hay pruebas; si el cambio de codigo es funcional, valora anadir tests unitarios.' });
  }
  if (touchesMainCode && !files.some((f) => isTestFile(f.filename))) {
    warnings.push({ id: 'tests-missing', message: 'El PR modifica codigo fuente pero no anade ni actualiza pruebas (`src/test`).' });
  }

  // 5. Posible contenido generado por IA (solo indicios textuales, no acusacion).
  const aiPhrase = text.match(/(as an ai\b|como (?:una )?(?:ia|inteligencia artificial)|como modelo de lenguaje|generated by (?:chatgpt|claude|copilot|openai|anthropic)|generado por (?:chatgpt|claude|copilot|openai|anthropic)|co-authored-by:\s*(?:copilot|claude|chatgpt|openai|anthropic))/i);
  const possibleAI = Boolean(aiPhrase);
  if (possibleAI) {
    review.push({
      id: 'possible-ai-generated',
      message: `Posible contenido asistido o generado por IA (indicio textual: "${String(aiPhrase[0]).slice(0, 60)}"). Se requiere verificacion humana de autoria, pruebas y exactitud; no es una acusacion.`,
    });
  }

  // 6. Etiquetas: coherencia y sugerencias.
  const labelEval = checkCoherence(files, labelNames);
  review.push(...labelEval.review.map((message) => ({ id: 'label-coherence', message })));
  warnings.push(...labelEval.warnings.map((message) => ({ id: 'label-warning', message })));
  const labelSuggestions = suggestLabels(files).filter((s) => !labelNames.map(normalizeLabel).includes(s));

  if (Boolean(pr.draft)) {
    review.push({ id: 'draft-pr', message: 'El PR esta en borrador (draft); aun no esta listo para integracion. Marcalo como listo para revision cuando termine.' });
  }

  return {
    blocking,
    needsChanges,
    review,
    warnings,
    securityFindings,
    possibleAI,
    stats,
    labelSuggestions,
    touchesMainCode,
  };
}

export function computeVerdict({ blocking, needsChanges, review }) {
  if (blocking.length > 0) return 'BLOCKED';
  if (needsChanges.length > 0) return 'NEEDS CHANGES';
  if (review.length > 0) return 'REVIEW REQUIRED';
  return 'APPROVED FOR MAINTAINER REVIEW';
}
