package cc.hyterdev.stellar.monitor;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.packet.monitor.WhitelistCommandPacket;
import cc.hyterdev.stellar.server.fetch.ServerStatus;
import cc.hyterdev.stellar.util.StaffPriority;
import net.md_5.bungee.api.chat.TextComponent;
import net.md_5.bungee.api.connection.ProxiedPlayer;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * La parte del monitor que va en el proxy. Los mensajes los mandé por el
 * scheduler para no tocar jugadores desde el hilo de Redis.
 */
public final class ProxyMonitor {

    private ProxyMonitor() {
    }

    public static void broadcastStatus(String server, ServerStatus oldStatus, ServerStatus newStatus) {
        final String message = ServerMonitor.statusMessage(server, oldStatus, newStatus);
        if (message == null) {
            return;
        }
        dispatch(() -> ServerMonitor.broadcast(viewers(), message));
    }

    public static void broadcastWhitelist(WhitelistCommandPacket packet) {
        if (packet == null) {
            return;
        }

        final String message = ServerMonitor.whitelistMessage(
                packet.getServer(), packet.getStaff(), packet.getPriority(),
                packet.getAction(), packet.getColor());

        dispatch(() -> ServerMonitor.broadcast(viewers(), message, packet.getPriority()));
    }

    private static List<MonitorViewer> viewers() {
        final Stellar plugin = Stellar.getInstance();
        final List<MonitorViewer> viewers = new ArrayList<>();

        if (plugin == null) {
            return viewers;
        }
        for (ProxiedPlayer player : plugin.getProxy().getPlayers()) {
            viewers.add(new MonitorViewer() {
                @Override
                public int getPriority() {
                    return StaffPriority.getPriority(player);
                }

                @Override
                public boolean hasPermission(String permission) {
                    return player.hasPermission(permission);
                }

                @Override
                public void sendMessage(String message) {
                    player.sendMessage(new TextComponent(message));
                }
            });
        }
        return viewers;
    }

    private static void dispatch(Runnable task) {
        final Stellar plugin = Stellar.getInstance();
        if (plugin == null) {
            return;
        }
        plugin.getProxy().getScheduler().schedule(plugin, task, 0L, TimeUnit.MILLISECONDS);
    }
}
