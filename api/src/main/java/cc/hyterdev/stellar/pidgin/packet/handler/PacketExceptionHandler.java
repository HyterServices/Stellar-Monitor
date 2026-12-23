package cc.hyterdev.stellar.pidgin.packet.handler;

import java.util.logging.Level;
import java.util.logging.Logger;

public class PacketExceptionHandler {

	public void onException(Exception e) {
		Logger.getLogger("Stellar").log(Level.WARNING, "Failed to send packet", e);
	}

}