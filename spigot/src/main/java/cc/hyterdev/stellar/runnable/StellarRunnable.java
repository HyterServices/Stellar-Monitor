package cc.hyterdev.stellar.runnable;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.packet.ServerUpdatePacket;
import cc.hyterdev.stellar.server.Server;

import cc.hyterdev.stellar.server.fetch.ServerStatus;
import org.bukkit.scheduler.BukkitRunnable;
/**
 * @author HyterDevelopment (HyterMC)
 */
public class StellarRunnable extends BukkitRunnable {

    @Override
    public void run() {

        final Server server = new Server(Stellar.getInstance().getServerName(),Stellar.getInstance().getGroup(),Stellar.getInstance());

        if (Stellar.getInstance().isStopping()) {
            server.setStatus(ServerStatus.OFFLINE);
        }

        server.cache(Stellar.getInstance().getPidginHandler().getPool());

        Stellar.getInstance().getPidginHandler().sendPacket(new ServerUpdatePacket(server.toJsonObject()));
    }

}
