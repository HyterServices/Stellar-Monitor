package cc.hyterdev.stellar.listener;

import cc.hyterdev.stellar.Stellar;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;

import java.util.UUID;

public final class MaintenancePlayerListener implements Listener {

    @EventHandler
    public void onPlayerJoin(PlayerJoinEvent event) {
        final Stellar plugin = Stellar.getInstance();
        final String name = event.getPlayer().getName();
        final UUID uuid = event.getPlayer().getUniqueId();
        plugin.getServer().getScheduler().runTaskAsynchronously(plugin,
                () -> plugin.getStellarHandler().rememberPlayer(name, uuid));
    }
}
