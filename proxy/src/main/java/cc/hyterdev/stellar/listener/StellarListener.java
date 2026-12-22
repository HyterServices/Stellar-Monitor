package cc.hyterdev.stellar.listener;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.packet.ProxyUpdatePacket;
import cc.hyterdev.stellar.packet.ServerUpdatePacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceKickPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceListPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceModePacket;
import cc.hyterdev.stellar.packet.monitor.WhitelistCommandPacket;
import cc.hyterdev.stellar.util.StaffPriority;
import cc.hyterdev.stellar.monitor.ProxyMonitor;
import cc.hyterdev.stellar.pidgin.packet.handler.IncomingPacketHandler;
import cc.hyterdev.stellar.pidgin.packet.listener.PacketListener;
import cc.hyterdev.stellar.proxy.Proxy;
import cc.hyterdev.stellar.server.Server;
import cc.hyterdev.stellar.server.fetch.ServerStatus;
import net.md_5.bungee.api.ChatColor;
import net.md_5.bungee.api.chat.TextComponent;
import net.md_5.bungee.api.connection.ProxiedPlayer;

import java.util.UUID;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class StellarListener implements PacketListener {

    @IncomingPacketHandler
    public void onProxyUpdate(ProxyUpdatePacket packet) {

        Proxy proxy = Stellar.getInstance().getStellarHandler().proxyFromName(packet.getJsonObject().get("name").getAsString());

        if (proxy == null) {
            proxy = new Proxy(packet.getJsonObject().get("name").getAsString(),packet.getJsonObject().get("port").getAsInt());
            Stellar.getInstance().getStellarHandler().getProxies().add(proxy);
        }

        proxy.refresh(packet.getJsonObject());
    }

    @IncomingPacketHandler
    public void onServerUpdate(ServerUpdatePacket packet) {

        if (Stellar.getInstance().getStellarHandler() == null) {
            return;
        }

        Server server = Stellar.getInstance().getStellarHandler().serverFromName(packet.getJsonObject().get("name").getAsString());

        if (server == null) {
            server = new Server(packet.getJsonObject().get("name").getAsString(),packet.getJsonObject().get("port").getAsInt());
            Stellar.getInstance().getStellarHandler().getServers().add(server);
        }

        ServerStatus oldStatus = server.getStatus();
        server.refresh(packet.getJsonObject());

        ProxyMonitor.broadcastStatus(server.getName(), oldStatus, server.getStatus());
    }

    @IncomingPacketHandler
    public void onWhitelistCommand(WhitelistCommandPacket packet) {
        ProxyMonitor.broadcastWhitelist(packet);
    }

    @IncomingPacketHandler
    public void onMaintenanceKick(MaintenanceKickPacket packet) {
        final Stellar plugin = Stellar.getInstance();
        final String configuredPermission = plugin.getConfig().getConfiguration().getString(
                "maintenance.bypass-permission", "stellar.maintenance.bypass");
        final String permission = configuredPermission == null || configuredPermission.isEmpty()
                ? "stellar.maintenance.bypass" : configuredPermission;
        final String configuredMessage = plugin.getConfig().getConfiguration().getString(
                "maintenance.kick-message",
                "&cThe server is currently in maintenance mode.\n&fFor more info join our Discord.");
        final String kickMessage = configuredMessage == null || configuredMessage.isEmpty()
                ? "&cThe server is currently in maintenance mode.\n&fFor more info join our Discord."
                : configuredMessage;
        final String message = ChatColor.translateAlternateColorCodes('&',
                kickMessage.replace("{server}", plugin.getProxyName()));
        for (ProxiedPlayer player : plugin.getProxy().getPlayers()) {
            if (player.hasPermission(permission)
                    || plugin.getStellarHandler().isMaintenanceAllowed(
                    player.getUniqueId(), StaffPriority.getPriority(player))) {
                continue;
            }
            player.disconnect(new TextComponent(message));
        }

    }

    @IncomingPacketHandler
    public void onMaintenanceMode(MaintenanceModePacket packet) {
        Stellar.getInstance().getStellarHandler().setMaintenanceMode(packet.getJsonObject().get("enabled").getAsBoolean());
    }

    @IncomingPacketHandler
    public void onMaintenanceList(MaintenanceListPacket packet) {

        final boolean allowed = packet.getAction() == MaintenanceListPacket.Action.ADD;
        if (packet.isRank()) {
            Stellar.getInstance().getStellarHandler().applyMaintenanceRank(packet.getPriority(), allowed);
            return;
        }

        final UUID uuid = packet.getPlayerUuid();
        Stellar.getInstance().getStellarHandler().applyMaintenancePlayer(uuid, allowed);
        Stellar.getInstance().getStellarHandler().rememberPlayer(packet.getPlayerName(), uuid);
    }

}
