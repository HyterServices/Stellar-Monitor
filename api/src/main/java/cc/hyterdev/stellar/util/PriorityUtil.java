package cc.hyterdev.stellar.util;

import java.util.Map;
import java.util.function.Predicate;

/**
 * Acá dejé la lógica de prioridades que usan el proxy y el spigot.
 * Siempre sale de los permisos stellar.priority.<n>, nunca de nombres de rangos.
 */
public final class PriorityUtil {

    public static final int MAX_PRIORITY = 100;

    private PriorityUtil() {
    }

    /**
     * Tomo la prioridad más alta que tenga configurada el jugador.
     * Si no tiene ninguna, devuelvo 0.
     */
    public static int getPriority(Predicate<String> permissionCheck) {
        if (permissionCheck == null) {
            return 0;
        }
        for (int i = MAX_PRIORITY; i > 0; i--) {
            if (permissionCheck.test("stellar.priority." + i)) {
                return i;
            }
        }
        return 0;
    }

    /**
     * Un staff solo ve actividad de su mismo rango o de uno más bajo.
     * Un mod no ve lo que hace un admin, y el que no es staff no ve nada.
     */
    public static boolean canView(int viewerPriority, int targetPriority) {
        return viewerPriority > 0 && viewerPriority >= targetPriority;
    }

    /**
     * Busco el color de la prioridad. Si no hay, uso el genérico (0) y si
     * tampoco, blanco.
     */
    public static String colorFor(int priority, Map<Integer, String> colors) {
        if (colors == null) {
            return "&f";
        }
        String color = colors.get(priority);
        if (color == null) {
            color = colors.get(0);
        }
        return color == null ? "&f" : color;
    }
}
