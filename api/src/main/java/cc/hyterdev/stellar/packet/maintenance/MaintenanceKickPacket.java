package cc.hyterdev.stellar.packet.maintenance;

import cc.hyterdev.stellar.pidgin.packet.Packet;
import com.google.gson.JsonObject;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * @author HyterDevelopment (HyterMC)
 */
@NoArgsConstructor
@AllArgsConstructor
public class MaintenanceKickPacket implements Packet {

    @Getter private JsonObject jsonObject;

    @Override
    public int id() {
        return 456;
    }

    @Override
    public JsonObject serialize() {
        return this.jsonObject;
    }

    @Override
    public void deserialize(JsonObject object) {
        this.jsonObject = object;
    }
}
