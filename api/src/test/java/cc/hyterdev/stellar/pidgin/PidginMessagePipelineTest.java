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
 * Prueba de integracion del pipeline de mensajes firmado (en memoria, sin Redis).
 *
 * Ejercita la logica propia del plugin: {@link PidginPubSub#onMessage} filtra
 * por canal, verifica la firma HMAC del payload "id;timestamp;firma;json",
 * construye el paquete por su id, deserializa el JSON y lo despacha al listener
 * correcto via reflection.
 *
 * El {@link PidginHandler} se construye contra un puerto local cerrado porque
 * aqui no hay Redis: su suscripcion en segundo plano fallara de forma
 * inofensiva (se ven avisos de reconexion en el log), pero eso no afecta a este
 * test, que invoca onMessage de forma directa y sincrona. El transporte Redis
 * real se cubre con el arnes manual de INTEGRACION.md.
 */
class PidginMessagePipelineTest {

    static class CaptureListener implements PacketListener {
        volatile JsonObject received;

        @IncomingPacketHandler
        public void onProxyUpdate(ProxyUpdatePacket packet) {
            this.received = packet.getJsonObject();
        }
    }

    /** Construye un mensaje firmado igual que {@code PidginHandler.sendPacket}. */
    private static String signed(final PidginHandler handler, final int id, final JsonObject payload, final long timestamp) {
        final String json = payload.toString();
        final String ts = String.valueOf(timestamp);
        return id + ";" + ts + ";" + handler.getSigner().sign(ts, json) + ";" + json;
    }

    @Test
    void filtraCanalIdYPayloadInvalidosYParchaElMensajeValido() {
        final PidginHandler handler = new PidginHandler("127.0.0.1", 63790, null, 0);
        handler.registerPacket(ProxyUpdatePacket.class);
        final CaptureListener listener = new CaptureListener();
        handler.registerListener(listener);
        final PidginPubSub pubSub = handler.getPubSub();
        final long now = System.currentTimeMillis();

        assertNull(listener.received, "empieza sin recibir nada");

        // Canal equivocado: no debe despachar.
        pubSub.onMessage("OTRO_CANAL", signed(handler, 454, new JsonObject(), now));
        assertNull(listener.received, "un canal distinto de STELLAR no despacha");

        // Id no registrado: no debe despachar.
        final JsonObject payload = new JsonObject();
        payload.addProperty("online", true);
        payload.addProperty("players", 42);
        pubSub.onMessage("STELLAR", signed(handler, 999, payload, now));
        assertNull(listener.received, "un id no registrado no despacha");

        // Payload invalido (sin separadores suficientes): no debe despachar.
        pubSub.onMessage("STELLAR", "sin-separador");
        assertNull(listener.received, "un payload invalido no despacha");

        // Mensaje valido firmado: debe despachar con los datos deserializados.
        pubSub.onMessage("STELLAR", signed(handler, 454, payload, now));

        assertNotNull(listener.received, "un mensaje valido llega al listener");
        assertTrue(listener.received.get("online").getAsBoolean(), "conserva el campo online");
        assertEquals(42, listener.received.get("players").getAsInt(), "conserva el campo players");
    }

    @Test
    void rechazaMensajesSinFirmaOConFirmaInvalida() {
        final PidginHandler handler = new PidginHandler("127.0.0.1", 63791, null, 0);
        handler.registerPacket(ProxyUpdatePacket.class);
        final CaptureListener listener = new CaptureListener();
        handler.registerListener(listener);
        final PidginPubSub pubSub = handler.getPubSub();
        final long now = System.currentTimeMillis();

        final JsonObject payload = new JsonObject();
        payload.addProperty("online", true);

        // Formato antigo sin firmar (1.0.0): rechazado.
        pubSub.onMessage("STELLAR", "454;" + payload);
        assertNull(listener.received, "el formato sin firmar se rechaza");

        // Firma invalida: rechazado.
        pubSub.onMessage("STELLAR", "454;" + now + ";firma-falsa;" + payload);
        assertNull(listener.received, "una firma invalida se rechaza");

        // Timestamp fuera de la ventana de replay (mas viejo que 120 s): rechazado.
        final long stale = now - (PacketSigner.REPLAY_WINDOW_MS + 60000L);
        pubSub.onMessage("STELLAR", signed(handler, 454, payload, stale));
        assertNull(listener.received, "un timestamp fuera de la ventana se rechaza");

        // Firmado correctamente: aceptado.
        pubSub.onMessage("STELLAR", signed(handler, 454, payload, now));
        assertNotNull(listener.received, "un mensaje firmado valido se acepta");
    }
}