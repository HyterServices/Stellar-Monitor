package cc.hyterdev.stellar.monitor;

import cc.hyterdev.stellar.server.fetch.ServerStatus;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ServerMonitorTest {

    @Test
    void ignoraEstadosRepetidosYNotificaCambios() {
        final String servidor = "Test-Dedupe";

        final String online = ServerMonitor.statusMessage(servidor, ServerStatus.OFFLINE, ServerStatus.ONLINE);
        assertTrue(online != null && online.contains(servidor) && online.contains("ONLINE"));
        assertNull(ServerMonitor.statusMessage(servidor, ServerStatus.ONLINE, ServerStatus.ONLINE));

        final String offline = ServerMonitor.statusMessage(servidor, ServerStatus.ONLINE, ServerStatus.OFFLINE);
        assertTrue(offline != null && offline.contains("OFFLINE"));
    }

    @Test
    void whitelistedCuentaComoOnlineParaEvitarDuplicados() {
        final String servidor = "Test-Whitelist";

        assertTrue(ServerMonitor.statusMessage(servidor, ServerStatus.OFFLINE, ServerStatus.ONLINE) != null);
        assertNull(ServerMonitor.statusMessage(servidor, ServerStatus.ONLINE, ServerStatus.WHITELISTED));
        assertNull(ServerMonitor.statusMessage(servidor, ServerStatus.WHITELISTED, ServerStatus.ONLINE));
    }

    @Test
    void manejaEntradasNulas() {
        assertNull(ServerMonitor.statusMessage(null, ServerStatus.OFFLINE, ServerStatus.ONLINE));
        assertNull(ServerMonitor.statusMessage("Test-Null", ServerStatus.OFFLINE, null));
        assertNull(ServerMonitor.translate(null));
    }

    @Test
    void mensajeDeWhitelistConColores() {
        final String on = ServerMonitor.whitelistMessage("Hub-02", "Admin", 50, "ON", "&6");
        assertTrue(on.contains("Admin"));
        assertTrue(on.contains("/whitelist on"));
        assertTrue(on.contains("&e/whitelist on"));
        assertTrue(on.contains("Hub-02"));

        final String off = ServerMonitor.whitelistMessage(null, null, 0, "off", null);
        assertTrue(off.contains("unknown"));
        assertTrue(off.contains("&c/whitelist off"));

        final String vacio = ServerMonitor.whitelistMessage("Hub-02", "Mod", 25, null, "");
        assertTrue(vacio.contains("/whitelist "));
    }

    @Test
    void traduceCodigosDeColor() {
        assertEquals("§aHola §l§cMundo", ServerMonitor.translate("&aHola &l&cMundo"));
        assertEquals("texto sin codigos &z", ServerMonitor.translate("texto sin codigos &z"));
    }

    @Test
    void broadcastFiltraPorPermisoYPrioridad() {
        final RecordingViewer sinPermiso = new RecordingViewer(100, false);
        final RecordingViewer owner = new RecordingViewer(100, true);
        final RecordingViewer admin = new RecordingViewer(50, true);
        final RecordingViewer mod = new RecordingViewer(25, true);
        final RecordingViewer novato = new RecordingViewer(0, true);
        final List<MonitorViewer> viewers = Arrays.asList(sinPermiso, owner, admin, mod, novato, null);

        ServerMonitor.broadcast(viewers, "&aHola", 50);

        assertEquals(0, sinPermiso.messages.size());
        assertEquals(1, owner.messages.size());
        assertEquals("§aHola", owner.messages.get(0));
        assertEquals(1, admin.messages.size());
        assertEquals(0, mod.messages.size());
        assertEquals(0, novato.messages.size());
    }

    @Test
    void broadcastSinStaffNoEnviaANadie() {
        final RecordingViewer viewer = new RecordingViewer(0, true);
        ServerMonitor.broadcast(Arrays.asList(viewer), "mensaje");
        assertEquals(0, viewer.messages.size());

        ServerMonitor.broadcast(null, "mensaje");
        ServerMonitor.broadcast(Arrays.asList(viewer), null);
    }

    private static final class RecordingViewer implements MonitorViewer {
        private final int priority;
        private final boolean permission;
        private final List<String> messages = new ArrayList<>();

        private RecordingViewer(int priority, boolean permission) {
            this.priority = priority;
            this.permission = permission;
        }

        @Override
        public int getPriority() {
            return this.priority;
        }

        @Override
        public boolean hasPermission(String permission) {
            return this.permission;
        }

        @Override
        public void sendMessage(String message) {
            this.messages.add(message);
        }
    }
}
