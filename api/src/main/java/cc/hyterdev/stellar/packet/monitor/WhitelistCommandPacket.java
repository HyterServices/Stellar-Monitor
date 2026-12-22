package cc.hyterdev.stellar.packet.monitor;

import cc.hyterdev.stellar.pidgin.packet.Packet;
import com.google.gson.JsonObject;

import java.util.Locale;

/**
 * Este paquete lo mandé cuando el staff corre /whitelist on o /whitelist off.
 */
public class WhitelistCommandPacket implements Packet {

    private JsonObject jsonObject;

    public WhitelistCommandPacket() {
        this(new JsonObject());
    }

    public WhitelistCommandPacket(JsonObject jsonObject) {
        this.jsonObject = jsonObject == null ? new JsonObject() : jsonObject;
    }

    public static WhitelistCommandPacket of(String server, String staff, int priority, String action, String color) {
        final JsonObject object = new JsonObject();
        object.addProperty("server", server == null ? "unknown" : server);
        object.addProperty("staff", staff == null ? "unknown" : staff);
        object.addProperty("priority", priority);
        object.addProperty("action", action == null ? "" : action.toLowerCase(Locale.ROOT));
        object.addProperty("color", color == null ? "&f" : color);
        return new WhitelistCommandPacket(object);
    }

    @Override
    public int id() {
        return 459;
    }

    @Override
    public JsonObject serialize() {
        return this.jsonObject;
    }

    @Override
    public void deserialize(JsonObject object) {
        this.jsonObject = object == null ? new JsonObject() : object;
    }

    private String string(String key, String fallback) {
        if (this.jsonObject == null || !this.jsonObject.has(key) || this.jsonObject.get(key).isJsonNull()) {
            return fallback;
        }
        return this.jsonObject.get(key).getAsString();
    }

    public String getServer() {
        return string("server", "unknown");
    }

    public String getStaff() {
        return string("staff", "unknown");
    }

    public String getAction() {
        return string("action", "");
    }

    public String getColor() {
        return string("color", "&f");
    }

    public int getPriority() {
        try {
            return this.jsonObject != null && this.jsonObject.has("priority")
                    ? this.jsonObject.get("priority").getAsInt() : 0;
        } catch (RuntimeException e) {
            return 0;
        }
    }
}
