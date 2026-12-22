package cc.hyterdev.stellar.packet;

import cc.hyterdev.stellar.packet.maintenance.MaintenanceKickPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceListPacket;
import cc.hyterdev.stellar.packet.maintenance.MaintenanceModePacket;
import cc.hyterdev.stellar.packet.monitor.WhitelistCommandPacket;
import cc.hyterdev.stellar.pidgin.PidginHandler;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PacketSerializationTest {

    @Test
    void identificadoresDePaquetes() {
        assertEquals(454, new ProxyUpdatePacket().id());
        assertEquals(455, new ServerUpdatePacket().id());
        assertEquals(456, new MaintenanceKickPacket().id());
        assertEquals(457, new MaintenanceListPacket().id());
        assertEquals(458, new MaintenanceModePacket().id());
        assertEquals(459, new WhitelistCommandPacket().id());
    }

    @Test
    void whitelistCommandPacketIdaYVuelta() {
        final WhitelistCommandPacket original = WhitelistCommandPacket.of("Hub-02", "Admin", 50, "ON", "&6");
        final String json = original.serialize().toString();

        final WhitelistCommandPacket restored = new WhitelistCommandPacket();
        restored.deserialize(PidginHandler.PARSER.parse(json).getAsJsonObject());

        assertEquals("Hub-02", restored.getServer());
        assertEquals("Admin", restored.getStaff());
        assertEquals("on", restored.getAction());
        assertEquals("&6", restored.getColor());
        assertEquals(50, restored.getPriority());
    }

    @Test
    void whitelistCommandPacketToleraDatosAusentes() {
        final WhitelistCommandPacket packet = new WhitelistCommandPacket();
        packet.deserialize(null);

        assertEquals("unknown", packet.getServer());
        assertEquals("unknown", packet.getStaff());
        assertEquals("", packet.getAction());
        assertEquals("&f", packet.getColor());
        assertEquals(0, packet.getPriority());

        final JsonObject raro = new JsonObject();
        raro.addProperty("priority", "no-es-un-numero");
        final WhitelistCommandPacket conPrioridadInvalida = new WhitelistCommandPacket(raro);
        assertEquals(0, conPrioridadInvalida.getPriority());
    }

    @Test
    void maintenanceListPacketDeJugador() {
        final UUID uuid = UUID.fromString("12345678-1234-5678-1234-567812345678");
        final MaintenanceListPacket packet = MaintenanceListPacket.forPlayer(MaintenanceListPacket.Action.ADD, uuid, "Staff");

        assertFalse(packet.isRank());
        assertEquals(MaintenanceListPacket.Action.ADD, packet.getAction());
        assertEquals(uuid, packet.getPlayerUuid());
        assertEquals("Staff", packet.getPlayerName());
    }

    @Test
    void maintenanceListPacketDeRango() {
        final MaintenanceListPacket packet = MaintenanceListPacket.forRank(MaintenanceListPacket.Action.REMOVE, 25);

        assertTrue(packet.isRank());
        assertEquals(MaintenanceListPacket.Action.REMOVE, packet.getAction());
        assertEquals(25, packet.getPriority());
        assertNull(packet.getPlayerName());
    }

    @Test
    void maintenanceModePacketConservaElEstado() {
        final JsonObject object = new JsonObject();
        object.addProperty("enabled", true);
        final MaintenanceModePacket packet = new MaintenanceModePacket(object);
        final MaintenanceModePacket copia = new MaintenanceModePacket();
        copia.deserialize(PidginHandler.PARSER.parse(packet.serialize().toString()).getAsJsonObject());
        assertTrue(copia.getJsonObject().get("enabled").getAsBoolean());
    }
}
