package cc.hyterdev.stellar.pidgin;

import cc.hyterdev.stellar.pidgin.packet.Packet;
import cc.hyterdev.stellar.pidgin.packet.listener.PacketListenerData;
import lombok.Getter;
import redis.clients.jedis.JedisPubSub;

import java.util.concurrent.atomic.AtomicLong;
import java.util.logging.Logger;

public class PidginPubSub extends JedisPubSub {

    private static final Logger LOG = Logger.getLogger("Stellar");

    @Getter private PidginHandler handler;

    private final AtomicLong rejectedCount = new AtomicLong();

    public PidginPubSub(PidginHandler handler) {
        this.handler = handler;
    }

    /**
     * Separa el payload firmado "id;timestamp;firma;json" en como maximo cuatro
     * partes. El JSON puede contener puntos y coma, por lo que no se debe dividir.
     * Devuelve null si el payload esta vacio, tiene menos de cuatro partes o
     * alguna parte obligatoria esta vacia; esto incluye el formato antigo sin
     * firmar "id;json" (versiones 1.0.0), que se rechaza siempre.
     */
    static String[] splitPayload(String message) {
        if (message == null || message.isEmpty()) {
            return null;
        }
        final String[] args = message.split(";", 4);
        if (args.length < 4) {
            return null;
        }
        for (final String part : args) {
            if (part.trim().isEmpty()) {
                return null;
            }
        }
        return args;
    }

    @Override
    public void onMessage(String channel,String message) {

        if (!channel.equalsIgnoreCase(this.handler.getChannel())) {
            return;
        }

        try {

            final String[] args = splitPayload(message);

            if (args == null) {
                return;
            }

            if (!this.handler.getSigner().verify(args[1], args[2], args[3])) {
                this.logRejection();
                return;
            }

            final Integer id = Integer.valueOf(args[0].trim());
            final Packet packet = this.handler.buildPacket(id);

            if (packet == null) {
                return;
            }

            packet.deserialize(PidginHandler.PARSER.parse(args[3]).getAsJsonObject());

            final Packet target = packet;

            this.handler.getPacketDispatcher().accept(() -> {
                try {
                    this.dispatchToListeners(target);
                } catch (Exception ex) {
                    LOG.warning("Error dispatching Pidgin packet " + target.id() + ": " + ex.getMessage());
                }
            });
        } catch (Exception ex) {
            LOG.warning("Invalid Pidgin message ignored: " + ex.getMessage());
        }
    }

    private void dispatchToListeners(Packet packet) throws Exception {
        for (PacketListenerData listener : this.handler.getListeners()) {

            if (!listener.matches(packet)) {
                continue;
            }

            listener.getMethod().invoke(listener.getInstance(),packet);
        }
    }

    private void logRejection() {
        final long total = this.rejectedCount.incrementAndGet();
        if (total == 1L || total % 100L == 0L) {
            LOG.warning("Rejected a Pidgin message with an invalid signature or outside the time window ("
                    + total + " total since startup)");
        }
    }

}