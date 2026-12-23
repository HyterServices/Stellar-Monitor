# Documentación de Stellar

Acá documentamos todo lo que construimos en el plugin, separado por módulos y sistemas. HyterServices.

---

## 1. Qué es Stellar y cómo está parado

Stellar es una red de Minecraft con un proxy BungeeCord y varios servidores
Spigot. Lo que hicimos fue que cada servidor publica su estado cada 3 segundos y
los demás se enteran por Redis. Así el proxy sabe dónde hay lugar para mandar
jugadores y el staff ve lo que pasa en toda la red.

Son tres módulos Maven:

| Módulo | Qué contiene |
|---|---|
| `api` | Modelos (`Proxy`, `Server`), `StellarHandler`, el bus de paquetes Pidgin y el Server Monitor. |
| `proxy` | El plugin de BungeeCord: manda al hub, redirige kicks y corta el login en mantenimiento. |
| `spigot` | El plugin de cada servidor: publica su estado, tiene los comandos y detecta `/whitelist`. |

### Cómo se comunican

Usamos Redis para dos cosas:

1. **Pub/Sub**: el canal se llama `STELLAR`. Los paquetes viajan como
   `id;timestamp;firma;json`, firmados con HMAC-SHA256 (la clave deriva de la
   contraseña de Redis) y con ventana anti-replay de 120 segundos: los mensajes
   sin firma válida se descartan. Cada nodo se suscribe al arrancar y escucha
   los paquetes de los demás, incluidos los suyos.
2. **Caché**: hash con clave `stellar:proxy-cache:<nombre>` y
   `stellar:server-cache:<nombre>`. Les pusimos `expire` de 10 segundos. Como el
   heartbeat va cada 3 segundos, un servidor que muere se cae de la caché.
   También dejamos las claves `stellar:maintenanceMode`,
   `stellar:maintenanceList`, `stellar:maintenanceRanks` y
   `stellar:knownPlayers` para el estado, las excepciones de rango y los UUID
   de jugadores vistos previamente.

El hilo que escucha Redis es un hilo dedicado con reconexión y backoff
(exclusivo de Pidgin). Por eso en Spigot despachamos los listeners en el hilo
principal de Bukkit y los mensajes a jugadores del proxy van por el scheduler.

---

## 2. Módulo `api`

### Modelos

**`Proxy`**. Guardamos nombre, puerto, `ProxyStatus`, `ProxyRegion` y dos
`AtomicInteger` (jugadores online y máximo). Le dejamos tres constructores: uno
vacío para el handler, uno con región para el heartbeat y uno desde JSON.
`toJsonObject()` arma lo que se publica, `refresh()` actualiza lo que llegó y
`cache()` escribe el hash en Redis con el TTL de 10 s.

**`Server`**. Lo mismo pero con más datos: `ServerPerformance` (TPS y tick),
`ServerStatus`, `ServerGroup`, jugadores, lista de ops y lista de whitelisted.
El constructor que recibe el `JavaPlugin` saca todo del servidor de Bukkit.
`canJoin(uuid)` es el que decide si alguien entra: si whitelist, solo ops y
whitelisted; si está lleno, no; y si está offline, no.

**`ServerPerformance`**. Guardamos `tps` y `fullTick`, con su JSON.

**Enums**. `ProxyStatus` (ONLINE/OFFLINE), `ProxyRegion` (EUROPE, AUSTRALIA,
UNITED_STATES), `ServerStatus` (ONLINE, OFFLINE, WHITELISTED) y `ServerGroup`
(HUB, HCF, KIT_MAP, PRACTICE, BUNKERS, BUNKERS_LOBBY, UHC, EARTH, ONE_BLOCK,
MINI_GAMES, DEV, SURVIVAL, GENS, KIT_PVP, SKY_BLOCK, PRISON, FACTIONS,
SKY_WARS, BED_WARS).

**Comparadores**. Dejamos uno por campo (`Players`, `Port`, `Status`, `Group` y
`Region`) para ordenar proxies y servidores.

### `StellarHandler`

Es el registro en memoria. En `load()` leemos la caché de Redis y armamos las listas
de proxies y servidores. De ahí sacamos:

- `proxyFromName()` / `serverFromName()`: búsqueda ignorando mayúsculas.
- `getSortedProxies()` / `getSortedServers()`: listas ordenadas.
- `getAvailableServers(uuid, [grupos])`: filtra por grupo, descarta OFFLINE,
  descarta servidores llenos (salvo ops) y respeta whitelist.
- `getPlayersOnNetwork()` / `getPlayersOnRegion()`: suma de jugadores.

### Pidgin (el bus de mensajes)

Es el sistema de paquetes:

- `PidginHandler`: crea el `JedisPool`, abre la suscripción (hilo dedicado con
  reconexión), publica con `sendPacket()` firmando cada mensaje, crea paquetes
  con `buildPacket(id)` y registra paquetes y listeners por reflexión.
- `PacketSigner`: firma y verifica los mensajes con HMAC-SHA256; la clave deriva
  de la contraseña de Redis y hay ventana anti-replay de 120 segundos.
- `PidginPubSub.onMessage()`: verifica la firma del mensaje `id;timestamp;firma;json`,
  arma el paquete, lo deserializa y llama a los métodos con
  `@IncomingPacketHandler` (despachados por el dispatcher del handler).
- `Packet`: interfaz con `id()`, `serialize()` y `deserialize()`.
- `PacketListener` / `PacketListenerData`: guardamos el método, la instancia y la
  clase del paquete que le interesa.
- `PacketExceptionHandler`: se usa al publicar si algo sale mal.

### Paquetes registrados

| ID | Paquete | Para qué lo usamos |
|---|---|---|
| 454 | `ProxyUpdatePacket` | Estado de un proxy (jugadores, región, online). |
| 455 | `ServerUpdatePacket` | Estado de un servidor (jugadores, grupo, whitelist). |
| 456 | `MaintenanceKickPacket` | Desconectar jugadores no exentos por mantenimiento. |
| 457 | `MaintenanceListPacket` | Agregar/sacar jugadores por UUID o rangos por prioridad. |
| 458 | `MaintenanceModePacket` | Prender/apagar el modo mantenimiento. |
| 459 | `WhitelistCommandPacket` | Avisar que alguien corrió `/whitelist on/off`. |

### Server Monitor

Lo pusimos en `api` para que los dos lados usen lo mismo:

- `ServerMonitor`: arma los textos, guarda el último estado por servidor para
  no repetir avisos y aplica permisos + prioridad antes de mandar.
- `MonitorViewer`: la vista genérica de un jugador (prioridad, permiso y
  `sendMessage`). Las implementaciones están en cada módulo (`ProxyMonitor` y
  `SpigotMonitor`).
- `PriorityUtil`: sacamos la prioridad de los permisos `stellar.priority.<n>` y
  comparamos quién puede ver a quién.
- `WhitelistCommandPacket`: el paquete 459 con servidor, staff, prioridad,
  acción y color.

Los colores y el permiso del monitor los dejamos fijos en el código. No tocamos el
`config.yml` para esto porque es interno del plugin.

---

## 3. Módulo `proxy` (BungeeCord)

### `Stellar`

En `onEnable()` hacemos esto en orden: armamos el `StellarConfig`, tomamos `name` y
`region` (si falta algo, lanzamos RuntimeException), abrimos Redis, registramos los seis
paquetes, creamos el `StellarHandler`, registramos `StellarListener`, `HubListener` y
`MaintenanceListener`, registramos `/maintenance` y schedulamos el `StellarRunnable`
cada 3 segundos. También desactivamos el comando `/server` de Bungee para que lo
maneje el servidor.

En `onDisable()` mandamos el proxy como OFFLINE, lo guardamos en caché, publicamos el
`ProxyUpdatePacket` y cerramos el pool.

### `HubListener`

- `onPing`: sumamos los jugadores de todos los servidores y se los ponemos al ping
  del proxy.
- `onStaffServerSwitch`: si el que entra es staff, mandamos el aviso de entrada o
  de cambio de servidor. Acá aplicamos la jerarquía: solo lo recibe quien tiene
  prioridad igual o mayor a la del que se movió, incluido el propio staff.
- `onPostLogin`: si el jugador no tiene servidor, elegimos uno de los hubs con
  `getAvailableServers(..., HUB)` al azar. Si no hay o no existe el `ServerInfo`,
  lo desconectamos con *Exit code: 1* o *Exit code: 2*.
- `onKick`: si el motivo contiene "Server closed", lo mandamos a otro hub. Si no
  hay hub, lo desconectamos.
- `onDisconnect`: lo agregamos nosotros. Si se va un staff, mandamos el aviso con el mismo
  filtro de jerarquía.

Los mensajes de staff los dejamos con el prefix `[HyterMC]` en aqua.

### `MaintenanceListener`

En `PostLogin` con prioridad `LOWEST`: si el modo mantenimiento está prendido y
el jugador no tiene permiso de bypass ni está exento por UUID/rango, desconectamos
al jugador. También bloqueamos conexiones a servidores durante el mantenimiento.
La MOTD de ping del proxy y el texto de kick se pueden configurar. El comando
`/maintenance` cambia el modo global; desde el proxy no inicia el reinicio.

### `StellarListener` (proxy)

- `onProxyUpdate`: creamos o actualizamos un `Proxy`.
- `onServerUpdate`: creamos o actualizamos un `Server` y le pasamos el cambio de estado
  al `ProxyMonitor`; el proxy es el único que publica los logs del monitor para
  que no se repitan con los que antes enviaba cada Spigot.
- `onWhitelistCommand`: se lo pasamos al `ProxyMonitor`.
- `onMaintenanceKick`: desconectamos a los jugadores no exentos del proxy.
- `onMaintenanceMode`: prendemos/apagamos el flag en el handler.
- `onMaintenanceList`: agregamos o sacamos el UUID de la lista.

### `StellarRunnable`

Cada 3 segundos armamos un `Proxy` con los jugadores del proxy y el `playerLimit`,
lo cacheamos en Redis y publicamos el `ProxyUpdatePacket`.

### `StellarAPI` y `StaffPriority`

`StellarAPI` son getters estáticos: `getProxies()`, `getServers()`,
`proxyFromName()`, `serverFromName()`, `getProxyName()` y `getProxyRegion()`.
`StaffPriority` solo llama a `PriorityUtil.getPriority(player::hasPermission)`.

---

## 4. Módulo `spigot`

### `Stellar`

En `onEnable()` hacemos `saveDefaultConfig()`, sacamos Redis del config (con fallback
a la variable `REDIS_PASSWORD` y al config de Proton), tomamos `name` y `group`,
abrimos Redis, registramos los paquetes, el handler, los listeners, el scheduler de
3 segundos, los comandos y el canal `BungeeCord`.

En `onDisable()` marcamos el servidor como OFFLINE, lo cacheamos, publicamos el paquete
y cerramos el pool.

### `StellarRunnable`

Cada 3 segundos armamos un `Server` desde Bukkit (jugadores, máximo, ops,
whitelist y estado), lo cacheamos y publicamos el `ServerUpdatePacket`. Si `stopping`
está prendido, lo mandamos como OFFLINE.

### `StellarListener` (spigot)

Igual que en el proxy: actualizamos proxies y servidores, pasamos el cambio de estado
sin publicar logs localmente (los publica el proxy para evitar duplicados), y
mantenemos el modo mantenimiento. Al desactivarlo, cancelamos el conteo local.

### `WhitelistListener`

Lo agregamos nosotros. Escuchamos `PlayerCommandPreprocessEvent` en `MONITOR`, nos quedamos
con `/whitelist on` y `/whitelist off`, chequeamos que sea staff y que tenga el
permiso de vanilla, y publicamos el paquete 459 por Redis en async. Si no, no
anotamos nada.

### `MaintenanceCommand` y `MaintenanceCountdown`

`/maintenance on|off` cambia el modo global. `/maintenance add|remove player
<nombre>` administra UUIDs; `/maintenance add|remove rank <prioridad>` permite
esa prioridad y superiores. Los nombres offline se resuelven desde los UUID
guardados por Stellar cuando el jugador estuvo online. Los comandos existen en
proxy y Spigot y requieren `stellar.servermonitor`.

El `on` ejecutado desde Spigot inicia un temporizador local usando
`maintenance.time-reboot`, anuncia los minutos enumerados en
`maintenance.announces-reboot` y finalmente ejecuta `maintenance.actions`
(`kick-all` o `stop`). `kick-all` respeta el permiso de bypass y la lista de
UUID/rangos; `stop` apaga solo el Spigot donde se inició el temporizador. `off`
cancela el temporizador. El `on` ejecutado desde proxy cambia el modo global y
su MOTD, pero no inicia un conteo.

### `BungeeUtil.sendToServer`

Escribimos `Connect` y el nombre del servidor en el canal `BungeeCord`, le mandamos
el mensaje al jugador y listo.

---

## 5. Comandos

| Comando | Permiso | Ejemplo | Qué hace |
|---|---|---|---|
| `/hub` (alias `/lobby`) | Ninguno, pero solo jugadores | `/hub` | Busca un hub disponible, menos el servidor actual, y manda al jugador. Si el servidor se llama `Prison`, manda fijo a `Hub-02`. |
| `/server [nombre]` | `stellar.command.server` | `/server KitMap-01` | Busca el servidor por nombre y manda al jugador con `BungeeUtil`. |
| `/stellarenvironment` | Ninguno | `/stellarenvironment` | Muestra nombre, grupo y qué servidores tienen jugadores. Es un dump para debug. |

Ejemplos de respuesta:

```
/server -> That server doesn't exist!
/hub     -> Unable to find a suitable hub, please try again later!
```

---

## 6. Permisos

| Permiso | Quién lo usa | Para qué |
|---|---|---|
| `stellar.priority.100` ... `stellar.priority.1` | Staff | Definen la jerarquía. Tomamos el número más alto. |
| `stellar.servermonitor` | Staff | Ver logs del monitor y ejecutar `/maintenance`. |
| `stellar.maintenance.bypass` | Staff/configuración | Entrar y permanecer durante mantenimiento; el nodo puede configurarlo con `maintenance.bypass-permission`. |
| `stellar.command.server` | Staff | Usar `/server`. |
| `minecraft.command.whitelist` / `bukkit.command.whitelist` | Staff | Poder correr `/whitelist on/off` y que se registre. |

### Cómo lo dejamos configurado

Owner 100, Admin 50, Mod 25:

```bash
lp user HyterMC_Owner permission set stellar.priority.100 true
lp user HyterMC_Admin permission set stellar.priority.50 true
lp user HyterMC_Mod   permission set stellar.priority.25 true

lp group staff permission set stellar.servermonitor true
lp group staff permission set stellar.command.server true
```

### Quién ve la actividad de quién

| Actividad de | Owner (100) | Admin (50) | Mod (25) |
|---|---|---|---|
| Owner (100) | Sí | **No** | **No** |
| Admin (50) | Sí | Sí | **No** |
| Mod (25) | Sí | Sí | Sí |

La regla que pusimos fue: `viewer > 0 && viewer >= target`. El que no es staff
(prioridad 0) no ve nada de esto.

---

## 7. Mensajes del Server Monitor

Cambio a OFFLINE:

```
&e&l[Server Monitor]&r &4Hub-02&r &fIt is rebooting, it will take a moment. &c(OFFLINE)&r
```

Cambio a ONLINE:

```
&e&l[Server Monitor]&r &4Hub-02&r &fThe server has started successfully. &a(ONLINE)&r
```

Whitelist:

```
&e&l[Server Monitor]&r &6Admin&r &fHas executed &e/whitelist on&r &fon &4Hub-02&r.
&e&l[Server Monitor]&r &bOwner&r &fHas executed &c/whitelist off&r &fon &4Hub-02&r.
```

El título va en `&e&l`, el servidor en `&4`, el staff usa el color de su
prioridad (Owner `&b`, Admin `&6`, Mod `&a`) y el comando va en `&e` para `on`
y en `&c` para `off`.

---

## 8. Configuración

La configuración del monitor no va acá. Además de los valores para levantar el
plugin, estos son los valores de mantenimiento y reinicio:

**`proxy/config.yml`**

```yaml
name: "US-Proxy"
region: "UNITED_STATES"
redis:
  host: 127.0.0.1
  port: 1111
  password: ""   # usa la variable de entorno REDIS_PASSWORD o tu config local; nunca subas credenciales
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
  password: ""   # usa REDIS_PASSWORD o tu config local; nunca subas credenciales
  db: 15
maintenance:
  bypass-permission: "stellar.maintenance.bypass"
  kick-message: "&cThis server is restarting for maintenance."
  time-reboot: 4
  announces-reboot: [3, 2, 1]
  announcement-message: "&c{server} is rebooting in {minutes} minute(s)."
  actions: "kick-all"
```

`region` y `group` tienen que ser valores exactos de los enums, si no el
plugin no arranca. `time-reboot` está en minutos; `announces-reboot` define los
minutos restantes en los que se anuncia `{minutes}`. `actions` acepta `kick-all`
o `stop`.

Los comandos son:

```text
/maintenance on
/maintenance off
/maintenance add player <nombre>
/maintenance remove player <nombre>
/maintenance add rank <prioridad>
/maintenance remove rank <prioridad>
```

Los jugadores offline deben haber estado conectados previamente para que Stellar
conozca su UUID. No se consulta ningún servicio externo.

---

## 9. Flujos que armamos

**Arranca un servidor**: el `StellarRunnable` publica su estado → los demás
crean o actualizan el `Server` → el `ServerMonitor` ve `OFFLINE -> ONLINE` y
manda el aviso a quien tenga `stellar.servermonitor`.

**Se cae un servidor**: `onDisable()` publica OFFLINE → los demás ven
`ONLINE -> OFFLINE` y mandan el aviso de rebooting.

**Entra un jugador**: `onPostLogin` lo manda a un hub con lugar →
`onStaffServerSwitch` avisa al staff según la jerarquía.

**Alguien corre `/whitelist on`**: el `WhitelistListener` lo detecta → manda el
paquete 459 → el proxy publica una sola vez el aviso, filtrado por permiso y
prioridad.

**Mantenimiento**: `/maintenance on` cambia el estado compartido por Redis.
El proxy actualiza su MOTD y bloquea conexiones salvo bypass, UUIDs o rangos
autorizados. Si se ejecuta en Spigot, inicia el conteo local y termina en la
acción configurada. Al apagar un Spigot, no se intenta programar ningún aviso
en ese plugin deshabilitado.
