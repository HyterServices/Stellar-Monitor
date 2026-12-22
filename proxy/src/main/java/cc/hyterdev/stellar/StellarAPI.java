package cc.hyterdev.stellar;

import cc.hyterdev.stellar.proxy.Proxy;
import cc.hyterdev.stellar.proxy.fetch.ProxyRegion;
import cc.hyterdev.stellar.server.Server;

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

    public static String getProxyName() {
        return Stellar.getInstance().getProxyName();
    }

    public static ProxyRegion getProxyRegion() {
        return Stellar.getInstance().getProxyRegion();
    }
}
