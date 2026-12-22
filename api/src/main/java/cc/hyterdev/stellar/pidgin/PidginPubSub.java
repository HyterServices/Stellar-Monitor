package cc.hyterdev.stellar.pidgin;

import cc.hyterdev.stellar.pidgin.packet.Packet;
import cc.hyterdev.stellar.pidgin.packet.listener.PacketListenerData;
import lombok.AllArgsConstructor;

import lombok.Getter;
import redis.clients.jedis.JedisPubSub;

@AllArgsConstructor
public class PidginPubSub extends JedisPubSub {

    @Getter private PidginHandler handler;

    /**
     * Separa el payload "id;json" en como maximo dos partes. El JSON puede contener
     * puntos y coma, por lo que no se deben dividir. Devuelve null si el payload
     * esta vacio o no tiene separador.
     */
    static String[] splitPayload(String message) {
        if (message == null || message.isEmpty()) {
            return null;
        }
        final String[] args = message.split(";", 2);
        if (args.length < 2 || args[0].trim().isEmpty() || args[1].trim().isEmpty()) {
            return null;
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

            final Integer id = Integer.valueOf(args[0].trim());
            final Packet packet = this.handler.buildPacket(id);

            if (packet == null) {
                return;
            }

            packet.deserialize(PidginHandler.PARSER.parse(args[1]).getAsJsonObject());

            for (PacketListenerData listener : this.handler.getListeners()) {

                if (!listener.matches(packet)) {
                    continue;
                }

                listener.getMethod().invoke(listener.getInstance(),packet);
            }
        } catch (Exception ex) {
            ex.printStackTrace();
        }
    }

}
