package cc.hyterdev.stellar.util;

import org.bukkit.entity.Player;

public class StaffPriority {

    private StaffPriority() {
    }

    public static int getPriority(Player player) {
        return player == null ? 0 : PriorityUtil.getPriority(player::hasPermission);
    }

    public static boolean isStaff(Player player) {
        return getPriority(player) > 0;
    }
}
