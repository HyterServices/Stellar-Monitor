package cc.hyterdev.stellar.server.comparator;

import cc.hyterdev.stellar.server.Server;

import java.util.Comparator;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class ServerGroupComparator implements Comparator<Server> {

    @Override
    public int compare(Server o1,Server o2) {
        return Integer.compare(o1.getGroup().ordinal(),o2.getGroup().ordinal());
    }

}
