package cc.hyterdev.stellar.proxy.comparator;

import cc.hyterdev.stellar.proxy.Proxy;

import java.util.Comparator;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class ProxyRegionComparator implements Comparator<Proxy> {

    @Override
    public int compare(Proxy o1,Proxy o2) {
        return Integer.compare(o1.getRegion().ordinal(),o2.getRegion().ordinal());
    }

}
