
package cc.hyterdev.stellar.listener;


import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.packet.ProxyUpdatePacket;
import cc.hyterdev.stellar.packet.ServerUpdatePacket;

import cc.hyterdev.stellar.packet.maintenance.MaintenanceKickPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceListPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceModePacket;
import cc.hyterdev.stellar.pidgin.packet.handler.IncomingPacketHandler;
import cc.hyterdev.stellar.pidgin.packet.listener.PacketListener;
import cc.hyterdev.stellar.proxy.Proxy;

import cc.hyterdev.stellar.server.Server;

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

//        Stellar.getInstance().getServer().broadcastMessage(ChatColor.DARK_GRAY + "[" + ChatColor.YELLOW + "Universe" + ChatColor.DARK_GRAY + "][" + ChatColor.YELLOW + "Proxy" + ChatColor.DARK_GRAY + "] " + ChatColor.WHITE + proxy.getName() + " -> updated.");
    }

    @IncomingPacketHandler
    public void onServerUpdate(ServerUpdatePacket packet) {

        Server server = Stellar.getInstance().getStellarHandler().serverFromName(packet.getJsonObject().get("name").getAsString());

        if (server == null) {
            server = new Server(packet.getJsonObject().get("name").getAsString(),packet.getJsonObject().get("port").getAsInt());
            Stellar.getInstance().getStellarHandler().getServers().add(server);
        }

        server.refresh(packet.getJsonObject());
    }

    @IncomingPacketHandler
    public void onMaintenanceKick(MaintenanceKickPacket packet) {}

    @IncomingPacketHandler
    public void onMaintenanceMode(MaintenanceModePacket packet) {
        final boolean enabled = packet.getJsonObject().get("enabled").getAsBoolean();
        Stellar.getInstance().getStellarHandler().setMaintenanceMode(enabled);
        if (!enabled) {
            Stellar.getInstance().getMaintenanceCountdown().cancel();
        }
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
