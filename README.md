# Stellar-Monitor

[![CI · Build & Tests](https://github.com/HyterServices/Stellar-Monitor/actions/workflows/build.yml/badge.svg)](https://github.com/HyterServices/Stellar-Monitor/actions/workflows/build.yml)
[![Security · Audit](https://github.com/HyterServices/Stellar-Monitor/actions/workflows/security-audit.yml/badge.svg)](https://github.com/HyterServices/Stellar-Monitor/actions/workflows/security-audit.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Stellar-Monitor es una suite de plugins para redes de Minecraft (proxy **BungeeCord** + servidores **Spigot**) que comparte el estado de la red mediante **Redis Pub/Sub** y caché en Redis. Permite elegir un hub disponible al entrar, mostrar el estado de los servidores al staff, gestionar un modo de mantenimiento global con conteo de reinicio y detectar cambios de whitelist.

> Repositorio privado de **HyterServices**. Distribuido bajo la licencia [MIT](LICENSE).

## Módulos

| Módulo | Artefacto | Descripción |
|---|---|---|
| `api` | `stellar-api-1.0.0.jar` | Modelos (`Proxy`, `Server`, `ServerPerformance`), `StellarHandler`, el bus de paquetes **Pidgin** sobre Redis y el **Server Monitor**. |
| `proxy` | `stellar-proxy-1.0.0.jar` | Plugin de BungeeCord: enrutamiento a hubs, mantenimiento global (login, MOTD, kick), permisos y monitor. |
| `spigot` | `stellar-spigot-1.0.0.jar` | Plugin de Spigot: publicación del estado del servidor, comandos `/hub`, `/server`, `/stellarenvironment`, `/maintenance`, detección de `/whitelist` y conteo de reinicio. |

## Arquitectura

- **Canal Pub/Sub:** `STELLAR`. Los paquetes viajan como `id;json`; cada nodo se suscribe al arrancar y escucha los paquetes de los demás (incluidos los propios).
- **Paquetes registrados:** `454` `ProxyUpdatePacket`, `455` `ServerUpdatePacket`, `456` `MaintenanceKickPacket`, `457` `MaintenanceListPacket`, `458` `MaintenanceModePacket`, `459` `WhitelistCommandPacket`.
- **Caché Redis:** hashes `stellar:proxy-cache:<nombre>` y `stellar:server-cache:<nombre>` con TTL de 10 segundos (el heartbeat se publica cada 3 segundos), además de `stellar:maintenanceMode`, `stellar:maintenanceList`, `stellar:maintenanceRanks` y `stellar:knownPlayers`.
- **Server Monitor:** el proxy centraliza la publicación de avisos de estado y whitelist para evitar mensajes duplicados; los avisos se filtran por permiso y jerarquía de prioridad.

La documentación técnica detallada (modelos, flujos, mensajes y configuración) está en [`DOCUMENTACION.md`](DOCUMENTACION.md).

## Requisitos

- **Compilación:** JDK 17 y Maven 3.9+ (el CI usa JDK 17 con Maven). El perfil `jdk9plus` compila con `--release 8`.
- **Ejecución:** Java 8 o superior en el proxy y en los servidores.
- **Infraestructura:** una instancia de Redis accesible por el proxy y por todos los servidores.
- **Opcional para el tooling del repositorio:** Node.js 24 (solo para los scripts de `.github/scripts`).

## Compilación y pruebas

```bash
mvn -B -ntp clean verify
```

Los artefactos se generan en:

- `api/target/stellar-api-1.0.0.jar`
- `proxy/target/stellar-proxy-1.0.0.jar`
- `spigot/target/stellar-spigot-1.0.0.jar`

Las pruebas unitarias (JUnit 5) están en `api/src/test/java` y se ejecutan durante `mvn test` / `mvn verify`.

## Configuración

Cada plugin lee su `config.yml` (generado por defecto al arrancar). La contraseña de Redis puede definirse en `redis.password` o mediante la variable de entorno `REDIS_PASSWORD`; **no** subas credenciales reales al repositorio.

**`proxy/config.yml`**

```yaml
name: "US-Proxy"
region: "UNITED_STATES" # EUROPE | AUSTRALIA | UNITED_STATES
redis:
  host: 127.0.0.1
  port: 6379
  password: ""
  db: 15
maintenance:
  motd: "&c&lMaintenance in progress"
  kick-message: "&cThe server is in maintenance."
  bypass-permission: "stellar.maintenance.bypass"
```

**`spigot/config.yml`**

```yaml
name: "Hub-02"
group: "HUB"
redis:
  host: "localhost"
  port: 6379
  password: ""
  db: 15
maintenance:
  bypass-permission: "stellar.maintenance.bypass"
  kick-message: "&cThis server is restarting for maintenance."
  time-reboot: 4
  announces-reboot: [3, 2, 1]
  announcement-message: "&c{server} is rebooting in {minutes} minute(s)."
  actions: "kick-all" # kick-all | stop
```

`region` y `group` deben coincidir exactamente con los valores admitidos por los enums (`ProxyRegion` y `ServerGroup`); de lo contrario el plugin no arranca. `time-reboot` está en minutos y `announces-reboot` define los minutos restantes en los que se anuncia `{minutes}`. En `spigot`, si `redis.password` está vacío se intenta `REDIS_PASSWORD` y, como último recurso, la sección `Redis.Pass` de la configuración de Proton (si existe).

## Comandos

| Comando | Permiso | Descripción |
|---|---|---|
| `/hub` (alias `/lobby`) | Ninguno (solo jugadores) | Busca un hub disponible distinto al servidor actual y envía al jugador. Si el servidor se llama `Prison`, envía fijo a `Hub-02`. |
| `/server <nombre>` | `stellar.command.server` | Busca el servidor por nombre y envía al jugador mediante el canal `BungeeCord`. |
| `/stellarenvironment` | Ninguno | Muestra nombre, grupo y servidores con jugadores (diagnóstico). |
| `/maintenance on\|off` | `stellar.servermonitor` | Activa o desactiva el mantenimiento global. En Spigot, `on` inicia además el conteo de reinicio local. |
| `/maintenance add\|remove player <nombre>` | `stellar.servermonitor` | Añade o quita un UUID de la lista de excepciones. El jugador debe haber estado conectado antes. |
| `/maintenance add\|remove rank <prioridad>` | `stellar.servermonitor` | Añade o quita una prioridad exenta (incluye esa prioridad y las superiores). |

## Permisos

| Permiso | Uso |
|---|---|
| `stellar.servermonitor` | Ver avisos del Server Monitor y ejecutar `/maintenance`. |
| `stellar.maintenance.bypass` | Entrar y permanecer durante el mantenimiento (configurable con `maintenance.bypass-permission`). |
| `stellar.priority.<1..100>` | Prioridad del staff; se toma la más alta. Un miembro ve la actividad de prioridad igual o inferior (`viewer >= target`). |
| `stellar.command.server` | Usar `/server`. |
| `minecraft.command.whitelist` / `bukkit.command.whitelist` | Permiso vanilla necesario para que `/whitelist on\|off` se detecte y notifique. |

Ejemplo con LuckPerms:

```bash
lp user HyterMC_Owner permission set stellar.priority.100 true
lp user HyterMC_Admin permission set stellar.priority.50 true
lp user HyterMC_Mod   permission set stellar.priority.25 true
lp group staff permission set stellar.servermonitor true
lp group staff permission set stellar.command.server true
```

## Contribuir

Las contribuciones externas se realizan mediante **Fork + Pull Request** hacia `main`. Antes de abrir un PR:

1. Lee [`CONTRIBUTING.md`](CONTRIBUTING.md) y el [`Código de Conducta`](CODE_OF_CONDUCT.md).
2. Verifica que `mvn -B -ntp clean verify` pasa en tu fork.
3. Rellena la plantilla del PR con una descripción clara y cómo probaste el cambio.
4. No incluyas secretos, credenciales ni binarios. Los mantenedores aplicarán las etiquetas de clasificación durante el triage (los colaboradores externos no pueden etiquetar).

El repositorio automatiza el triage con:

- **Label Gate:** exige al menos una etiqueta de clasificación válida, detecta combinaciones contradictorias y valida que `approved` cuente con una aprobación real de un mantenedor.
- **Review Bot:** análisis determinista de seguridad y coherencia (secretos, archivos sensibles, workflows, intención frente a diff, etiquetas) con reglas propias del repositorio. El bot **solo recomienda**; nunca aprueba merges ni decide por un mantenedor.
- **CI:** compilación y pruebas Maven en cada PR y push a `main`; auditoría de seguridad (OSV + escaneo de secretos).
- **Notificaciones Discord:** dos canales separados. El de **cambios** (apertura/actualización de PR, revisiones, resultados del Review Bot, releases y PR integrado) y el de **operación** (resultados de CI y auditoría, errores de compilación, alertas de seguridad y un **changelog verificado** por cada integración en `main`: qué cambió y qué probar para confirmarlo).

Consulta el vocabulario completo de etiquetas en [`.github/LABELS.md`](.github/LABELS.md).

## Seguridad

No abras issues públicos para vulnerabilidades. Sigue el proceso descrito en [`SECURITY.md`](SECURITY.md).

## Releases

Las releases solo pueden publicarse desde `main` mediante el workflow manual `Release · SemVer` (aprobación explícita de un mantenedor con permisos de escritura): valida la versión frente a `pom.xml` y `CHANGELOG.md`, compila y ejecuta las pruebas, crea el tag anotado `vX.Y.Z`, publica la GitHub Release con los tres JAR como adjuntos y notifica a Discord. Los detalles están en [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Soporte

Soporte por **Discord**: [discord.gg/tWm4rdkDhX](https://discord.gg/tWm4rdkDhX) — nuestro canal oficial de ayuda. Más detalles en [`SUPPORT.md`](SUPPORT.md).
