package cc.hyterdev.stellar;

import lombok.Getter;

import cc.hyterdev.stellar.pidgin.PidginHandler;
import cc.hyterdev.stellar.proxy.Proxy;
import cc.hyterdev.stellar.proxy.comparator.ProxyPlayersComparator;
import cc.hyterdev.stellar.proxy.comparator.ProxyPortComparator;
import cc.hyterdev.stellar.proxy.comparator.ProxyRegionComparator;
import cc.hyterdev.stellar.proxy.comparator.ProxyStatusComparator;
import cc.hyterdev.stellar.proxy.fetch.ProxyRegion;
import cc.hyterdev.stellar.proxy.fetch.ProxyStatus;
import cc.hyterdev.stellar.server.Server;
import cc.hyterdev.stellar.server.comparator.ServerGroupComparator;
import cc.hyterdev.stellar.server.comparator.ServerPlayersComparator;
import cc.hyterdev.stellar.server.comparator.ServerPortComparator;
import cc.hyterdev.stellar.server.comparator.ServerStatusComparator;
import cc.hyterdev.stellar.server.fetch.ServerGroup;
import cc.hyterdev.stellar.server.fetch.ServerStatus;
import cc.hyterdev.stellar.util.PriorityUtil;
import java.util.logging.Logger;
import redis.clients.jedis.Jedis;
import redis.clients.jedis.JedisPool;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import redis.clients.jedis.ScanParams;
import redis.clients.jedis.ScanResult;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class StellarHandler {

    @Getter private JedisPool pool;

    @Getter private List<Proxy> proxies;
    @Getter private List<Server> servers;

    @Getter private volatile boolean maintenanceMode;
    @Getter private List<UUID> maintenanceList;
    @Getter private List<Integer> maintenanceRanks;
    private final Map<String, UUID> knownPlayers = new ConcurrentHashMap<>();

    public static final String PROXY_CACHE_KEY = "stellar:proxy-cache:";
    public static final String SERVER_CACHE_KEY = "stellar:server-cache:";

    public static final String PROXY_LOOKUP_KEY = "stellar:proxy-lookup:";
    public static final String SERVER_LOOKUP_KEY = "stellar:server-lookup:";
    public static final String KNOWN_PLAYERS_KEY = "stellar:knownPlayers";

    public StellarHandler(JedisPool pool) {
        this.pool = pool;
        // Listas concurrentes: las toca el hilo principal en load() y el hilo
        // de Redis en los listeners de actualizacion de proxies/servidores.
        this.proxies = new CopyOnWriteArrayList<>();
        this.servers = new CopyOnWriteArrayList<>();
        this.maintenanceList = new CopyOnWriteArrayList<>();
        this.maintenanceRanks = new CopyOnWriteArrayList<>();

        this.load();
    }

    public void load() {

        final Logger logger = Logger.getLogger("Stellar");

        try (Jedis jedis = this.pool.getResource()) {

            this.maintenanceList.clear();
            this.maintenanceRanks.clear();
            this.knownPlayers.clear();
            this.proxies.clear();
            this.servers.clear();

            final String maintenanceModeRaw = jedis.get("stellar:maintenanceMode");
            if (maintenanceModeRaw != null) {
                this.maintenanceMode = Boolean.parseBoolean(maintenanceModeRaw);
            }

            final String maintenanceListRaw = jedis.get("stellar:maintenanceList");

            if (maintenanceListRaw != null) {

                try {
                    this.maintenanceList.addAll(PidginHandler.GSON.<List<String>>fromJson(maintenanceListRaw,ArrayList.class).stream().map(UUID::fromString).collect(Collectors.toList()));
                } catch (Exception e) {
                    this.maintenanceList.clear();
                }

            }

            final String maintenanceRanksRaw = jedis.get("stellar:maintenanceRanks");
            if (maintenanceRanksRaw != null) {
                try {
                    this.maintenanceRanks.addAll(PidginHandler.GSON.<List<Integer>>fromJson(maintenanceRanksRaw,ArrayList.class));
                } catch (Exception e) {
                    this.maintenanceRanks.clear();
                }
            }

            for (Map.Entry<String, String> knownPlayer : jedis.hgetAll(KNOWN_PLAYERS_KEY).entrySet()) {
                try {
                    this.knownPlayers.put(knownPlayer.getKey(), UUID.fromString(knownPlayer.getValue()));
                } catch (IllegalArgumentException e) {
                    logger.warning("Ignoring invalid stored UUID for player " + knownPlayer.getKey());
                }
            }

            for (String path : scanKeys(jedis, PROXY_CACHE_KEY + "*")) {

                try {
                    final String name = path.substring(PROXY_CACHE_KEY.length());

                    final Map<String,String> map = jedis.hgetAll(path);

                    if (map == null || map.isEmpty()) {
                        continue;
                    }

                    Proxy proxy = this.proxyFromName(name);

                    if (proxy == null) {
                        final int port = map.get("port") != null ? Integer.parseInt(map.get("port")) : 25565;
                        this.proxies.add(proxy = new Proxy(name,port));
                    }

                    if (map.get("status") != null) {
                        proxy.setStatus(ProxyStatus.valueOf(map.get("status")));
                    }

                    if (map.get("region") != null) {
                        proxy.setRegion(ProxyRegion.valueOf(map.get("region")));
                    }

                    if (map.get("onlinePlayers") != null) {
                        proxy.setOnlinePlayers(Integer.parseInt(map.get("onlinePlayers")));
                    }

                    if (map.get("maximumPlayers") != null) {
                        proxy.setMaximumPlayers(Integer.parseInt(map.get("maximumPlayers")));
                    }
                } catch (RuntimeException e) {
                    logger.warning("Ignoring invalid proxy cache entry " + path + ": " + e.getMessage());
                }

            }

            for (String path : scanKeys(jedis, SERVER_CACHE_KEY + "*")) {

                try {
                    final String name = path.substring(SERVER_CACHE_KEY.length());

                    final Map<String, String> map = jedis.hgetAll(path);

                    if (map == null || map.isEmpty()) {
                        continue;
                    }

                    Server server = this.serverFromName(name);

                    if (server == null) {
                        final int port = map.get("port") != null ? Integer.parseInt(map.get("port")) : 25565;
                        this.servers.add(server = new Server(name,port));
                    }

                    if (map.get("status") != null) {
                        server.setStatus(ServerStatus.valueOf(map.get("status")));
                    }

                    if (map.get("group") != null) {
                        server.setGroup(ServerGroup.valueOf(map.get("group")));
                    }

                    if (map.get("onlinePlayers") != null) {
                        server.setOnlinePlayers(Integer.parseInt(map.get("onlinePlayers")));
                    }

                    if (map.get("maximumPlayers") != null) {
                        server.setMaximumPlayers(Integer.parseInt(map.get("maximumPlayers")));
                    }

                    if (map.get("oppedPlayers") != null) {
                        server.setOppedPlayers(PidginHandler.GSON.<List<String>>fromJson(map.get("oppedPlayers"),ArrayList.class).stream().map(UUID::fromString).collect(Collectors.toList()));
                    }

                    if (map.get("whitelistedPlayers") != null) {
                        server.setWhitelistedPlayers(PidginHandler.GSON.<List<String>>fromJson(map.get("whitelistedPlayers"),ArrayList.class).stream().map(UUID::fromString).collect(Collectors.toList()));
                    }
                } catch (RuntimeException e) {
                    logger.warning("Ignoring invalid server cache entry " + path + ": " + e.getMessage());
                }

            }
        } catch (Exception e) {
            final String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            logger.severe("Failed to load data from Redis: " + message);
            if (message.contains("NOAUTH")) {
                logger.severe("REDIS AUTHENTICATION FAILED! Please check your credentials.");
            }
        }

    }

    /**
     * Recorre las claves con SCAN (no bloqueante) en lugar de KEYS.
     */
    private static List<String> scanKeys(Jedis jedis, String pattern) {
        final List<String> keys = new ArrayList<>();
        final ScanParams params = new ScanParams().match(pattern).count(100);
        String cursor = ScanParams.SCAN_POINTER_START;
        do {
            final ScanResult<String> result = jedis.scan(cursor, params);
            keys.addAll(result.getResult());
            cursor = result.getStringCursor();
        } while (!ScanParams.SCAN_POINTER_START.equals(cursor));
        return keys;
    }

    public Server serverFromName(String name) {
        return this.servers.stream().filter(server -> server.getName().equalsIgnoreCase(name)).findFirst().orElse(null);
    }

    public Proxy proxyFromName(String name) {
        return this.proxies.stream().filter(proxy -> proxy.getName().equalsIgnoreCase(name)).findFirst().orElse(null);
    }

    public List<Proxy> getSortedProxies() {
        return Collections.unmodifiableList(this.proxies.stream()
                .sorted(new ProxyRegionComparator().reversed()
                .thenComparing(new ProxyPlayersComparator().reversed()
                .thenComparing(new ProxyPortComparator().reversed())
                .thenComparing(new ProxyStatusComparator().reversed())))
                .collect(Collectors.toList())
        );
    }

    public List<Server> getSortedServers() {
        return Collections.unmodifiableList(this.servers.stream()
                .sorted(new ServerGroupComparator().reversed()
                .thenComparing(new ServerPlayersComparator().reversed()
                .thenComparing(new ServerPortComparator()).reversed()
                .thenComparing(new ServerStatusComparator().reversed())))
                .collect(Collectors.toList())
        );
    }

    public List<Server> getAvailableServers(UUID uuid) {
        return this.getAvailableServers(uuid,Arrays.asList(ServerGroup.values()));
    }

    public List<Server> getAvailableServers(UUID uuid,ServerGroup group) {
        return this.getAvailableServers(uuid,Arrays.asList(group));
    }

    public List<Server> getAvailableServers(UUID uuid,List<ServerGroup> groups) {

        final List<Server> toReturn = new ArrayList<>();

        for (Server server : this.servers) {

            if (!groups.contains(server.getGroup())) {
                continue;
            }

            if (server.getStatus().equals(ServerStatus.OFFLINE)) {
                continue;
            }

            if (server.getOnlinePlayers().get() >= server.getMaximumPlayers().get() && !server.getOppedPlayers().contains(uuid)) {
                continue;
            }

            if (server.getStatus().equals(ServerStatus.WHITELISTED) && !(server.getOppedPlayers().contains(uuid) || server.getWhitelistedPlayers().contains(uuid))) {
                continue;
            }

            toReturn.add(server);
        }

        return toReturn;
    }

    public int getPlayersOnNetwork() {
        return this.getPlayersOnRegion(Arrays.asList(ProxyRegion.values()));
    }

    public int getPlayersOnRegion(List<ProxyRegion> regions) {

        final AtomicInteger toReturn = new AtomicInteger(0);

        for (Proxy proxy : this.proxies) {

            if (!regions.contains(proxy.getRegion())) {
                continue;
            }

            toReturn.addAndGet(proxy.getOnlinePlayers().get());
        }

        return toReturn.get();

    }

    public synchronized void setMaintenanceMode(boolean enabled) {
        try (Jedis jedis = this.pool.getResource()) {
            jedis.set("stellar:maintenanceMode", Boolean.toString(enabled));
        }
        this.maintenanceMode = enabled;
    }

    public UUID getKnownPlayer(String name) {
        return name == null ? null : this.knownPlayers.get(name.toLowerCase(Locale.ROOT));
    }

    public void rememberPlayer(String name, UUID uuid) {
        if (name == null || name.isEmpty() || uuid == null) {
            return;
        }
        final String normalized = name.toLowerCase(Locale.ROOT);
        this.knownPlayers.put(normalized, uuid);
        try (Jedis jedis = this.pool.getResource()) {
            jedis.hset(KNOWN_PLAYERS_KEY, normalized, uuid.toString());
        }
    }

    public synchronized void addMaintenancePlayer(UUID uuid) {
        if (uuid == null || this.maintenanceList.contains(uuid)) {
            return;
        }
        final List<UUID> updated = new ArrayList<>(this.maintenanceList);
        updated.add(uuid);
        try (Jedis jedis = this.pool.getResource()) {
            jedis.set("stellar:maintenanceList", PidginHandler.GSON.toJson(updated.stream().map(UUID::toString).collect(Collectors.toList())));
        }
        this.maintenanceList.add(uuid);
    }

    public synchronized void removeMaintenancePlayer(UUID uuid) {
        if (uuid == null || !this.maintenanceList.contains(uuid)) {
            return;
        }
        final List<UUID> updated = new ArrayList<>(this.maintenanceList);
        updated.remove(uuid);
        try (Jedis jedis = this.pool.getResource()) {
            jedis.set("stellar:maintenanceList", PidginHandler.GSON.toJson(updated.stream().map(UUID::toString).collect(Collectors.toList())));
        }
        this.maintenanceList.remove(uuid);
    }

    public synchronized void addMaintenanceRank(int priority) {
        validateMaintenanceRank(priority);
        if (this.maintenanceRanks.contains(priority)) {
            return;
        }
        final List<Integer> updated = new ArrayList<>(this.maintenanceRanks);
        updated.add(priority);
        try (Jedis jedis = this.pool.getResource()) {
            jedis.set("stellar:maintenanceRanks", PidginHandler.GSON.toJson(updated));
        }
        this.maintenanceRanks.add(priority);
    }

    public synchronized void removeMaintenanceRank(int priority) {
        validateMaintenanceRank(priority);
        if (!this.maintenanceRanks.contains(priority)) {
            return;
        }
        final List<Integer> updated = new ArrayList<>(this.maintenanceRanks);
        updated.remove(Integer.valueOf(priority));
        try (Jedis jedis = this.pool.getResource()) {
            jedis.set("stellar:maintenanceRanks", PidginHandler.GSON.toJson(updated));
        }
        this.maintenanceRanks.remove(Integer.valueOf(priority));
    }

    public void applyMaintenancePlayer(UUID uuid, boolean allowed) {
        if (uuid == null) {
            return;
        }
        if (allowed) {
            if (!this.maintenanceList.contains(uuid)) {
                this.maintenanceList.add(uuid);
            }
        } else {
            this.maintenanceList.remove(uuid);
        }
    }

    public void applyMaintenanceRank(int priority, boolean allowed) {
        validateMaintenanceRank(priority);
        if (allowed) {
            if (!this.maintenanceRanks.contains(priority)) {
                this.maintenanceRanks.add(priority);
            }
        } else {
            this.maintenanceRanks.remove(Integer.valueOf(priority));
        }
    }

    public boolean isMaintenanceAllowed(UUID uuid, int priority) {
        if (uuid != null && this.maintenanceList.contains(uuid)) {
            return true;
        }
        for (Integer threshold : this.maintenanceRanks) {
            if (threshold != null && priority >= threshold) {
                return true;
            }
        }
        return false;
    }

    private static void validateMaintenanceRank(int priority) {
        if (priority < 1 || priority > PriorityUtil.MAX_PRIORITY) {
            throw new IllegalArgumentException("Maintenance rank must be between 1 and " + PriorityUtil.MAX_PRIORITY + ".");
        }
    }

}
