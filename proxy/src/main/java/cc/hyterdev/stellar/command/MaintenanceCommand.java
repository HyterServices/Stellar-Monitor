package cc.hyterdev.stellar.command;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.monitor.ServerMonitor;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceListPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceModePacket;
import cc.hyterdev.stellar.pidgin.packet.Packet;
import cc.hyterdev.stellar.pidgin.packet.handler.PacketExceptionHandler;
import com.google.gson.JsonObject;
import net.md_5.bungee.api.ChatColor;
import net.md_5.bungee.api.CommandSender;
import net.md_5.bungee.api.connection.ProxiedPlayer;
import net.md_5.bungee.api.plugin.Command;
import net.md_5.bungee.api.chat.TextComponent;

import java.util.UUID;

public final class MaintenanceCommand extends Command {

    public MaintenanceCommand() {
        super("maintenance", ServerMonitor.PERMISSION);
    }

    @Override
    public void execute(CommandSender sender, String[] args) {
        if (args.length == 1 && ("on".equalsIgnoreCase(args[0]) || "off".equalsIgnoreCase(args[0]))) {
            final boolean enabled = "on".equalsIgnoreCase(args[0]);
            try {
                final Stellar plugin = Stellar.getInstance();
                plugin.getStellarHandler().setMaintenanceMode(enabled);
                final JsonObject object = new JsonObject();
                object.addProperty("enabled", enabled);
                if (!publish(sender, new MaintenanceModePacket(object))) {
                    return;
                }
                send(sender, ChatColor.GREEN + "Maintenance mode " + (enabled ? "enabled." : "disabled.")
                        + (enabled ? " The proxy MOTD and connection check are active; no reboot countdown starts here." : ""));
            } catch (RuntimeException e) {
                reportFailure(sender, "Could not update maintenance mode.", e);
            }
            return;
        }

        if (args.length == 3 && ("add".equalsIgnoreCase(args[0]) || "remove".equalsIgnoreCase(args[0]))) {
            final boolean allowed = "add".equalsIgnoreCase(args[0]);
            if ("rank".equalsIgnoreCase(args[1])) {
                updateRank(sender, args[2], allowed);
            } else if ("player".equalsIgnoreCase(args[1])) {
                updatePlayer(sender, args[2], allowed);
            } else {
                sendUsage(sender);
            }
            return;
        }

        sendUsage(sender);
    }

    private void updatePlayer(CommandSender sender, String name, boolean allowed) {
        final Stellar plugin = Stellar.getInstance();
        final ProxiedPlayer online = findOnlinePlayer(name);
        final UUID uuid = online == null
                ? plugin.getStellarHandler().getKnownPlayer(name)
                : online.getUniqueId();

        if (uuid == null) {
            send(sender, ChatColor.RED + "Player not found online or in Stellar's known-player records.");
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
            send(sender, ChatColor.GREEN + "Player " + playerName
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
            send(sender, ChatColor.RED + "Rank priority must be a number from 1 to 100.");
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
            send(sender, ChatColor.GREEN + "Priority " + priority
                    + (allowed ? " and higher added to" : " removed from") + " the maintenance allowlist.");
        } catch (RuntimeException e) {
            reportFailure(sender, "Could not update the maintenance rank list.", e);
        }
    }

    private ProxiedPlayer findOnlinePlayer(String name) {
        for (ProxiedPlayer player : Stellar.getInstance().getProxy().getPlayers()) {
            if (player.getName().equalsIgnoreCase(name)) {
                return player;
            }
        }
        return null;
    }

    private void reportFailure(CommandSender sender, String message, RuntimeException exception) {
        Stellar.getInstance().getLogger().severe(message + " " + exception.getMessage());
        send(sender, ChatColor.RED + message + " Check the proxy log.");
    }

    private boolean publish(CommandSender sender, Packet packet) {
        final Stellar plugin = Stellar.getInstance();
        final boolean[] sent = {true};
        plugin.getPidginHandler().sendPacket(packet, new PacketExceptionHandler() {
            @Override
            public void onException(Exception e) {
                sent[0] = false;
                plugin.getLogger().severe("Could not publish a maintenance update: " + e.getMessage());
                send(sender, ChatColor.RED + "Maintenance was saved, but other nodes could not be notified.");
            }
        });
        return sent[0];
    }

    private void sendUsage(CommandSender sender) {
        send(sender, ChatColor.YELLOW + "Usage: /maintenance <on|off|add|remove>");
        send(sender, ChatColor.YELLOW + "/maintenance <add|remove> <player|rank> <name|priority>");
    }

    private void send(CommandSender sender, String message) {
        sender.sendMessage(new TextComponent(message));
    }
}
