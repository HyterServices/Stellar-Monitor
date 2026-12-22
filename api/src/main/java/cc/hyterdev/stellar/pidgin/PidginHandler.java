package cc.hyterdev.stellar.pidgin;

import cc.hyterdev.stellar.StellarHandler;
import cc.hyterdev.stellar.pidgin.packet.Packet;
import cc.hyterdev.stellar.pidgin.packet.listener.PacketListener;
import cc.hyterdev.stellar.pidgin.packet.listener.PacketListenerData;
import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import lombok.Getter;
import cc.hyterdev.stellar.pidgin.packet.handler.IncomingPacketHandler;
import cc.hyterdev.stellar.pidgin.packet.handler.PacketExceptionHandler;
import redis.clients.jedis.Jedis;
import redis.clients.jedis.JedisPool;
import redis.clients.jedis.JedisPoolConfig;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ForkJoinPool;

public class PidginHandler {

	public static Gson GSON = new Gson();
	public static JsonParser PARSER = new JsonParser();

	@Getter private final String channel;

	@Getter private JedisPool pool;
	@Getter private PidginPubSub pubSub;

	@Getter private List<PacketListenerData> listeners;
	@Getter private Map<Integer, Class> idToType;
	@Getter private Map<Class, Integer> typeToId;

	public PidginHandler(String host, int port, String password, int db) {
		this.channel = "STELLAR";

		this.listeners = new ArrayList<>();
		this.idToType = new HashMap<>();
		this.typeToId = new HashMap<>();
		this.pool = new JedisPool(new JedisPoolConfig(),host,port,20000,password,db);
		this.pubSub = new PidginPubSub(this);

		ForkJoinPool.commonPool().execute(() -> {

			try (Jedis jedis = this.pool.getResource()) {
				jedis.subscribe(this.pubSub,channel);
			}

		});
	}

	public void sendPacket(Packet packet) {
		this.sendPacket(packet,null);
	}

	public void sendPacket(Packet packet,PacketExceptionHandler exceptionHandler) {

		try {

			final JsonObject object = packet.serialize();

			if (object == null) {
				throw new IllegalStateException("Packet cannot generate null serialized data");
			}

			try (Jedis jedis = this.pool.getResource()) {
				jedis.publish(this.channel, packet.id() + ";" + object.toString());
			}

		} catch (Exception e) {

			if (exceptionHandler != null) {
				exceptionHandler.onException(e);
			}

		}
	}

	public Packet buildPacket(int id) {

		if (!this.idToType.containsKey(id)) {
			return null;
//			throw new IllegalStateException("A packet with that ID does not exist");
		}

		try {
			final Object instance = this.idToType.get(id).getDeclaredConstructor().newInstance();
			return (Packet) instance;
		} catch (Exception e) {
			e.printStackTrace();
		}

		throw new IllegalStateException("Could not create new instance of packet type");
	}

	public void registerPacket(Class clazz) {
		try {

			final int id = (int) clazz.getDeclaredMethod("id").invoke(clazz.getDeclaredConstructor().newInstance());

			if (this.idToType.containsKey(id) || this.typeToId.containsKey(clazz)) {
				throw new IllegalStateException("A packet with that ID has already been registered");
			}

			this.idToType.put(id, clazz);
			this.typeToId.put(clazz, id);
		} catch (Exception e) {
			e.printStackTrace();
		}

	}

	public void registerListener(PacketListener packetListener) {

		methodLoop:
		for (Method method : packetListener.getClass().getDeclaredMethods()) {

			if (method.getDeclaredAnnotation(IncomingPacketHandler.class) == null) {
				continue;
			}

			Class packetClass = null;

			if (method.getParameters().length > 0) {

				if (!Packet.class.isAssignableFrom(method.getParameters()[0].getType())) {
					continue;
				}

				packetClass = method.getParameters()[0].getType();
			}

			if (packetClass != null) {
				this.listeners.add(new PacketListenerData(packetListener,method,packetClass));
			}

		}
	}

}
