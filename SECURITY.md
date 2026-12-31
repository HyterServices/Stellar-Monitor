# Política de seguridad

HyterServices se toma en serio la seguridad de **Stellar-Monitor** y de las redes donde se despliega. Esta política explica cómo reportar vulnerabilidades y qué controles aplica el repositorio.

## Versiones soportadas

| Versión | Soporte de seguridad |
|---|---|
| `1.0.x` (actual `1.0.1`) | Sí |
| Versiones anteriores | No (no existen releases públicas previas a `1.0.0`) |

Las correcciones de seguridad se publican en una versión nueva desde `main`; no se reescriben tags ni releases ya publicados.

## Cómo reportar una vulnerabilidad

**No abras un issue público, pull request ni discusión para reportar vulnerabilidades.** No incluyas secretos reales, credenciales, direcciones de producción ni datos de jugadores en el reporte.

El repositorio es público; si el reporte privado de vulnerabilidades de GitHub está habilitado (pestaña *Security* del repositorio), úsalo como canal preferido. Mientras no, el canal es el contacto privado con los mantenedores:

1. Contacta de forma privada con un mantenedor de la organización [HyterServices](https://github.com/HyterServices) a través de GitHub (por ejemplo, mediante el perfil del mantenedor o una conversación privada existente).
2. Si no obtienes respuesta, evita publicar los detalles explotables en issues públicos.

Incluye, en la medida de lo posible:

- Descripción de la vulnerabilidad y componentes afectados (`api`, `proxy`, `spigot` o tooling).
- Versión, release o commit afectado.
- Pasos de reproducción o prueba de concepto **sin datos reales**.
- Impacto estimado (confidencialidad, integridad, disponibilidad, jugadores afectados).
- Mitigación o corrección sugerida, si la tienes.
- Cómo quieres que se te acredite, si lo deseas.

Los mantenedores confirmarán la recepción y coordinarán la evaluación y la corrección en la medida de sus posibilidades, sin garantizar plazos de respuesta específicos. La divulgación se coordinará con quien reporta antes de hacer público el detalle.

## Alcance

Se consideran dentro del alcance, entre otros:

- Ejecución remota de código, deserialización insegura o inyección en los plugins (`api`, `proxy`, `spigot`).
- Evasión del modo mantenimiento, de la whitelist o de la jerarquía de permisos del Server Monitor.
- Manipulación de mensajes Redis `STELLAR` que provoque acciones no autorizadas en otros nodos.
- Exposición de secretos o credenciales en el repositorio, artefactos, workflows o notificaciones.
- Debilidades en los workflows de GitHub Actions (por ejemplo, exposición de secretos a PRs de forks, acciones sin fijar, inyección de expresiones).
- Vulnerabilidades conocidas en dependencias declaradas en los `pom.xml`.

Quedan fuera de alcance:

- Ataques que requieran acceso administrativo legítimo al servidor, al proxy o a Redis.
- Ingeniería social o ataques físicos.
- La falta de controles que dependen del plan de GitHub cuando ya existe un control compensatorio documentado y no hay exposición de secretos.
- Pruebas de denegación de servicio volumétricas o contra infraestructura de producción sin autorización escrita.

## Controles de seguridad del repositorio

- **CI y pruebas:** cada PR y push a `main` ejecutan `mvn -B -ntp clean verify` (en JDK 17 con `--release 8`), verifican los artefactos y, además, un job `Compatibilidad Java 8` ejecuta las pruebas sobre una JVM Temurin 8 real para detectar dependencias con bytecode incompatible.
- **Auditoría de seguridad (`Security · Audit`):** escaneo de secretos en el árbol de texto y consulta de vulnerabilidades conocidas contra [OSV](https://osv.dev) para las dependencias Maven de ámbito `compile`/`runtime` de **todos los módulos** (`api`, `proxy`, `spigot`); se ejecuta en PRs, push a `main`, semanalmente y bajo demanda. Las dependencias `provided`/`system` (BungeeCord, Spigot, Guava) no se auditan porque las suministra el contenedor/servidor y no se incluyen en el JAR del plugin.
- **Review Bot:** análisis determinista de secretos, archivos sensibles, cambios en workflows, coherencia de etiquetas e intención; bloquea secretos, binarios y modificaciones externas a archivos de automatización. Solo aplica reglas propias del repositorio; no consulta servicios externos. Mientras los workflows `pull_request_target` fallen con `startup_failure` (incidencia de plataforma, en gestión con GitHub), la revisión se ejecuta mediante `PR · Pipeline (workflow_run)` (`pr-pipeline.yml`): al terminar el CI del PR, reutiliza los mismos scripts desde la rama por defecto, sin checkout del código del PR.
- **Workflows endurecidos:** permisos mínimos por job, acciones de GitHub fijadas a SHA completo (política de Actions restringida a acciones propias de GitHub), sin checkout de código no confiable en `pull_request_target`, y secretos solo vía `env`/Secrets.
- **Protección de la rama `main`:** aplicada el 2026-12-23 (CI obligatorio, 1 aprobación + code owners, historial lineal, sin force-push). `Label Gate` y `Review Bot` quedan excluidos temporalmente por la incidencia de plataforma mencionada (ver *Estado de las protecciones del repositorio*); `Security · Main Guard` actúa como segunda capa.
- **Alertas de vulnerabilidades y Dependabot alerts:** habilitadas en el repositorio, junto con actualizaciones automáticas de seguridad y `dependabot.yml` para Maven y GitHub Actions.
- **Secretos de webhook:** `DISCORD_WEBHOOK_URL` (canal de cambios: PRs, revisiones, releases) y `DISCORD_WEBHOOK_LOGS_URL` (canal de operación: CI, compilación, seguridad y Main Guard) se almacenan únicamente como GitHub Secrets; nunca se imprime su valor ni se escribe en logs o artefactos.

## Estado de las protecciones del repositorio

El repositorio es **público**: las limitaciones de plan que aplicaban a repositorios privados ya no restringen estas funciones.

- **Protección de rama `main` — aplicada el 2026-12-23** (con `.github/scripts/apply-branch-protection.mjs`):
  - *Required status checks* con `strict: true`: `Build & Tests (JDK 17)`, `Compatibilidad Java 8`, `Security Audit (OSV + Secret Scan)` y `Scripts Self-Test`.
  - 1 aprobación + revisión de *code owners* + `require_last_push_approval`.
  - Historial lineal (solo squash), sin *force-push*, sin borrados y con conversación resuelta.
  - `enforce_admins: false` (los mantenedores pueden seguir fusionando en emergencias).
  - `Label Gate` y `Review Bot` están **excluidos temporalmente**: sus workflows `pull_request_target` fallan con `startup_failure` en este repositorio (incidencia de plataforma, en gestión con GitHub) y exigirlos bloquearía todos los PRs. **Se re-agregarán cuando se resuelva**: actualizar `REQUIRED_CHECKS` en `apply-branch-protection.mjs` y volver a ejecutar el script. Mientras tanto, la revisión de PRs se ejecuta con `PR · Pipeline (workflow_run)` (`pr-pipeline.yml`): mismo análisis, disparado al terminar el CI del PR.
- **Segunda capa activa:** `Security · Main Guard` sigue alertando a Discord y fallando ante pushes directos a `main` no asociados a un PR integrado.

### Pendiente de activar (disponible en repositorios públicos)

Desde *Settings → Code security and analysis*: code scanning (CodeQL), secret scanning / push protection, dependency graph + Dependency Review y reporte privado de vulnerabilidades (ver *Cómo reportar una vulnerabilidad*).