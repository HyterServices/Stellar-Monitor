package cc.hyterdev.stellar.command;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.monitor.ServerMonitor;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceListPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceModePacket;
import cc.hyterdev.stellar.pidgin.packet.Packet;
import cc.hyterdev.stellar.pidgin.packet.handler.PacketExceptionHandler;
import com.google.gson.JsonObject;
import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

import java.util.UUID;

public class MaintenanceCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!sender.hasPermission(ServerMonitor.PERMISSION)) {
            sender.sendMessage(ChatColor.RED + "No permission.");
            return true;
        }

        if (args.length == 1 && ("on".equalsIgnoreCase(args[0]) || "off".equalsIgnoreCase(args[0]))) {
            final boolean enabled = "on".equalsIgnoreCase(args[0]);
            if (enabled && !Stellar.getInstance().getMaintenanceCountdown().start(sender)) {
                return true;
            }

            try {
                setMaintenanceMode(enabled);
                if (!enabled) {
                    Stellar.getInstance().getMaintenanceCountdown().cancel();
                }
                if (!publish(sender, currentModePacket(enabled))) {
                    return true;
                }
                sender.sendMessage(ChatColor.GREEN + "Maintenance mode " + (enabled ? "enabled." : "disabled."));
            } catch (RuntimeException e) {
                Stellar.getInstance().getMaintenanceCountdown().cancel();
                Stellar.getInstance().getLogger().severe("Could not update maintenance mode: " + e.getMessage());
                sender.sendMessage(ChatColor.RED + "Could not update maintenance mode. Check the server log.");
            }
            return true;
        }

        if (args.length == 3 && ("add".equalsIgnoreCase(args[0]) || "remove".equalsIgnoreCase(args[0]))) {
            final boolean allowed = "add".equalsIgnoreCase(args[0]);
            if ("rank".equalsIgnoreCase(args[1])) {
                updateRank(sender, args[2], allowed);
            } else if ("player".equalsIgnoreCase(args[1])) {
                updatePlayer(sender, args[2], allowed);
            } else {
                sendUsage(sender, label);
            }
            return true;
        }

        sendUsage(sender, label);
        return true;
    }

    private void updatePlayer(CommandSender sender, String name, boolean allowed) {
        final Stellar plugin = Stellar.getInstance();
        final Player online = findOnlinePlayer(name);
        final UUID uuid = online == null
                ? plugin.getStellarHandler().getKnownPlayer(name)
                : online.getUniqueId();

        if (uuid == null) {
            sender.sendMessage(ChatColor.RED + "Player not found online or in Stellar's known-player records.");
            return;
        }

        try {
            if (allowed) {
                plugin.getStellarHandler().addMaintenancePlayer(uuid);
            } else {
                plugin.getStellarHandler().removeMaintenancePlayer(uuid);
            }
            final String playerName = online == null ? name : online.getName();
            plugin.getStellarHandler().rememberPlayer(playerName, uuid);
            if (!publish(sender, MaintenanceListPacket.forPlayer(
                    allowed ? MaintenanceListPacket.Action.ADD : MaintenanceListPacket.Action.REMOVE,
                    uuid, playerName))) {
                return;
            }
            sender.sendMessage(ChatColor.GREEN + "Player " + playerName
                    + (allowed ? " added to" : " removed from") + " the maintenance allowlist.");
        } catch (RuntimeException e) {
            reportFailure(sender, "Could not update the maintenance player list.", e);
        }
    }

    private void updateRank(CommandSender sender, String value, boolean allowed) {
        final Stellar plugin = Stellar.getInstance();
        final int priority;
        try {
            priority = Integer.parseInt(value);
            if (priority < 1 || priority > 100) {
                throw new NumberFormatException();
            }
        } catch (NumberFormatException e) {
            sender.sendMessage(ChatColor.RED + "Rank priority must be a number from 1 to 100.");
            return;
        }

        try {
            if (allowed) {
                plugin.getStellarHandler().addMaintenanceRank(priority);
            } else {
                plugin.getStellarHandler().removeMaintenanceRank(priority);
            }
            if (!publish(sender, MaintenanceListPacket.forRank(
                    allowed ? MaintenanceListPacket.Action.ADD : MaintenanceListPacket.Action.REMOVE,
                    priority))) {
                return;
            }
            sender.sendMessage(ChatColor.GREEN + "Priority " + priority
                    + (allowed ? " and higher added to" : " removed from") + " the maintenance allowlist.");
        } catch (RuntimeException e) {
            reportFailure(sender, "Could not update the maintenance rank list.", e);
        }
    }

    private Player findOnlinePlayer(String name) {
        for (Player player : Stellar.getInstance().getServer().getOnlinePlayers()) {
            if (player.getName().equalsIgnoreCase(name)) {
                return player;
            }
        }
        return null;
    }

    private void setMaintenanceMode(boolean enabled) {
        final Stellar plugin = Stellar.getInstance();
        plugin.getStellarHandler().setMaintenanceMode(enabled);
    }

    private MaintenanceModePacket currentModePacket(boolean enabled) {
        final JsonObject object = new JsonObject();
        object.addProperty("enabled", enabled);
        return new MaintenanceModePacket(object);
    }

    private boolean publish(CommandSender sender, Packet packet) {
        final Stellar plugin = Stellar.getInstance();
        final boolean[] sent = {true};
        plugin.getPidginHandler().sendPacket(packet, new PacketExceptionHandler() {
            @Override
            public void onException(Exception e) {
                sent[0] = false;
                plugin.getLogger().severe("Could not publish a maintenance update: " + e.getMessage());
                sender.sendMessage(ChatColor.RED + "Maintenance was saved, but other nodes could not be notified.");
            }
        });
        return sent[0];
    }

    private void reportFailure(CommandSender sender, String message, RuntimeException exception) {
        Stellar.getInstance().getLogger().severe(message + " " + exception.getMessage());
        sender.sendMessage(ChatColor.RED + message + " Check the server log.");
    }

    private void sendUsage(CommandSender sender, String label) {
        sender.sendMessage(ChatColor.YELLOW + "Usage: /" + label + " <on|off|add|remove>");
        sender.sendMessage(ChatColor.YELLOW + "/" + label + " <add|remove> <player|rank> <name|priority>");
    }
}
