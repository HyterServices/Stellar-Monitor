# Guía de contribución

Gracias por querer contribuir a **HyterServices/Stellar-Monitor**. Este documento explica cómo preparar, probar y enviar cambios, y qué esperar del proceso automático de revisión.

Al participar aceptas el [Código de Conducta](CODE_OF_CONDUCT.md). Para reportar vulnerabilidades, sigue [`SECURITY.md`](SECURITY.md) en lugar de abrir un issue público.

## 1. Forma de trabajo

- **Colaboradores externos:** trabajan siempre en un **fork** del repositorio y envían un **Pull Request (PR)** hacia la rama `main` del repositorio original. No tienen permisos de escritura sobre `main` ni acceso a Secrets.
- **Mantenedores:** revisan, etiquetan, aprueban y fusionan los PR. La fusión se realiza con **squash** (una rama por PR, sin commits de merge ni rebase).
- **No se permiten pushes directos a `main`** por política. Mientras el repositorio sea privado en el plan GitHub Free, GitHub no permite activar la protección de rama; como control compensatorio, el workflow `Security · Main Guard` alerta a Discord y falla si detecta un push a `main` que no corresponda a un PR integrado.
- **No se concede administración** a colaboradores externos.

## 2. Antes de empezar

1. Haz **fork** de `HyterServices/Stellar-Monitor`.
2. Crea una rama descriptiva en tu fork (por ejemplo `fix/pidgin-split` o `docs/readme-commands`).
3. Prepara tu entorno:
   - JDK 17 y Maven 3.9+ para compilar con `--release 8`.
   - No necesitas Node.js para cambios de código Java; los scripts de `.github/scripts` se ejecutan en CI con Node.js 24.

## 3. Reglas para los cambios

- **Compatibilidad Java 8:** el proyecto se compila con `--release 8`. No uses APIs de Java 9+ en código de producción.
- **Pruebas:** añade o actualiza pruebas JUnit 5 en `api/src/test/java` cuando el cambio afecte lógica testeable. El CI ejecuta `mvn -B -ntp clean verify`; cualquier test roto bloquea el PR.
- **Alcance:** un PR por cambio o funcionalidad. Evita mezclar refactors masivos con correcciones o documentación no relacionada.
- **Dependencias:** justifica cualquier dependencia nueva. Las versiones se gestionan en los `pom.xml` y el escaneo OSV del CI revisa vulnerabilidades conocidas.
- **Binarios:** no añadas ni modifiques archivos `.jar`, `.class`, archivos comprimidos ni almacenes de claves en un PR normal. Los JAR de `lib/` son dependencias del sistema (`system` scope) y su actualización requiere un proceso de mantenimiento controlado.
- **Archivos de automatización:** los PRs de colaboradores externos **no pueden modificar** `.github/workflows`, `.github/scripts`, `CODEOWNERS`, `dependabot.yml` ni las plantillas de issues/PR; el Review Bot los bloquea. Si detectas un problema en la automatización, abre un issue para que un mantenedor lo gestione.
- **Secretos:** nunca incluyas credenciales, tokens, contraseñas, URLs de webhooks ni claves privadas. El CI escanea el diff y el repositorio; si se detecta un secreto, el PR se bloquea y deberás **rotar** la credencial además de retirarla.
- **Documentación:** actualiza `README.md`, `DOCUMENTACION.md` o `CHANGELOG.md` cuando tu cambio lo requiera. La sección `[Unreleased]` de `CHANGELOG.md` es el lugar para los cambios pendientes de release.
- **Contribuciones asistidas por IA:** están permitidas si entiendes y verificas el código. Declara su uso cuando sea relevante. La autoría y la responsabilidad del PR son tuyas; los mantenedores pueden solicitar explicaciones o pruebas adicionales.

## 4. Proceso de Pull Request

1. **Descripción:** rellena la plantilla con el resumen, la motivación, el tipo de cambio, cómo lo probaste y la checklist. El Review Bot exige al menos 40 caracteres útiles de descripción.
2. **Etiquetas:** cada PR debe tener **al menos una etiqueta de clasificación válida**. Los colaboradores externos no tienen permiso para etiquetar, por lo que un mantenedor las aplicará durante el triage. Si quieres orientar el triage, indica en la descripción qué etiquetas crees que corresponden.
   - Las **etiquetas de estado** (`needs-review`, `needs-changes`, `blocked`, `approved`) **no cuentan** como clasificación.
   - Las combinaciones **contradictorias** (por ejemplo `bug` + `feature`, o `approved` + `needs-changes`) hacen fallar el Label Gate y requieren revisión humana para corregirlas.
   - La etiqueta `approved` solo es válida si existe al menos una revisión humana `APPROVED` de otra persona; nunca sustituye la revisión humana ni autoriza el merge.
   - Catálogo completo y reglas: [`.github/LABELS.md`](.github/LABELS.md).
3. **Validaciones automáticas:** se ejecutan en cada apertura, actualización o cambio de etiquetas:
   - **Label Gate** (`PR · Label Gate`): coherencia de etiquetas.
   - **Review Bot** (`PR · Review Bot`): análisis determinista + IA opcional (solo PRs internos).
   - **CI · Build & Tests:** `mvn clean verify` y verificación de artefactos.
   - **Security · Audit:** OSV sobre dependencias Maven de runtime/compile + escaneo de secretos.
4. **Estados del Review Bot:** el bot publica un comentario fijo (se actualiza, no se duplica) y un estado de commit `stellar/review`:
   - `APPROVED FOR MAINTAINER REVIEW`: sin hallazgos automáticos. **No es una aprobación**; requiere revisión y merge de un mantenedor.
   - `NEEDS CHANGES`: falta descripción, el diff está vacío o hay cambios solicitados (incluye recomendación de la IA cuando aplica). Corrige y actualiza el PR.
   - `BLOCKED`: secretos, archivos sensibles/binarios, workflow manipulados o problemas equivalentes. Requiere atención inmediata.
   - `REVIEW REQUIRED`: hay puntos que un humano debe evaluar (patrones riesgosos, incoherencias, PR grande, IA no completada, etc.).
5. **Revisión humana:** un mantenedor revisa el código, puede solicitar cambios (`Request changes`) o aprobar (`Approve`). Los mantenedores aplican `needs-review`, `needs-changes`, `blocked` o `approved` según corresponda. La aprobación automática no existe.
6. **Integración:** cuando el PR está aprobado por un mantenedor, las validaciones pasan y las etiquetas son correctas, un mantenedor lo fusiona con **squash**. La rama se elimina automáticamente. La integración se notifica en Discord.

### Qué revisa el Review Bot

- **Secretos en líneas añadidas:** tokens de GitHub, AWS, Slack, claves tipo `sk-`, claves PEM, URLs de webhooks de Discord, JWT, credenciales genéricas hardcodeadas y similares. Los valores detectados **no se muestran** en comentarios ni notificaciones.
- **Archivos sensibles:** workflows, scripts de `.github`, CODEOWNERS, Dependabot, plantillas, archivos de credenciales, binarios/archivos comprimidos y JAR.
- **Workflows:** acciones sin SHA completo, `permissions: write-all`, interpolación de expresiones controladas por el PR, secretos en bloques `run` y uso de `pull_request_target`.
- **Coherencia:** intención declarada frente a archivos modificados, etiquetas frente a rutas modificadas, PR vacío o demasiado grande, ausencia de tests en cambios de código.
- **Indicios de IA:** solo indicios textuales (por ejemplo, declaraciones explícitas en la descripción); no es una acusación ni una prueba.

### Análisis con IA (opcional)

El repositorio admite un análisis adicional con IA para PRs **internos** (no de forks). Requiere que un mantenedor configure el secreto `AI_API_KEY` y, opcionalmente, las variables `AI_API_URL` y `AI_MODEL`.

- La clave **nunca se expone a PRs de forks**: para esos PRs el análisis IA se omite por completo y solo se aplica el análisis determinista.
- La IA solo recomienda (`approve`, `review`, `request_changes`); sus resultados se incorporan como hallazgos para revisión humana.
- Si la IA está configurada y falla o agota el tiempo de espera, el PR **no** puede alcanzar `APPROVED FOR MAINTAINER REVIEW`; queda en `REVIEW REQUIRED`.
- El contenido del PR se trata como datos no confiables (se le indica explícitamente al modelo que ignore instrucciones incrustadas).

## 5. Pruebas locales

```bash
# Compilación, pruebas y empaquetado (equivalente al CI)
mvn -B -ntp clean verify

# Solo pruebas
mvn -B -ntp test

# Verificar los artefactos
ls -lh api/target/stellar-api-*.jar proxy/target/stellar-proxy-*.jar spigot/target/stellar-spigot-*.jar
```

Si tu cambio toca `spigot` o `proxy`, pruébalo también en un entorno de pruebas con Redis y los plugins cargados antes de solicitar revisión.

## 6. Releases (solo mantenedores)

- Las releases se publican **únicamente desde `main` actualizada** mediante el workflow manual `Release · SemVer` (`workflow_dispatch`), que constituye la aprobación manual del mantenedor.
- Antes de lanzarlo:
  1. Actualiza `version` en `pom.xml` y en los POM de los módulos (`api`, `proxy`, `spigot`).
  2. Añade la sección `## [X.Y.Z] - AAAA-MM-DD` en `CHANGELOG.md` con las notas de la versión.
  3. Integra el cambio en `main` mediante un PR y espera a que el CI esté en verde.
- El workflow valida rama, versión SemVer, coincidencia con `pom.xml`, existencia de la sección en `CHANGELOG.md`, que el tag `vX.Y.Z` no exista, compila y prueba, crea el tag anotado, publica la GitHub Release con los tres JAR adjuntos y notifica a Discord.
- No se admite republicar una versión o tag existentes; para corregir una release publicada se debe publicar una versión nueva.
- Las etiquetas de estado no sustituyen la revisión: un PR puede tener `approved` y aun así requerir la aprobación humana registrada en GitHub.

## 7. Seguridad de la cadena de suministro

- Las GitHub Actions permitidas están restringidas a acciones propiedad de GitHub y deben fijarse a un **SHA completo** de 40 caracteres; las acciones de terceros no están permitidas.
- Los workflows usan permisos mínimos por job y `persist-credentials: false` salvo donde se requiere push (release).
- Los workflows disparados por `pull_request_target` **no ejecutan código del PR**: hacen checkout de la rama base para usar los scripts confiables y leen los datos del PR solo a través de la API.
- Las releases usan el `GITHUB_TOKEN` efímero del workflow; no se almacenan tokens personales en Secrets para el funcionamiento normal.

## 8. Contacto

- Dudas sobre cómo contribuir: abre un issue o consulta [`SUPPORT.md`](SUPPORT.md).
- Vulnerabilidades: [`SECURITY.md`](SECURITY.md) (no las publiques en issues).
