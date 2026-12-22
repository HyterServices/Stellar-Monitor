package cc.hyterdev.stellar.packet;

import cc.hyterdev.stellar.packet.maintenance.MaintenanceListPacket;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertNull;

class MaintenanceListPacketTest {

    @Test
    void nombreAusenteEsNull() {
        final MaintenanceListPacket packet = new MaintenanceListPacket(
                MaintenanceListPacket.forRank(MaintenanceListPacket.Action.ADD, 10).serialize());
        assertNull(packet.getPlayerName());
    }

    @Test
    void nombreNuloEnJsonEsNull() {
        final com.google.gson.JsonObject object = new com.google.gson.JsonObject();
        object.addProperty("action", "ADD");
        object.addProperty("type", "PLAYER");
        object.addProperty("uuid", UUID.randomUUID().toString());
        object.add("name", com.google.gson.JsonNull.INSTANCE);

        final MaintenanceListPacket packet = new MaintenanceListPacket(object);
        assertNull(packet.getPlayerName());
    }
}
