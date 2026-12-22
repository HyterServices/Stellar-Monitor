package cc.hyterdev.stellar.command;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.server.Server;
import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class StellarEnvironmentCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender sender, Command command, String s, String[] strings) {
        if (!sender.hasPermission(cc.hyterdev.stellar.monitor.ServerMonitor.PERMISSION)) {
            sender.sendMessage(ChatColor.RED + "No permission.");
            return true;
        }

        sender.sendMessage(ChatColor.GOLD.toString() + ChatColor.UNDERLINE + "Stellar Environment Dump");
        sender.sendMessage("");
        sender.sendMessage(ChatColor.GOLD + "Name: " + ChatColor.WHITE + Stellar.getInstance().getServerName());
        sender.sendMessage(ChatColor.GOLD + "Group: " + ChatColor.WHITE + Stellar.getInstance().getGroup().getName());

        for (Server server : Stellar.getInstance().getStellarHandler().getServers()) {
            if (server.getOnlinePlayers().get() > 0) {
                sender.sendMessage(server.getName() + " has players");
            }

//            sender.sendMessage(server.getName() + " <--- server");
        }
        return false;
    }
}
