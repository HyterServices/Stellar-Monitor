package cc.hyterdev.stellar.monitor;

import cc.hyterdev.stellar.server.fetch.ServerStatus;
import cc.hyterdev.stellar.util.PriorityUtil;

import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Monitor de servidores. Acá centralicé los mensajes, el filtro de permisos
 * y el control de estados repetidos.
 */
public final class ServerMonitor {

    public static final String PERMISSION = "stellar.servermonitor";
    public static final String WHITELIST_PERMISSION = "minecraft.command.whitelist";

    public static final String PREFIX = "&e&l[Server Monitor]&r ";

    public static final Map<Integer, String> DEFAULT_PRIORITY_COLORS;

    static {
        // Estos colores los dejé fijos, no los saqué del config.
        final Map<Integer, String> colors = new HashMap<>();
        colors.put(0, "&f");
        colors.put(25, "&a");
        colors.put(50, "&6");
        colors.put(100, "&b");
        DEFAULT_PRIORITY_COLORS = Collections.unmodifiableMap(colors);
    }

    // Guardé el último estado avisado de cada servidor para no mandar dos veces lo mismo.
    private static final Map<String, ServerStatus> LAST_STATUS = new ConcurrentHashMap<>();

    private ServerMonitor() {
    }

    /**
     * Armo el aviso del cambio de estado. Si no hay nada nuevo, devuelvo null.
     */
    public static String statusMessage(String server, ServerStatus oldStatus, ServerStatus newStatus) {
        if (server == null || newStatus == null) {
            return null;
        }

        // Con whitelist el server sigue prendido, así que no largó otro "started".
        final ServerStatus effective = newStatus == ServerStatus.WHITELISTED ? ServerStatus.ONLINE : newStatus;

        final ServerStatus last = LAST_STATUS.get(server);
        if (last == effective) {
            return null;
        }
        LAST_STATUS.put(server, effective);

        if (effective == ServerStatus.OFFLINE) {
            return PREFIX + "&4" + server + "&r &fIt is rebooting, it will take a moment. &c(OFFLINE)&r";
        }
        return PREFIX + "&4" + server + "&r &fThe server has started successfully. &a(ONLINE)&r";
    }

    /**
     * Armo el aviso cuando alguien corre /whitelist on o /whitelist off.
     */
    public static String whitelistMessage(String server, String staff, int priority, String action, String color) {
        final String normalized = action == null ? "" : action.toLowerCase(Locale.ROOT);
        final String commandColor = "off".equals(normalized) ? "&c" : "&e";
        final String staffColor = color == null || color.isEmpty() ? "&f" : color;

        return PREFIX + staffColor + (staff == null ? "unknown" : staff) + "&r &fHas executed "
                + commandColor + "/whitelist " + normalized + "&r &fon &4"
                + (server == null ? "unknown" : server) + "&r.";
    }

    /**
     * Saco el color según la prioridad. Si no hay, dejo blanco.
     */
    public static String colorFor(int priority) {
        return PriorityUtil.colorFor(priority, DEFAULT_PRIORITY_COLORS);
    }

    /**
     * Paso los códigos & a los códigos § que entienden los dos lados.
     */
    public static String translate(String text) {
        return text == null ? null : text.replaceAll("&([0-9a-fA-FkKrRlLoO])", "§$1");
    }

    /**
     * Mando el mensaje a quienes tienen el permiso y pueden ver esa actividad.
     *
     * @param targetPriority prioridad de quien hizo la acción
     */
    public static void broadcast(Iterable<MonitorViewer> viewers, String message, int targetPriority) {
        if (viewers == null || message == null) {
            return;
        }

        final String formatted = translate(message);
        for (MonitorViewer viewer : viewers) {
            if (viewer == null || !viewer.hasPermission(PERMISSION)) {
                continue;
            }
            if (PriorityUtil.canView(viewer.getPriority(), targetPriority)) {
                viewer.sendMessage(formatted);
            }
        }
    }

    /**
     * Para los avisos de estado, que no tienen un staff detrás, se lo mando a
     * todo el que tenga el permiso y sea staff.
     */
    public static void broadcast(Iterable<MonitorViewer> viewers, String message) {
        broadcast(viewers, message, 0);
    }
}
