package cc.hyterdev.stellar.packet.maintenance;

import cc.hyterdev.stellar.pidgin.packet.Packet;
import com.google.gson.JsonObject;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.util.UUID;

/**
 * @author HyterDevelopment (HyterMC)
 */
@NoArgsConstructor
@AllArgsConstructor
public class MaintenanceListPacket implements Packet {

    @Getter private JsonObject jsonObject;

    @Override
    public int id() {
        return 457;
    }

    @Override
    public JsonObject serialize() {
        return this.jsonObject;
    }

    @Override
    public void deserialize(JsonObject object) {
        this.jsonObject = object;
    }

    public static MaintenanceListPacket forPlayer(Action action, UUID uuid, String name) {
        final JsonObject object = new JsonObject();
        object.addProperty("action", action.name());
        object.addProperty("type", "PLAYER");
        object.addProperty("uuid", uuid.toString());
        object.addProperty("name", name);
        return new MaintenanceListPacket(object);
    }

    public static MaintenanceListPacket forRank(Action action, int priority) {
        final JsonObject object = new JsonObject();
        object.addProperty("action", action.name());
        object.addProperty("type", "RANK");
        object.addProperty("priority", priority);
        return new MaintenanceListPacket(object);
    }

    public boolean isRank() {
        return this.jsonObject != null
                && this.jsonObject.has("type")
                && "RANK".equalsIgnoreCase(this.jsonObject.get("type").getAsString());
    }

    public UUID getPlayerUuid() {
        return UUID.fromString(this.jsonObject.get("uuid").getAsString());
    }

    public String getPlayerName() {
        return this.jsonObject.has("name") && !this.jsonObject.get("name").isJsonNull()
                ? this.jsonObject.get("name").getAsString() : null;
    }

    public int getPriority() {
        return this.jsonObject.get("priority").getAsInt();
    }

    public Action getAction() {
        return Action.valueOf(this.jsonObject.get("action").getAsString());
    }

    public enum Action {

        ADD,
        REMOVE

    }
}