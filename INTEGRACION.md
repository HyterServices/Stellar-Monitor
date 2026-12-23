# Integración y pruebas de extremo a extremo

Este documento explica cómo probar **Stellar-Monitor** de punta a punta, con Redis y servidores Minecraft reales. Complementa a las pruebas automáticas (que cubren la lógica sin entorno externo) y es el paso recomendado antes de cada release o de tocar la red, el mantenimiento o la detección de whitelist.

## Qué ya está automatizado (no requiere entorno)

El CI ejecuta en cada PR y push:

- `mvn -B -ntp clean verify`: compila y ejecuta las **pruebas unitarias** (modelos, prioridades, serialización de paquetes, `splitPayload`, `ServerMonitor` y el **pipeline de mensajes** `PidginMessagePipelineTest`, que ejercita `onMessage` → construcción del paquete → deserialización → despacho al listener, en memoria).
- `Compatibilidad Java 8`: las mismas pruebas sobre una JVM Temurin 8 real.
- `Security · Audit`: secretos + OSV de dependencias.

Estas pruebas **no** levantan Redis ni un servidor de Minecraft: verifican la lógica, no el transporte real ni la interacción con el juego.

## Qué requiere un entorno real (este arnés)

El transporte Redis Pub/Sub real, los listeners de BungeeCord/Spigot y los comandos del juego solo se pueden comprobar con:

- Un servidor **Redis** accesible (con su contraseña, si la usas).
- Un proxy **BungeeCord** y uno o varios servidores **Spigot** con los plugins instalados.
- Java 8+ en cada nodo (el proyecto compila con `--release 8`).

## Preparación

1. Levanta Redis y anota `host`, `puerto`, `contraseña` y la `base de datos`.
2. Compila con `mvn -B -ntp clean verify` y copia los JAR:
   - `proxy/target/stellar-proxy-<version>.jar` (p. ej. `1.0.1`) → `plugins/` de BungeeCord.
   - `spigot/target/stellar-spigot-<version>.jar` → `plugins/` de cada Spigot.
   - `api/target/stellar-api-<version>.jar` si algún entorno lo necesita por separado.
3. Configura la conexión a Redis en la config de cada plugin (mismo `host`/`puerto`/`password`/`canal STELLAR` en todos los nodos). El canal por defecto es `STELLAR`.

## Escenarios que conviene comprobar

Ejecuta cada escenario con al menos un proxy y un servidor Spigot conectados al mismo Redis:

| Escenario | Qué hacer | Qué esperas |
|---|---|---|
| Estado de servidores | Entra a un Spigot y observa el monitor del proxy | El estado (online/offline/whitelist) y los jugadores se propagan entre nodos |
| Enrutamiento a hub | Ejecuta `/hub` o `/lobby` en el proxy | El jugador es enviado a un hub disponible |
| `/server <nombre>` | Ejecuta `/server` en el proxy | Te envía al servidor indicado (con permiso) |
| Mantenimiento global | `/maintenance on` desde el proxy | MOTD/kick en login, lista de jugadores y rangos; `off` lo revierte |
| Detección de whitelist | `/whitelist on` y `off` en un Spigot | El aviso se publica y se ve centralizado desde el proxy |
| Aislamiento por permisos | Comprueba con jugadores sin `stellar.servermonitor` / `stellar.priority.<n>` | Solo ven la actividad que su permiso/jerarquía permite |
| Mensajes sin firma | Con `redis-cli`, publica en el canal `STELLAR` un mensaje del formato antigo (`PUBLISH STELLAR "454;{}"`) o con firma inválida | El nodo lo descarta y registra `Rejected a Pidgin message with an invalid signature...`; la red no se ve afectada |

## Criterio de "corregido al 100%"

Un cambio se considera verificado cuando: el CI está en verde **y** los escenarios anteriores se comprueban a mano en el entorno real sin regresiones. Si tocas Pub/Sub, paquetes, permisos o mantenimiento, repite la tabla completa.

> Nota: este arnés manual es el complemento humano de las pruebas automáticas. No sustituye al CI; lo precede como paso final antes de liberar.
