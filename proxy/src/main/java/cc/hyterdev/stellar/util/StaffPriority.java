package cc.hyterdev.stellar.util;

import cc.hyterdev.stellar.util.PriorityUtil;
import net.md_5.bungee.api.connection.ProxiedPlayer;

public class StaffPriority {

    private StaffPriority() {
    }

    public static int getPriority(ProxiedPlayer player) {
        return player == null ? 0 : PriorityUtil.getPriority(player::hasPermission);
    }

    public static boolean isStaff(ProxiedPlayer player) {
        return getPriority(player) > 0;
    }
}
