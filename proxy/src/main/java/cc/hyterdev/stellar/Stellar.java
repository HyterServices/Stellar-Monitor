package cc.hyterdev.stellar;

import cc.hyterdev.stellar.command.MaintenanceCommand;
import cc.hyterdev.stellar.listener.HubListener;
import lombok.Getter;

import cc.hyterdev.stellar.config.StellarConfig;
import cc.hyterdev.stellar.listener.MaintenanceListener;
import cc.hyterdev.stellar.listener.StellarListener;
import cc.hyterdev.stellar.packet.ProxyUpdatePacket;
import cc.hyterdev.stellar.packet.ServerUpdatePacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceKickPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceListPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceModePacket;
import cc.hyterdev.stellar.packet.monitor.WhitelistCommandPacket;
import cc.hyterdev.stellar.pidgin.PidginHandler;

import cc.hyterdev.stellar.proxy.Proxy;
import cc.hyterdev.stellar.proxy.fetch.ProxyRegion;

import cc.hyterdev.stellar.proxy.fetch.ProxyStatus;
import cc.hyterdev.stellar.runnable.StellarRunnable;
import net.md_5.bungee.api.plugin.Plugin;

import java.util.concurrent.TimeUnit;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class Stellar extends Plugin {

    @Getter private static Stellar instance;

    @Getter private StellarConfig config;

    @Getter private String proxyName;
    @Getter private ProxyRegion proxyRegion;

    @Getter private PidginHandler pidginHandler;
    @Getter private StellarHandler stellarHandler;

    @Override
    public void onEnable() {
        instance = this;

        this.config = new StellarConfig(this);

        this.proxyName = this.config.getConfiguration().getString("name");

        if (this.proxyName == null || this.proxyName.isEmpty()) {
            throw new RuntimeException("Proxy name not set in config.yml");
        }

        final String regionName = this.config.getConfiguration().getString("region");

        if (regionName == null || regionName.isEmpty()) {
            throw new RuntimeException("Proxy region not set in config.yml");
        }

        this.proxyRegion = ProxyRegion.valueOf(regionName);

        String redisHost = this.config.getConfiguration().getString("redis.host", "localhost");
        if (redisHost == null || redisHost.isEmpty()) {
            redisHost = "localhost";
        }
        String redisPassword = this.config.getConfiguration().getString("redis.password", "");
        if ((redisPassword == null || redisPassword.isEmpty()) && System.getenv("REDIS_PASSWORD") != null) {
            redisPassword = System.getenv("REDIS_PASSWORD");
        }

        if (redisPassword == null || redisPassword.isEmpty()) {
            this.getLogger().warning("Redis is configured without a password: any process able to reach the Redis "
                    + "server could publish control messages to the network. Set redis.password or the "
                    + "REDIS_PASSWORD environment variable.");
        }

        this.pidginHandler = new PidginHandler(
                redisHost,
                this.config.getConfiguration().getInt("redis.port", 6379),
                redisPassword == null || redisPassword.isEmpty() ? null : redisPassword,
                this.config.getConfiguration().getInt("redis.db", 15)
        );

        this.pidginHandler.registerPacket(MaintenanceKickPacket.class);
        this.pidginHandler.registerPacket(MaintenanceListPacket.class);
        this.pidginHandler.registerPacket(MaintenanceModePacket.class);

        this.pidginHandler.registerPacket(ProxyUpdatePacket.class);
        this.pidginHandler.registerPacket(ServerUpdatePacket.class);
        this.pidginHandler.registerPacket(WhitelistCommandPacket.class);

        this.stellarHandler = new StellarHandler(this.pidginHandler.getPool());

        this.pidginHandler.registerListener(new StellarListener());

        this.getProxy().getPluginManager().registerListener(this,new HubListener());
        this.getProxy().getPluginManager().registerListener(this,new MaintenanceListener());
        this.getProxy().getPluginManager().registerCommand(this,new MaintenanceCommand());
        this.getProxy().getScheduler().schedule(this,new StellarRunnable(),0,3L,TimeUnit.SECONDS);

        this.getProxy().getConfig().getDisabledCommands().add("server");
    }

    @Override
    public void onDisable() {

        final Proxy proxy = new Proxy(this.proxyName,25565,this.proxyRegion,0,0);

        proxy.setStatus(ProxyStatus.OFFLINE);

        proxy.cache(this.pidginHandler.getPool());
        this.pidginHandler.sendPacket(new ProxyUpdatePacket(proxy.toJsonObject()));

        this.pidginHandler.shutdown();
        this.pidginHandler.getPool().close();
    }

}
