package cc.hyterdev.stellar.server;

import cc.hyterdev.stellar.server.fetch.ServerGroup;
import cc.hyterdev.stellar.server.fetch.ServerStatus;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ServerModelTest {

    @Test
    void serializaYReconstruyeUnServidor() {
        final UUID op = UUID.fromString("00000000-0000-0000-0000-000000000001");
        final UUID white = UUID.fromString("00000000-0000-0000-0000-000000000002");

        final Server server = new Server("Hub-02", 25565);
        server.setStatus(ServerStatus.ONLINE);
        server.setGroup(ServerGroup.HUB);
        server.setOnlinePlayers(3);
        server.setMaximumPlayers(100);
        server.setOppedPlayers(Arrays.asList(op));
        server.setWhitelistedPlayers(Arrays.asList(white));

        final JsonObject json = server.toJsonObject();
        final Server restored = new Server(json);

        assertEquals("Hub-02", restored.getName());
        assertEquals(Integer.valueOf(25565), restored.getPort());
        assertEquals(ServerStatus.ONLINE, restored.getStatus());
        assertEquals(ServerGroup.HUB, restored.getGroup());
        assertEquals(3, restored.getOnlinePlayers().get());
        assertEquals(100, restored.getMaximumPlayers().get());
        assertEquals(Arrays.asList(op), restored.getOppedPlayers());
        assertEquals(Arrays.asList(white), restored.getWhitelistedPlayers());
    }

    @Test
    void refreshActualizaElEstado() {
        final Server server = new Server("KitMap-01", 25566);
        final JsonObject json = server.toJsonObject();
        json.addProperty("status", "WHITELISTED");
        json.addProperty("group", "KIT_MAP");
        json.addProperty("onlinePlayers", 7);
        json.addProperty("maximumPlayers", 50);

        server.refresh(json);

        assertEquals(ServerStatus.WHITELISTED, server.getStatus());
        assertEquals(ServerGroup.KIT_MAP, server.getGroup());
        assertEquals(7, server.getOnlinePlayers().get());
        assertEquals(50, server.getMaximumPlayers().get());
    }

    @Test
    void canJoinRespetaEstadoAforoYWhitelist() {
        final UUID jugador = UUID.randomUUID();
        final UUID permitido = UUID.randomUUID();

        final Server online = new Server("Hub-01", 25565);
        online.setStatus(ServerStatus.ONLINE);
        online.setMaximumPlayers(10);
        online.setOnlinePlayers(5);
        assertTrue(online.canJoin(jugador));

        online.setOnlinePlayers(10);
        assertFalse(online.canJoin(jugador));

        online.setOnlinePlayers(0);
        online.setStatus(ServerStatus.OFFLINE);
        assertFalse(online.canJoin(jugador));

        online.setStatus(ServerStatus.WHITELISTED);
        assertFalse(online.canJoin(jugador));

        online.setWhitelistedPlayers(Arrays.asList(permitido));
        assertTrue(online.canJoin(permitido));

        online.setOppedPlayers(Arrays.asList(jugador));
        assertTrue(online.canJoin(jugador));
    }
}
