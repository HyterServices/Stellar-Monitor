package cc.hyterdev.stellar.util;

import cc.hyterdev.stellar.Stellar;
import cc.hyterdev.stellar.StellarAPI;
import com.google.common.io.ByteArrayDataOutput;
import com.google.common.io.ByteStreams;

import lombok.experimental.UtilityClass;

import org.bukkit.entity.Player;

import java.util.Collection;
import java.util.Collections;

/**
 * @author HyterDevelopment (HyterMC)
 */
@UtilityClass
public class BungeeUtil {

    public static void sendToServer(Player player,String server) {
        sendToServer(Collections.singletonList(player),server);
    }

    public static void sendToServer(Collection<? extends Player> players,String server) {

        try {

            final ByteArrayDataOutput out = ByteStreams.newDataOutput();

            out.writeUTF("Connect");
            out.writeUTF(server);

            players.forEach(loopPlayer -> {
                loopPlayer.sendMessage(StellarAPI.getServerMessage(server));
                loopPlayer.sendPluginMessage(Stellar.getInstance(), "BungeeCord", out.toByteArray());
            });

        } catch (Exception e) {
            java.util.logging.Logger.getLogger("Stellar")
                    .log(java.util.logging.Level.WARNING, "Failed to send player to " + server, e);
        }

    }

}
