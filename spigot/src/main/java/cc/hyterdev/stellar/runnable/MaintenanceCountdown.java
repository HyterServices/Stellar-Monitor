package cc.hyterdev.stellar.runnable;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.util.StaffPriority;
import org.bukkit.ChatColor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitRunnable;
import org.bukkit.scheduler.BukkitTask;

import java.util.HashSet;
import java.util.Set;

public final class MaintenanceCountdown {

    private final Stellar plugin;
    private BukkitTask task;

    public MaintenanceCountdown(Stellar plugin) {
        this.plugin = plugin;
    }

    public boolean start(CommandSender sender) {
        final int minutes = this.plugin.getConfig().getInt("maintenance.time-reboot", 4);
        final String action = this.plugin.getConfig().getString("maintenance.actions", "kick-all");
        if (minutes < 1 || minutes > Integer.MAX_VALUE / 60) {
            sender.sendMessage(ChatColor.RED + "maintenance.time-reboot must be a positive number of minutes.");
            return false;
        }
        if (action == null || (!"kick-all".equalsIgnoreCase(action) && !"stop".equalsIgnoreCase(action))) {
            sender.sendMessage(ChatColor.RED + "maintenance.actions must be either kick-all or stop.");
            return false;
        }

        final Set<Integer> announceAt = new HashSet<>(this.plugin.getConfig().getIntegerList("maintenance.announces-reboot"));
        this.cancel();
        this.task = new BukkitRunnable() {
            private int remainingSeconds = minutes * 60;

            @Override
            public void run() {
                if (this.remainingSeconds <= 0) {
                    cancel();
                    MaintenanceCountdown.this.task = null;
                    performAction(action);
                    return;
                }

                if (this.remainingSeconds % 60 == 0
                        && announceAt.contains(this.remainingSeconds / 60)) {
                    announce(this.remainingSeconds / 60);
                }
                this.remainingSeconds--;
            }
        }.runTaskTimer(this.plugin, 0L, 20L);
        return true;
    }

    public void cancel() {
        if (this.task != null) {
            this.task.cancel();
            this.task = null;
        }
    }

    private void announce(int minutesRemaining) {
        final String configuredTemplate = this.plugin.getConfig().getString(
                "maintenance.announcement-message",
                "&cServer reboot in {minutes} minute(s).");
        final String template = configuredTemplate == null || configuredTemplate.isEmpty()
                ? "&cServer reboot in {minutes} minute(s)." : configuredTemplate;
        final String message = template
                .replace("{minutes}", Integer.toString(minutesRemaining))
                .replace("{server}", this.plugin.getServerName());
        this.plugin.getServer().broadcastMessage(ChatColor.translateAlternateColorCodes('&', message));
    }

    private void performAction(String action) {
        if ("stop".equalsIgnoreCase(action)) {
            this.plugin.getServer().shutdown();
            return;
        }

        final String configuredPermission = this.plugin.getConfig().getString(
                "maintenance.bypass-permission", "stellar.maintenance.bypass");
        final String permission = configuredPermission == null || configuredPermission.isEmpty()
                ? "stellar.maintenance.bypass" : configuredPermission;
        final String configuredKickMessage = this.plugin.getConfig().getString(
                "maintenance.kick-message", "&cThis server is restarting for maintenance.");
        final String kickMessage = configuredKickMessage == null || configuredKickMessage.isEmpty()
                ? "&cThis server is restarting for maintenance." : configuredKickMessage;
        final String translated = ChatColor.translateAlternateColorCodes('&',
                kickMessage.replace("{server}", this.plugin.getServerName()));

        for (Player player : this.plugin.getServer().getOnlinePlayers()) {
            if (player.hasPermission(permission)
                    || this.plugin.getStellarHandler().isMaintenanceAllowed(
                    player.getUniqueId(), StaffPriority.getPriority(player))) {
                continue;
            }
            player.kickPlayer(translated);
        }
    }
}
