package cc.hyterdev.stellar.listener;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.util.StaffPriority;
import net.md_5.bungee.api.ChatColor;
import net.md_5.bungee.api.connection.ProxiedPlayer;
import net.md_5.bungee.api.event.PostLoginEvent;
import net.md_5.bungee.api.event.ServerConnectEvent;
import net.md_5.bungee.api.plugin.Listener;
import net.md_5.bungee.event.EventHandler;
import net.md_5.bungee.event.EventPriority;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class MaintenanceListener implements Listener {

    @EventHandler(priority = EventPriority.LOWEST)
    public void onPostLogin(PostLoginEvent event) {
        final Stellar plugin = Stellar.getInstance();
        final ProxiedPlayer player = event.getPlayer();
        plugin.getProxy().getScheduler().runAsync(plugin, () ->
                plugin.getStellarHandler().rememberPlayer(player.getName(), player.getUniqueId()));

        if (!plugin.getStellarHandler().isMaintenanceMode()) {
            return;
        }

        if (hasMaintenanceAccess(player)) {
            return;
        }

        player.disconnect(maintenanceKickMessage());
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onServerConnect(ServerConnectEvent event) {
        final Stellar plugin = Stellar.getInstance();
        final ProxiedPlayer player = event.getPlayer();
        if (!plugin.getStellarHandler().isMaintenanceMode() || hasMaintenanceAccess(player)) {
            return;
        }

        event.setCancelled(true);
        player.disconnect(maintenanceKickMessage());
    }

    private boolean hasMaintenanceAccess(ProxiedPlayer player) {
        final Stellar plugin = Stellar.getInstance();
        final String configuredPermission = plugin.getConfig().getConfiguration().getString(
                "maintenance.bypass-permission", "stellar.maintenance.bypass");
        final String bypassPermission = configuredPermission == null || configuredPermission.isEmpty()
                ? "stellar.maintenance.bypass" : configuredPermission;
        return player.hasPermission(bypassPermission)
                || plugin.getStellarHandler().isMaintenanceAllowed(
                player.getUniqueId(), StaffPriority.getPriority(player));
    }

    private String maintenanceKickMessage() {
        final Stellar plugin = Stellar.getInstance();
        final String configuredMessage = plugin.getConfig().getConfiguration().getString(
                "maintenance.kick-message",
                "&cThe server is currently in maintenance mode.\n&fFor more info join our Discord.");
        final String kickMessage = configuredMessage == null || configuredMessage.isEmpty()
                ? "&cThe server is currently in maintenance mode.\n&fFor more info join our Discord."
                : configuredMessage;
        return ChatColor.translateAlternateColorCodes('&',
                kickMessage.replace("{server}", plugin.getProxyName()));
    }

}
