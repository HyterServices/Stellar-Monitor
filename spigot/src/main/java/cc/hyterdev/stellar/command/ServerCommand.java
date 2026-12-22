package cc.hyterdev.stellar.command;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.server.Server;
import cc.hyterdev.stellar.util.BungeeUtil;

import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class ServerCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender commandSender, Command command, String s, String[] args) {

        if (!(commandSender instanceof Player)) {
            commandSender.sendMessage(ChatColor.RED + "You must be a player to run this command!");
            return true;
        }

        if (!commandSender.hasPermission("stellar.command.server")) {
            commandSender.sendMessage(ChatColor.RED + "No permission.");
            return true;
        }

        if (args.length == 0) {
            commandSender.sendMessage(ChatColor.RED + "Usage: /server [name]");
            return false;
        }

        final Player player = (Player) commandSender;
        final Server server = Stellar.getInstance().getStellarHandler().serverFromName(args[0]);

        if (server == null) {
            player.sendMessage(ChatColor.RED + "That server doesn't exist!");
            return false;
        }

        BungeeUtil.sendToServer(player,server.getName());
        return false;
    }
}
