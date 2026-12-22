package cc.hyterdev.stellar.listener;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.monitor.ServerMonitor;
import cc.hyterdev.stellar.packet.monitor.WhitelistCommandPacket;
import cc.hyterdev.stellar.util.StaffPriority;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerCommandPreprocessEvent;

import java.util.Locale;

/**
 * Detecté /whitelist on y /whitelist off cuando lo corre el staff y lo mandé
 * por el canal de Redis para que lo vean los demás servidores.
 */
public class WhitelistListener implements Listener {

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onWhitelistCommand(PlayerCommandPreprocessEvent event) {
        final String raw = event.getMessage();
        if (raw == null) {
            return;
        }

        final String command = raw.trim();
        if (!command.startsWith("/")) {
            return;
        }

        final String[] parts = command.substring(1).trim().split("\\s+");
        if (parts.length < 2 || !"whitelist".equalsIgnoreCase(parts[0])) {
            return;
        }

        final String action = parts[1].toLowerCase(Locale.ROOT);
        if (!"on".equals(action) && !"off".equals(action)) {
            return;
        }

        final Player player = event.getPlayer();
        final int priority = StaffPriority.getPriority(player);
        if (priority <= 0) {
            return;
        }

        final Stellar plugin = Stellar.getInstance();
        if (plugin == null) {
            return;
        }

        // Si el permiso de vanilla no se lo da, no lo anoto.
        if (!player.hasPermission(ServerMonitor.WHITELIST_PERMISSION)
                && !player.hasPermission("bukkit.command.whitelist")) {
            return;
        }

        final String server = plugin.getServerName();
        final String staff = player.getName();
        final String color = ServerMonitor.colorFor(priority);

        plugin.getServer().getScheduler().runTaskAsynchronously(plugin, () ->
                plugin.getPidginHandler().sendPacket(
                        WhitelistCommandPacket.of(server, staff, priority, action, color)));
    }
}
