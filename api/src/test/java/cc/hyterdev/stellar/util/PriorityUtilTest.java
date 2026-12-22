package cc.hyterdev.stellar.util;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PriorityUtilTest {

    @Test
    void devuelveCeroSinPermisosONull() {
        assertEquals(0, PriorityUtil.getPriority(null));
        assertEquals(0, PriorityUtil.getPriority(permiso -> false));
    }

    @Test
    void eligeLaPrioridadMasAltaDisponible() {
        final Set<String> permisos = new HashSet<>();
        permisos.add("stellar.priority.25");
        permisos.add("stellar.priority.50");
        permisos.add("stellar.priority.10");

        assertEquals(50, PriorityUtil.getPriority(permisos::contains));
    }

    @Test
    void reconoceElLimiteSuperior() {
        assertEquals(PriorityUtil.MAX_PRIORITY,
                PriorityUtil.getPriority("stellar.priority.100"::equals));
    }

    @Test
    void jerarquiaDeVisibilidad() {
        assertTrue(PriorityUtil.canView(50, 25));
        assertTrue(PriorityUtil.canView(50, 50));
        assertFalse(PriorityUtil.canView(25, 50));
        assertFalse(PriorityUtil.canView(0, 0));
        assertFalse(PriorityUtil.canView(0, 25));
        assertTrue(PriorityUtil.canView(1, 0));
    }

    @Test
    void colorPorPrioridadConFallback() {
        final Map<Integer, String> colores = new HashMap<>();
        colores.put(0, "&f");
        colores.put(25, "&a");

        assertEquals("&a", PriorityUtil.colorFor(25, colores));
        assertEquals("&f", PriorityUtil.colorFor(99, colores));
        assertEquals("&f", PriorityUtil.colorFor(25, null));

        colores.clear();
        assertEquals("&f", PriorityUtil.colorFor(25, colores));
    }
}
