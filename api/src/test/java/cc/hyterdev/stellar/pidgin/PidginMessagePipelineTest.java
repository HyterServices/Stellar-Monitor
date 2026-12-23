package cc.hyterdev.stellar.pidgin;

import cc.hyterdev.stellar.packet.ProxyUpdatePacket;
import cc.hyterdev.stellar.pidgin.packet.handler.IncomingPacketHandler;
import cc.hyterdev.stellar.pidgin.packet.listener.PacketListener;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Prueba de integracion del pipeline de mensajes (en memoria, sin Redis).
 *
 * Ejercita la logica propia del plugin: {@link PidginPubSub#onMessage} filtra
 * por canal, parte el payload "id;json", construye el paquete por su id,
 * deserializa el JSON y lo despacha al listener correcto via reflection.
 *
 * El {@link PidginHandler} se construye contra un puerto local cerrado porque
 * aqui no hay Redis: su suscripcion en segundo plano fallara de forma
 * inofensiva (se ve un JedisConnectionException en el log), pero eso no
 * afecta a este test, que invoca onMessage de forma directa y sincrona. El
 * transporte Redis real se cubre con el arnes manual de INTEGRACION.md.
 */
class PidginMessagePipelineTest {

    static class CaptureListener implements PacketListener {
        volatile JsonObject received;

        @IncomingPacketHandler
        public void onProxyUpdate(ProxyUpdatePacket packet) {
            this.received = packet.getJsonObject();
        }
    }

    @Test
    void filtraCanalIdYPayloadInvalidosYParchaElMensajeValido() {
        final PidginHandler handler = new PidginHandler("127.0.0.1", 63790, null, 0);
        handler.registerPacket(ProxyUpdatePacket.class);
        final CaptureListener listener = new CaptureListener();
        handler.registerListener(listener);
        final PidginPubSub pubSub = handler.getPubSub();

        assertNull(listener.received, "empieza sin recibir nada");

        // Canal equivocado: no debe despachar.
        pubSub.onMessage("OTRO_CANAL", "454;{}");
        assertNull(listener.received, "un canal distinto de STELLAR no despacha");

        // Id no registrado: no debe despachar.
        pubSub.onMessage("STELLAR", "999;{}");
        assertNull(listener.received, "un id no registrado no despacha");

        // Payload invalido (sin separador): no debe despachar.
        pubSub.onMessage("STELLAR", "sin-separador");
        assertNull(listener.received, "un payload invalido no despacha");

        // Mensaje valido: debe despachar con los datos deserializados.
        final JsonObject payload = new JsonObject();
        payload.addProperty("online", true);
        payload.addProperty("players", 42);
        pubSub.onMessage("STELLAR", "454;" + payload.toString());

        assertNotNull(listener.received, "un mensaje valido llega al listener");
        assertTrue(listener.received.get("online").getAsBoolean(), "conserva el campo online");
        assertEquals(42, listener.received.get("players").getAsInt(), "conserva el campo players");
    }
}
