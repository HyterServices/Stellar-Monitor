package cc.hyterdev.stellar;

import cc.hyterdev.stellar.command.HubCommand;
import cc.hyterdev.stellar.command.MaintenanceCommand;
import cc.hyterdev.stellar.command.ServerCommand;
import cc.hyterdev.stellar.command.StellarEnvironmentCommand;
import lombok.Getter;

import cc.hyterdev.stellar.listener.StellarListener;
import cc.hyterdev.stellar.listener.MaintenancePlayerListener;
import cc.hyterdev.stellar.listener.WhitelistListener;
import cc.hyterdev.stellar.packet.ProxyUpdatePacket;
import cc.hyterdev.stellar.packet.ServerUpdatePacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceKickPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceListPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceModePacket;
import cc.hyterdev.stellar.pidgin.PidginHandler;

import cc.hyterdev.stellar.runnable.StellarRunnable;
import cc.hyterdev.stellar.runnable.MaintenanceCountdown;
import cc.hyterdev.stellar.server.Server;
import cc.hyterdev.stellar.server.fetch.ServerGroup;
import cc.hyterdev.stellar.server.fetch.ServerStatus;

import org.bukkit.plugin.java.JavaPlugin;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class Stellar extends JavaPlugin {

    @Getter
    private static Stellar instance;

    @Getter
    private String serverName;
    @Getter
    private ServerGroup group;

    @Getter
    private PidginHandler pidginHandler;
    @Getter
    private StellarHandler stellarHandler;
    @Getter
    private MaintenanceCountdown maintenanceCountdown;

    @Getter
    private boolean loaded = false;
    @Getter
    private boolean stopping = false;

    public static int fakePlayers = 0;

    @Override
    public void onEnable() {
        instance = this;

        this.saveDefaultConfig();

        String redisHost = this.getConfig().getString("redis.host", "localhost");
        if (redisHost == null || redisHost.isEmpty()) {
            redisHost = "localhost";
        }
        int redisPort = this.getConfig().getInt("redis.port", 6379);
        String redisPassword = this.getConfig().getString("redis.password", "");
        int redisDb = this.getConfig().getInt("redis.db", 15);

        if (redisPassword.isEmpty() && System.getenv("REDIS_PASSWORD") != null) {
            redisPassword = System.getenv("REDIS_PASSWORD");
        }

        if (redisPassword.isEmpty() && this.getServer().getPluginManager().getPlugin("Proton") != null) {
            try {
                org.bukkit.configuration.file.FileConfiguration protonConfig = this.getServer().getPluginManager()
                        .getPlugin("Proton").getConfig();
                if (protonConfig.contains("Redis.Pass")) {
                    redisPassword = protonConfig.getString("Redis.Pass");
                    this.getLogger().info("Resolved Redis password from Proton configuration.");
                }
            } catch (Exception e) {
                this.getLogger().warning("Failed to resolve Redis password from Proton: " + e.getMessage());
            }
        }

        if (redisPassword == null || redisPassword.isEmpty()) {
            this.getLogger().warning("Redis is configured without a password: any process able to reach the Redis "
                    + "server could publish control messages to the network. Set redis.password or the "
                    + "REDIS_PASSWORD environment variable.");
        }

        this.serverName = this.getConfig().getString("name");
        this.group = ServerGroup.valueOf(this.getConfig().getString("group"));

        this.pidginHandler = new PidginHandler(
                redisHost,
                redisPort,
                redisPassword == null || redisPassword.isEmpty() ? null : redisPassword,
                redisDb);

        // Los listeners tocan la API de Bukkit (estado, tasks, jugadores):
        // despachamos los paquetes en el hilo principal, no en el de Redis.
        this.pidginHandler.setPacketDispatcher(task -> {
            try {
                this.getServer().getScheduler().runTask(this, task);
            } catch (Exception e) {
                task.run();
            }
        });

        this.pidginHandler.registerPacket(MaintenanceKickPacket.class);
        this.pidginHandler.registerPacket(MaintenanceListPacket.class);
        this.pidginHandler.registerPacket(MaintenanceModePacket.class);

        this.pidginHandler.registerPacket(ProxyUpdatePacket.class);
        this.pidginHandler.registerPacket(ServerUpdatePacket.class);

        this.stellarHandler = new StellarHandler(this.pidginHandler.getPool());
        this.maintenanceCountdown = new MaintenanceCountdown(this);

        this.pidginHandler.registerListener(new StellarListener());

        this.getServer().getPluginManager().registerEvents(new WhitelistListener(), this);
        this.getServer().getPluginManager().registerEvents(new MaintenancePlayerListener(), this);

        new StellarRunnable().runTaskTimerAsynchronously(this, 0L, 3 * 20L);

        this.getCommand("hub").setExecutor(new HubCommand());
        this.getCommand("server").setExecutor(new ServerCommand());
        this.getCommand("stellarenvironment").setExecutor(new StellarEnvironmentCommand());
        this.getCommand("maintenance").setExecutor(new MaintenanceCommand());

        this.getServer().getMessenger().registerOutgoingPluginChannel(this, "BungeeCord");
    }

    @Override
    public void onDisable() {
        stopping = true;
        if (this.maintenanceCountdown != null) {
            this.maintenanceCountdown.cancel();
        }

        if (this.pidginHandler == null) {
            return;
        }

        try {
            if (this.serverName != null && this.group != null) {
                final Server server = new Server(this.serverName, this.group, this);
                server.setStatus(ServerStatus.OFFLINE);
                server.setOnlinePlayers(0);
                server.cache(this.pidginHandler.getPool());
                this.pidginHandler.sendPacket(new ServerUpdatePacket(server.toJsonObject()));
            }
        } catch (RuntimeException e) {
            this.getLogger().warning("Could not publish the offline state on shutdown: " + e.getMessage());
        } finally {
            this.pidginHandler.shutdown();
            try {
                this.pidginHandler.getPool().close();
            } catch (RuntimeException e) {
                this.getLogger().warning("Could not close the Redis pool: " + e.getMessage());
            }
        }
    }

}
