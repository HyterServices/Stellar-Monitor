package cc.hyterdev.stellar.monitor;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.packet.monitor.WhitelistCommandPacket;
import cc.hyterdev.stellar.server.fetch.ServerStatus;
import cc.hyterdev.stellar.util.StaffPriority;
import org.bukkit.entity.Player;

import java.util.ArrayList;
import java.util.List;

/**
 * La parte del monitor que va en spigot. Los avisos los mandé siempre en el
 * hilo principal, nunca desde el hilo de Redis.
 */
public final class SpigotMonitor {

    private SpigotMonitor() {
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
        for (Player player : plugin.getServer().getOnlinePlayers()) {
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
                    player.sendMessage(message);
                }
            });
        }
        return viewers;
    }

    private static void dispatch(Runnable task) {
        final Stellar plugin = Stellar.getInstance();
        if (plugin == null || !plugin.isEnabled() || plugin.isStopping()) {
            return;
        }
        plugin.getServer().getScheduler().runTask(plugin, () -> {
            if (plugin.isEnabled() && !plugin.isStopping()) {
                task.run();
            }
        });
    }
}
