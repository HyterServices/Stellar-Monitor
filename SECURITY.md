# Política de seguridad

HyterServices se toma en serio la seguridad de **Stellar-Monitor** y de las redes donde se despliega. Esta política explica cómo reportar vulnerabilidades y qué controles aplica el repositorio.

## Versiones soportadas

| Versión | Soporte de seguridad |
|---|---|
| `1.0.x` (actual `1.0.0`) | Sí |
| Versiones anteriores | No (no existen releases públicas previas a `1.0.0`) |

Las correcciones de seguridad se publican en una versión nueva desde `main`; no se reescriben tags ni releases ya publicados.

## Cómo reportar una vulnerabilidad

**No abras un issue público, pull request ni discusión para reportar vulnerabilidades.** No incluyas secretos reales, credenciales, direcciones de producción ni datos de jugadores en el reporte.

El reporte de vulnerabilidades privado de GitHub no está disponible en este repositorio privado con el plan actual, por lo que el canal es el contacto privado con los mantenedores:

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
- La falta de controles que dependen del plan de GitHub (ver más abajo) cuando ya existe un control compensatorio documentado y no hay exposición de secretos.
- Pruebas de denegación de servicio volumétricas o contra infraestructura de producción sin autorización escrita.

## Controles de seguridad del repositorio

- **CI y pruebas:** cada PR y push a `main` ejecutan `mvn -B -ntp clean verify` (en JDK 17 con `--release 8`), verifican los artefactos y, además, un job `Compatibilidad Java 8` ejecuta las pruebas sobre una JVM Temurin 8 real para detectar dependencias con bytecode incompatible.
- **Auditoría de seguridad (`Security · Audit`):** escaneo de secretos en el árbol de texto y consulta de vulnerabilidades conocidas contra [OSV](https://osv.dev) para las dependencias Maven de ámbito `compile`/`runtime` de **todos los módulos** (`api`, `proxy`, `spigot`); se ejecuta en PRs, push a `main`, semanalmente y bajo demanda. Las dependencias `provided`/`system` (BungeeCord, Spigot, Guava) no se auditan porque las suministra el contenedor/servidor y no se incluyen en el JAR del plugin.
- **Review Bot:** análisis determinista de secretos, archivos sensibles, cambios en workflows, coherencia de etiquetas e intención; bloquea secretos, binarios y modificaciones externas a archivos de automatización. Solo aplica reglas propias del repositorio; no consulta servicios externos.
- **Workflows endurecidos:** permisos mínimos por job, acciones de GitHub fijadas a SHA completo (política de Actions restringida a acciones propias de GitHub), sin checkout de código no confiable en `pull_request_target`, y secretos solo vía `env`/Secrets.
- **Protección de la rama `main`:** los PRs deben pasar Label Gate, Review Bot, CI y Security Audit antes de que un mantenedor los fusione (squash). En el plan Free privado, GitHub no permite activar branch protection/rulesets; el workflow `Security · Main Guard` alerta a Discord y falla ante pushes directos a `main` sin PR integrado.
- **Alertas de vulnerabilidades y Dependabot alerts:** habilitadas en el repositorio, junto con actualizaciones automáticas de seguridad y `dependabot.yml` para Maven y GitHub Actions.
- **Secretos de webhook:** `DISCORD_WEBHOOK_URL` (canal de cambios: PRs, revisiones, releases) y `DISCORD_WEBHOOK_LOGS_URL` (canal de operación: CI, compilación, seguridad y Main Guard) se almacenan únicamente como GitHub Secrets; nunca se imprime su valor ni se escribe en logs o artefactos.

## Limitaciones conocidas del plan

El repositorio es privado y la organización usa el plan **GitHub Free**. Por ello no están disponibles: protección de rama/rulesets, code scanning (CodeQL), dependency graph compare (Dependency Review), secret scanning/push protection y reporte privado de vulnerabilidades. Estas funciones se sustituyen por controles propios (Label Gate, Review Bot, escaneo OSV + secretos, Main Guard) o quedan pendientes de activar cuando la organización disponga de un plan compatible; el script `.github/scripts/apply-branch-protection.mjs` está preparado para aplicar la protección en cuanto sea posible.

### Activar la protección de rama al subir de plan

Cuando la organización tenga un plan compatible (GitHub Pro / Team / Enterprise), la protección de rama del repositorio privado se activa así:

1. **Comprueba el plan.** El endpoint de protección debe dejar de devolver `403 "Upgrade to GitHub Pro or make this repository public"`.
2. **(Opcional) Previsualiza el payload sin aplicar nada:**

   ```bash
   DRY_RUN=1 GITHUB_REPOSITORY=HyterServices/Stellar-Monitor \
     node .github/scripts/apply-branch-protection.mjs
   ```

3. **Aplica la protección** con un token con permiso de **administración** del repositorio (scope clásico `repo`, o *fine-grained* con **Administration: Read and write**):

   ```bash
   GITHUB_TOKEN=<TOKEN> GITHUB_REPOSITORY=HyterServices/Stellar-Monitor \
     node .github/scripts/apply-branch-protection.mjs
   ```

4. **Qué deja aplicado** (`buildProtectionPayload()`):
   - *Required status checks* con `strict: true`: `Build & Tests (JDK 17)`, `Compatibilidad Java 8`, `Label Gate`, `Review Bot`, `Security Audit (OSV + Secret Scan)`.
   - 1 aprobación + revisión de *code owners* + `require_last_push_approval`.
   - Historial lineal (solo squash), sin *force-push*, sin borrados y con conversación resuelta.
   - `enforce_admins: false` (los mantenedores pueden seguir fusionando en emergencias).
5. **Verifica** en *Settings → Branches* o vía API:

   ```bash
   curl -H "Authorization: Bearer <TOKEN>" \
     https://api.github.com/repos/HyterServices/Stellar-Monitor/branches/main/protection
   ```

6. **Aprovecha para activar el resto** de lo que hoy bloquea el plan (ya cubierto por controles propios): code scanning (CodeQL), secret scanning / push protection, dependency graph + Dependency Review y reporte privado de vulnerabilidades, en *Settings → Code security and analysis*.

> Con la protección activa, `Security · Main Guard` pasa de control principal a segunda capa (sigue avisando de pushes directos a `main` no asociados a un PR integrado).
