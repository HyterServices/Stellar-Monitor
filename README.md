# Stellar

Armé Stellar como un plugin de red para Minecraft: un proxy (BungeeCord) y
varios servidores (Spigot) que se enteran de lo que pasa en los demás mediante
Redis. Toda la comunicación va por el canal `STELLAR` con Pub/Sub.

## Módulos

- `api`: modelos, `StellarHandler`, el bus de paquetes Pidgin y el Server Monitor.
- `proxy`: plugin de BungeeCord, enrutamiento a hubs, mantenimiento global y MOTD de mantenimiento.
- `spigot`: plugin de los servidores, comandos, detección de `/whitelist` y conteo de reinicio.

## Permisos que puse

| Permiso | Para qué lo dejé |
|---|---|
| `stellar.servermonitor` | Ver logs del monitor y administrar `/maintenance`. |
| `stellar.maintenance.bypass` | Entrar y permanecer durante mantenimiento (configurable). |
| `stellar.priority.<1..100>` | Prioridad del staff. Tomo la más alta que tengas. |
| `stellar.command.server` | Usar `/server`. |

El monitor y sus colores los dejé fijos en el código, no van en el `config.yml`.

`/maintenance on|off` cambia el modo global. También se puede administrar la
lista de acceso con `/maintenance add|remove player <nombre>` y
`/maintenance add|remove rank <prioridad>`; una prioridad configurada permite
entrar a ese rango y a los superiores. Ejecutar `on` desde Spigot inicia el
conteo de reinicio local; desde el proxy solo cambia el modo y el MOTD.

## Jerarquía

Un staff ve actividad de su rango o de uno más bajo. Un Admin (50) ve a un
Mod (25) y a otros Admins, pero no ve la actividad de un Owner (100). Quien no
tiene prioridad no ve nada de esto.

## Compilación

Es Maven multi-módulo con Java 8:

```bash
mvn clean package
```

El desglose completo, con funciones, flujos, comandos y ejemplos, lo dejé en
`DOCUMENTACION.md`.
