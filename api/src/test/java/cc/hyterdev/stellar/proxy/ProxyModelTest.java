package cc.hyterdev.stellar.proxy;

import cc.hyterdev.stellar.proxy.fetch.ProxyRegion;
import cc.hyterdev.stellar.proxy.fetch.ProxyStatus;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ProxyModelTest {

    @Test
    void serializaYReconstruyeUnProxy() {
        final Proxy proxy = new Proxy("US-Proxy", 25565, ProxyRegion.UNITED_STATES, 42, 500);
        final JsonObject json = proxy.toJsonObject();
        final Proxy restored = new Proxy(json);

        assertEquals("US-Proxy", restored.getName());
        assertEquals(Integer.valueOf(25565), restored.getPort());
        assertEquals(ProxyStatus.ONLINE, restored.getStatus());
        assertEquals(ProxyRegion.UNITED_STATES, restored.getRegion());
        assertEquals(42, restored.getOnlinePlayers().get());
        assertEquals(500, restored.getMaximumPlayers().get());
    }

    @Test
    void refreshYValoresPorDefecto() {
        final Proxy proxy = new Proxy("EU-Proxy", 25566);
        assertEquals(ProxyStatus.OFFLINE, proxy.getStatus());
        assertEquals(ProxyRegion.UNITED_STATES, proxy.getRegion());

        final JsonObject json = proxy.toJsonObject();
        json.addProperty("status", "ONLINE");
        json.addProperty("region", "EUROPE");
        json.addProperty("onlinePlayers", 12);
        json.addProperty("maximumPlayers", 200);

        proxy.refresh(json);

        assertEquals(ProxyStatus.ONLINE, proxy.getStatus());
        assertEquals(ProxyRegion.EUROPE, proxy.getRegion());
        assertEquals(12, proxy.getOnlinePlayers().get());
        assertEquals(200, proxy.getMaximumPlayers().get());
    }
}
