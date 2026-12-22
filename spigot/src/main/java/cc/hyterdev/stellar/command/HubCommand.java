package cc.hyterdev.stellar.command;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.StellarAPI;
import cc.hyterdev.stellar.server.Server;
import cc.hyterdev.stellar.server.fetch.ServerGroup;
import cc.hyterdev.stellar.util.BungeeUtil;
import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class HubCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender commandSender, Command command, String s, String[] strings) {

        if (!(commandSender instanceof Player)) {
            commandSender.sendMessage(ChatColor.RED + "You must be a player to run this command!");
            return true;
        }

        final Player player = (Player) commandSender;

        try {
            if (Stellar.getInstance().getServerName().equalsIgnoreCase("Prison")) {

                final Server hub = Stellar.getInstance().getStellarHandler().serverFromName("Hub-02");

                if (hub == null || !hub.canJoin(player.getUniqueId())) {
                    player.sendMessage(ChatColor.RED + "Unable to find a suitable hub, please try again later!");
                    return false;
                }

                BungeeUtil.sendToServer(player, hub.getName());
                return false;
            }

            final List<Server> availableHubs = Stellar.getInstance().getStellarHandler().getAvailableServers(player.getUniqueId(),ServerGroup.HUB).stream().filter(it -> !it.getName().equalsIgnoreCase(Stellar.getInstance().getServerName())).collect(Collectors.toList());

            if (availableHubs.isEmpty()) {
                player.sendMessage(ChatColor.RED + "Unable to find a suitable hub, please try again later!");
                return false;
            }

            BungeeUtil.sendToServer(player,availableHubs.get(ThreadLocalRandom.current().nextInt(availableHubs.size())).getName());
        } catch (RuntimeException e) {
            // Si los datos de Redis aun no estan cargados, avisamos al jugador en vez de lanzar un error interno.
            Stellar.getInstance().getLogger().warning("No se pudo resolver un hub para " + player.getName() + ": " + e.getMessage());
            player.sendMessage(ChatColor.RED + "Unable to find a suitable hub, please try again later!");
        }
        return false;
    }
}