package cc.hyterdev.stellar;

import cc.hyterdev.stellar.proxy.Proxy;
import cc.hyterdev.stellar.server.Server;
import cc.hyterdev.stellar.server.fetch.ServerGroup;
import org.bukkit.ChatColor;

import java.util.List;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class StellarAPI {

    public static List<Proxy> getProxies() {
        return Stellar.getInstance().getStellarHandler().getProxies();
    }

    public static List<Server> getServers() {
        return Stellar.getInstance().getStellarHandler().getServers();
    }


    public static Proxy proxyFromName(String name) {
        return Stellar.getInstance().getStellarHandler().proxyFromName(name);
    }

    public static Server serverFromName(String name) {
        return Stellar.getInstance().getStellarHandler().serverFromName(name);
    }

    public static String getServerName() {
        return Stellar.getInstance().getServerName();
    }

    public static ServerGroup getServerGroup() {
        return Stellar.getInstance().getGroup();
    }

    public static String getServerMessage(String server) {
        return ChatColor.GOLD + "Sending you to " + ChatColor.WHITE + server + ChatColor.GOLD + "..";
    }
}
