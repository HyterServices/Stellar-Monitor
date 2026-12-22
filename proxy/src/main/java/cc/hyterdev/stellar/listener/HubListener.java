package cc.hyterdev.stellar.listener;

import cc.hyterdev.stellar.Stellar;

import cc.hyterdev.stellar.StellarAPI;
import cc.hyterdev.stellar.util.PriorityUtil;
import cc.hyterdev.stellar.util.StaffPriority;
import cc.hyterdev.stellar.server.Server;
import cc.hyterdev.stellar.server.fetch.ServerGroup;
import net.md_5.bungee.api.ChatColor;
import net.md_5.bungee.api.ServerPing;
import net.md_5.bungee.api.connection.ProxiedPlayer;
import net.md_5.bungee.api.chat.TextComponent;
import net.md_5.bungee.api.config.ServerInfo;
import net.md_5.bungee.api.event.PlayerDisconnectEvent;
import net.md_5.bungee.api.event.ProxyPingEvent;
import net.md_5.bungee.api.event.ServerConnectEvent;
import net.md_5.bungee.api.event.ServerKickEvent;
import net.md_5.bungee.api.plugin.Listener;
import net.md_5.bungee.event.EventHandler;

import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class HubListener implements Listener {

    @EventHandler
    public void onPing(ProxyPingEvent event) {
        final ServerPing proxy = event.getResponse();
        final ServerPing.Players players = proxy.getPlayers();
        final Stellar plugin = Stellar.getInstance();

        if (plugin.getStellarHandler().isMaintenanceMode()) {
            final String configuredMotd = plugin.getConfig().getConfiguration().getString(
                    "maintenance.motd", "&c&lMaintenance in progress");
            final String maintenanceMotd = configuredMotd == null || configuredMotd.isEmpty()
                    ? "&c&lMaintenance in progress" : configuredMotd;
            proxy.setDescription(ChatColor.translateAlternateColorCodes('&', maintenanceMotd));
        }

        int playerCount = 0;

        for (Server server : plugin.getStellarHandler().getServers()) {
            playerCount += server.getOnlinePlayers().get();
        }

        proxy.setPlayers(new ServerPing.Players(players.getMax(), playerCount, players.getSample()));

        event.setResponse(proxy);
    }

    @EventHandler
    public void onStaffServerSwitch(ServerConnectEvent event) {

        final ProxiedPlayer player = event.getPlayer();
        final String toServer = event.getTarget().getName();

        int priority = StaffPriority.getPriority(player);
        if (priority <= 0) {
            return;
        }

        String fromServer = player.getServer() != null ? player.getServer().getInfo().getName() : null;

        if (fromServer != null && fromServer.equalsIgnoreCase(toServer)) {
            return;
        }

        final String message;

        if (fromServer == null) {
            message = ChatColor.DARK_GRAY + "[" + ChatColor.AQUA + "HyterMC" + ChatColor.DARK_GRAY + "] "
                + ChatColor.WHITE + player.getName() + ChatColor.GRAY + " joined -> " + ChatColor.WHITE + toServer;
        } else {
            message = ChatColor.DARK_GRAY + "[" + ChatColor.AQUA + "HyterMC" + ChatColor.DARK_GRAY + "] "
                + ChatColor.WHITE + player.getName() + ChatColor.GRAY + " : " + ChatColor.WHITE + fromServer + ChatColor.GRAY + " -> " + ChatColor.WHITE + toServer;
        }

        for (ProxiedPlayer online : Stellar.getInstance().getProxy().getPlayers()) {
            if (PriorityUtil.canView(StaffPriority.getPriority(online), priority)) {
                online.sendMessage(new TextComponent(message));
            }
        }
    }

    @EventHandler
    public void onPostLogin(ServerConnectEvent event) {

        if (event.getPlayer().getServer() != null) {
            return;
        }

        final List<Server> availableHubs = Stellar.getInstance().getStellarHandler().getAvailableServers(event.getPlayer().getUniqueId(),ServerGroup.HUB);

        if (availableHubs.isEmpty()) {
            event.getPlayer().disconnect(new TextComponent(ChatColor.RED + "Unavailable to find a suitable hub, please try again later! Exit code: 1"));
            event.setCancelled(true);
            return;
        }

        String hubName = availableHubs.get(ThreadLocalRandom.current().nextInt(availableHubs.size())).getName();
        ServerInfo serverInfo = Stellar.getInstance().getProxy().getServerInfo(hubName);

        if (serverInfo == null) {
            serverInfo = Stellar.getInstance().getProxy().getServerInfo(hubName.toLowerCase());
        }

        if (serverInfo == null) {
            event.getPlayer().disconnect(new TextComponent(ChatColor.RED + "Unavailable to find a suitable hub, please try again later! Exit code: 2"));
            event.setCancelled(true);
            return;
        }

        Stellar.getInstance().getLogger().info("Connecting " + event.getPlayer().getName() + " to " + serverInfo.getName() + " on port " + serverInfo.getAddress().getPort() + " with version " + event.getPlayer().getPendingConnection().getVersion());
        event.getPlayer().sendMessage(new TextComponent(ChatColor.RED + "Connecting you to " + ChatColor.WHITE + serverInfo.getName() + ChatColor.RED + "..."));
        event.setTarget(serverInfo);
    }

    @EventHandler
    public void onKick(ServerKickEvent event) {

//        if (event.getKickReason().contains("Your account is banned")) {
//            final ServerInfo serverInfo = Stellar.getInstance().getProxy().getServerInfo("Ban-Lobby");
//            final Server bannedServer = StellarAPI.serverFromName("Ban-Lobby");
//
//            if (serverInfo == null || bannedServer == null || !bannedServer.canJoin(event.getPlayer().getUniqueId())) {
//                return;
//            }
//
//            event.getPlayer().sendMessage(new TextComponent(ChatColor.RED + "Sending you to " + ChatColor.WHITE + serverInfo.getName() + ChatColor.RED + "..."));
//            event.setCancelled(true);
//            event.setCancelServer(serverInfo);
//            return;
//        }

        if (Arrays.stream(event.getKickReasonComponent()).map(it -> ChatColor.stripColor(it.toPlainText())).noneMatch(it -> it.equalsIgnoreCase("Server closed") || it.contains("Server closed"))) {
            return;
        }

        final List<Server> availableHubs = Stellar.getInstance().getStellarHandler().getAvailableServers(event.getPlayer().getUniqueId(),ServerGroup.HUB);

        if (availableHubs.isEmpty()) {
            event.getPlayer().disconnect(new TextComponent(ChatColor.RED + "Unavailable to find a suitable hub, please try again later!"));
            event.setCancelled(true);
            return;
        }

        String hubName = availableHubs.get(ThreadLocalRandom.current().nextInt(availableHubs.size())).getName();
        ServerInfo serverInfo = Stellar.getInstance().getProxy().getServerInfo(hubName);

        if (serverInfo == null) {
            serverInfo = Stellar.getInstance().getProxy().getServerInfo(hubName.toLowerCase());
        }

        if (serverInfo == null) {
            event.getPlayer().disconnect(new TextComponent(ChatColor.RED + "Unavailable to find a suitable hub, please try again later!"));
            event.setCancelled(true);
            return;
        }

        event.getPlayer().sendMessage(new TextComponent(ChatColor.RED + "Sending you to " + ChatColor.WHITE + serverInfo.getName() + ChatColor.RED + "..."));
        event.setCancelled(true);
        event.setCancelServer(serverInfo);
    }

    @EventHandler
    public void onDisconnect(PlayerDisconnectEvent event) {

        final ProxiedPlayer player = event.getPlayer();
        final int priority = StaffPriority.getPriority(player);

        if (priority <= 0) {
            return;
        }

        final String message = ChatColor.DARK_GRAY + "[" + ChatColor.AQUA + "HyterMC" + ChatColor.DARK_GRAY + "] "
                + ChatColor.WHITE + player.getName() + ChatColor.GRAY + " disconnected";

        for (ProxiedPlayer online : Stellar.getInstance().getProxy().getPlayers()) {
            if (online.equals(player)) {
                continue;
            }
            if (PriorityUtil.canView(StaffPriority.getPriority(online), priority)) {
                online.sendMessage(new TextComponent(message));
            }
        }
    }

}
