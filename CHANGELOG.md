# Changelog

Todos los cambios relevantes de **Stellar-Monitor** se registran en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/) (`MAJOR.MINOR.PATCH`). Cada release se genera desde `main` y sus notas se extraen de la sección correspondiente de este archivo.

## [Unreleased]

### Añadido

- **Verificación de compatibilidad con Java 8 en CI:** nuevo job `Compatibilidad Java 8` que ejecuta `mvn test` sobre una JVM Temurin 8 real. Si una dependencia trae bytecode Java 9+ (class file major > 52), la JVM 8 no puede cargarla y las pruebas fallan; esto cierra el hueco de que el job JDK 17 (con `--release 8`) no detecte dependencias incompatibles en tiempo de ejecución. El auto-merge de Dependabot ahora exige también este check.
- **Changelog verificado en Discord:** cuando un push a `main` supera `CI · Build & Tests`, el workflow `Notify · Discord Changelog` publica en el canal de operación un resumen del PR integrado (qué cambió, categoría según etiquetas, módulos afectados) junto con una sección "🧪 Qué probar" para confirmar el cambio. El contenido del PR se limpia, se trunca y se descarta si contiene patrones que parecen secretos.
- **Auto-merge de dependencias seguras (`Dependabot · Auto-merge`):** fusiona automáticamente los PRs de Dependabot que solo actualizan librerías Maven (`pom.xml`), sin tocar APIs de plataforma/dependencias `system` (BungeeCord, vspigot) y con todo el CI en verde. El resto se deja para revisión manual.
- **Auditoría OSV de todos los módulos:** `Security · Audit` resuelve las dependencias `compile`/`runtime` de `api`, `proxy` y `spigot` (antes solo `api`) y las consulta contra OSV. Las dependencias `provided`/`system` (suministradas por el contenedor) no se auditan porque no se incluyen en el JAR del plugin.
- **Prueba de integración del pipeline de mensajes + arnés manual:** `PidginMessagePipelineTest` cubre `onMessage` → construcción del paquete por id → deserialización → despacho al listener (filtra canal/id/payload inválidos). Se añade `INTEGRACION.md` con el paso a paso del entorno real (Redis + BungeeCord/Spigot) y los escenarios a comprobar antes de una release.
- **Licencia MIT:** el proyecto se distribuye bajo la licencia MIT (archivo `LICENSE`), con badge en el `README`.
- **Pipeline de revisión de PRs vía `workflow_run` (`pr-pipeline.yml`):** mientras los workflows `pull_request_target` (Label Gate, Review Bot, Discord PR) fallan con `startup_failure` en este repositorio (incidencia de plataforma, en gestión con GitHub), la revisión se ejecuta al terminar el CI del PR con los mismos scripts confiables de la rama por defecto y sin checkout del código del PR. Nuevo script `synthesize-pr-event.mjs` (reconstruye el evento `pull_request` desde `workflow_run` consultando solo la API) con sus autopruebas. Cuando GitHub resuelva la incidencia, se pueden reactivar los workflows originales y deshabilitar este.

### Pendiente

- Re-agregar `Label Gate` y `Review Bot` a los checks requeridos de la protección de rama cuando GitHub resuelva el `startup_failure` de los workflows `pull_request_target` en este repositorio. La protección se aplicó el 2026-12-23 con los checks que sí funcionan (ver `SECURITY.md`).
- Evaluar la activación de code scanning (CodeQL), secret scanning / push protection y dependency review, disponibles en repositorios públicos.

## [1.0.1] - 2026-12-23

### Seguridad

- **Mensajes Pidgin firmados con HMAC-SHA256:** todos los paquetes publicados en el canal Redis `STELLAR` viajan ahora como `id;timestamp;firma;json`. La clave se deriva de la contraseña de Redis (SHA-256) y los mensajes se rechazan si la firma no verifica o si el timestamp queda fuera de la ventana anti-replay de 120 segundos. `PidginPubSub` descarta cualquier mensaje sin firma válida, **incluido el formato antigo `id;json` de la 1.0.0**: quien no conozca la contraseña de Redis ya no puede inyectar comandos de mantenimiento, whitelist ni estados en la red. **Requiere actualizar todos los nodos a la vez** (los nodos 1.0.0 dejarán de recibirse entre sí).
- **Concurrencia del bus de mensajes:** `listeners`, `idToType` y `typeToId` usan estructuras concurrentes; `proxies` y `servers` de `StellarHandler` pasan a `CopyOnWriteArrayList`; la suscripción Redis corre en un hilo dedicado con reconexión y backoff exponencial (antes ocupaba `ForkJoinPool.commonPool()` y no se recuperaba de una caída de Redis); en Spigot los listeners se despachan en el hilo principal de Bukkit mediante un dispatcher configurable.
- **Aviso de arranque sin contraseña de Redis:** si `redis.password` (y `REDIS_PASSWORD`) están vacíos, el plugin registra un aviso destacado en el log: Redis sin contraseña deja la mensajería expuesta a cualquier proceso con acceso al servidor.
- **Logs sin stack traces a consola:** `printStackTrace` sustituidos por el logger del plugin (`PidginPubSub`, `PidginHandler`, `PacketExceptionHandler`, `BungeeUtil`, `StellarConfig`); el log de conexión a hubs del proxy ya no registra el nombre ni la versión del cliente a nivel INFO.
- **Pruebas:** nuevo `PacketSignerTest` (firma, verificación entre nodos, rechazo por json/timestamp alterados, ventana anti-replay y passwords distintas) y `PidginMessagePipelineTest` ampliado para verificar el rechazo de mensajes sin firma, con firma inválida o fuera de ventana.

## [1.0.0] - 2026-12-22

Primera release versionada del repositorio. Incluye la suite completa de plugins y el entorno de contribución segura.

### Añadido

- **Plugins Stellar-Monitor 1.0.0** para proxy BungeeCord (`stellar-proxy`), servidores Spigot (`stellar-spigot`) y API compartida (`stellar-api`):
  - Comunicación entre nodos por Redis Pub/Sub (canal `STELLAR`) con paquetes `454`–`459` y caché de estado con TTL de 10 segundos.
  - Enrutamiento de jugadores a hubs disponibles (`/hub`, `/lobby`), `/server <nombre>` y diagnóstico `/stellarenvironment`.
  - Mantenimiento global (`/maintenance on|off`, listas de jugadores y rangos) con MOTD, kick en login y conteo de reinicio local en Spigot con acciones `kick-all` o `stop`.
  - Server Monitor con avisos de estado y whitelist filtrados por permiso (`stellar.servermonitor`) y jerarquía (`stellar.priority.<n>`, regla `viewer >= target`).
  - Detección de `/whitelist on|off` y publicación centralizada de avisos desde el proxy.
- **Pruebas unitarias JUnit 5** (28 pruebas) para prioridades, modelos de servidor/proxy, publicación y troceado de paquetes, serialización, lista de mantenimiento y `ServerMonitor`.
- **Documentación y gobernanza:** `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `CHANGELOG.md`, plantillas de issues y de Pull Request, `CODEOWNERS`, `LABELS.md` y `dependabot.yml`.
- **Sistema de etiquetas controlado:** 25 etiquetas (21 de clasificación y 4 de estado) definidas en `.github/labels.json`, con Label Gate que exige al menos una etiqueta de clasificación válida, detecta conflictos y valida `approved` contra revisiones humanas.
- **Review Bot determinista** en `pull_request_target` sin checkout del código del PR: escaneo de secretos en el diff, archivos sensibles/binarios, cambios de workflows, coherencia entre intención, diff y etiquetas, y avisos de tamaño y pruebas. Estados: `Listo para revisión`, `Faltan cambios`, `Bloqueado` y `Revisar a mano`.
- **Auditoría de seguridad propia** (`Security · Audit`): escaneo de secretos en el repositorio y consulta OSV de dependencias Maven de runtime/compile, con informe JSON como artefacto.
- **Workflows de GitHub Actions endurecidos:** permisos mínimos por job, acciones de GitHub fijadas a SHA completo, sin acciones de terceros, `persist-credentials: false` salvo en release y separación entre `pull_request` (código no confiable, sin secretos) y `pull_request_target` (scripts de la rama base).
- **Notificaciones de Discord** con embeds de HyterServices en dos canales separados: **cambios** (apertura/actualización de PR, revisión solicitada, PR listo para revisión, faltan cambios, PR listo para revisar, PR integrado y releases) y **operación** (resultados de validaciones y seguridad, errores de compilación/auditoría, alertas de push directo y changelog verificado).
- **Release controlada** (`Release · SemVer`): solo desde `main`, validación de versión frente a `pom.xml` y `CHANGELOG.md`, compilación y pruebas, tag anotado, GitHub Release con los tres JAR adjuntos y notificación a Discord, con prevención de duplicados.
- **Control compensatorio de push directo a `main`** (`Security · Main Guard`): alerta a Discord y fallo si el push no está asociado a un PR integrado.

### Cambiado

- Versión Maven unificada a `1.0.0` en todos los módulos y `finalName` basado en `artifactId-version`.
- Dependencias actualizadas: Gson `2.8.6` → `2.8.9`, Guava `20.0` → `33.8.0-jre` (ámbito `provided` en `proxy`), JUnit Jupiter `5.10.2` para pruebas.
- Plugins Maven fijados en `pluginManagement` (resources 3.3.1, jar 3.4.2, surefire 3.2.5, shade 3.6.0) y perfil `jdk9plus` con `--release 8` para garantizar compatibilidad con Java 8 desde JDK 17.
- `plugin.yml` de proxy y Spigot con versión filtrada `${project.version}` y autor `HyterServices`; Spigot declara el permiso `stellar.command.server`.
- Documentación técnica (`DOCUMENTACION.md`) saneada: sin contraseñas de ejemplo reales; se indica el uso de `REDIS_PASSWORD` o configuración local.

### Corregido

- `PidginPubSub`: troceado del payload limitado a `id;json` (`split(";", 2)`) con validación de mensajes malformados.
- `PidginHandler`: instanciación sin deprecaciones (`getDeclaredConstructor().newInstance()`), corrección de advertencia de compilación y manejo seguro de errores.
- `StellarHandler.load()`: lectura de claves mediante `SCAN` en lugar de `KEYS`, limpieza previa del estado, parser robusto y protección frente a `NullPointerException` en mensajes de error.
- `HubCommand`: comprobación de nulos y manejo de errores al buscar o enviar a un hub.
- `Stellar` (Spigot): `onDisable` seguro frente a fallos y siempre marca el servidor como `OFFLINE` y cierra recursos.
- `StellarEnvironmentCommand`: requiere el permiso `stellar.servermonitor`.
- `HubListener` (proxy): uso del logger del plugin en lugar de la consola.

### Seguridad

- Configuración del repositorio: forking de repositorios privados habilitado en la organización, `allow_forking` activo en el repositorio (que sigue siendo privado), alertas de vulnerabilidades y correcciones automáticas de seguridad activadas, Actions restringidas a acciones de GitHub y `sha_pinning_required` activo.
- Fuga de credenciales eliminada de `DOCUMENTACION.md`.
- Guava actualizado de `20.0` (4 avisos OSV) a `33.8.0-jre`, sin vulnerabilidades conocidas en OSV en la fecha de la release; Gson actualizado de `2.8.6` a `2.8.9` para eliminar `GHSA-4jrv-ppp4-jm57`.

[Unreleased]: https://github.com/HyterServices/Stellar-Monitor/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/HyterServices/Stellar-Monitor/releases/tag/v1.0.0
