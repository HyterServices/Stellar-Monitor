package cc.hyterdev.stellar.runnable;

import cc.hyterdev.stellar.Stellar;

import cc.hyterdev.stellar.packet.ProxyUpdatePacket;

import cc.hyterdev.stellar.proxy.Proxy;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class StellarRunnable implements Runnable {

    @Override
    public void run() {

        final Stellar stellar = Stellar.getInstance();
        final int onlinePlayers = stellar.getProxy().getPlayers().size();
        final int maxPlayers = stellar.getProxy().getConfig().getPlayerLimit();

        final Proxy proxy = new Proxy(stellar.getProxyName(),25565,stellar.getProxyRegion(),onlinePlayers,maxPlayers);

        proxy.cache(stellar.getPidginHandler().getPool());

        stellar.getPidginHandler().sendPacket(new ProxyUpdatePacket(proxy.toJsonObject()));
    }

}
