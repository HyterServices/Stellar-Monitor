package cc.hyterdev.stellar.pidgin;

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
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import java.util.logging.Logger;

public class PidginHandler {

	public static Gson GSON = new Gson();
	public static JsonParser PARSER = new JsonParser();

	private static final Logger LOG = Logger.getLogger("Stellar");

	private static final long SUBSCRIBE_BACKOFF_INITIAL_MS = 1000L;
	private static final long SUBSCRIBE_BACKOFF_MAX_MS = 30000L;
	private static final long SUBSCRIBE_HEALTHY_MS = 10000L;

	@Getter private final String channel;

	@Getter private JedisPool pool;
	@Getter private PidginPubSub pubSub;

	// Estructuras concurrentes: el hilo de Redis lee mientras el hilo principal
	// registra paquetes y listeners despues de arrancar la suscripcion.
	@Getter private final List<PacketListenerData> listeners = new CopyOnWriteArrayList<>();
	@Getter private final Map<Integer, Class> idToType = new ConcurrentHashMap<>();
	@Getter private final Map<Class, Integer> typeToId = new ConcurrentHashMap<>();

	@Getter private final PacketSigner signer;

	/**
	 * Ejecuta el despacho de paquetes a los listeners. Por defecto ocurre en el
	 * hilo actual (el de Jedis); los plugins pueden redirigirlo a su scheduler
	 * (por ejemplo, al hilo principal de Bukkit) con {@link #setPacketDispatcher}.
	 */
	@Getter private volatile Consumer<Runnable> packetDispatcher = Runnable::run;

	private final AtomicBoolean running = new AtomicBoolean(true);
	private Thread subscriberThread;

	public PidginHandler(String host, int port, String password, int db) {
		this.channel = "STELLAR";

		this.signer = new PacketSigner(password);
		this.pool = new JedisPool(new JedisPoolConfig(),host,port,20000,password,db);
		this.pubSub = new PidginPubSub(this);

		this.startSubscriber();
	}

	/**
	 * La suscripcion vive en un hilo dedicado con reconexion y backoff
	 * exponencial. Antes ocupaba un hilo de {@code ForkJoinPool.commonPool()}
	 * sin recuperacion: si Redis fallaba una vez, el nodo dejaba de recibir
	 * mensajes hasta reiniciarlo.
	 */
	private void startSubscriber() {
		this.subscriberThread = new Thread(this::subscribeLoop,"stellar-pidgin-subscriber");
		this.subscriberThread.setDaemon(true);
		this.subscriberThread.start();
	}

	private void subscribeLoop() {
		long backoffMs = SUBSCRIBE_BACKOFF_INITIAL_MS;

		while (this.running.get() && !Thread.currentThread().isInterrupted()) {

			final long startedAt = System.currentTimeMillis();

			try (Jedis jedis = this.pool.getResource()) {
				jedis.subscribe(this.pubSub,channel);
			} catch (Exception e) {
				if (!this.running.get()) {
					break;
				}
				LOG.warning("Pidgin subscription failed (" + e.getMessage() + "); retrying in " + backoffMs + " ms");
			}

			if (System.currentTimeMillis() - startedAt > SUBSCRIBE_HEALTHY_MS) {
				backoffMs = SUBSCRIBE_BACKOFF_INITIAL_MS;
			}

			try {
				Thread.sleep(backoffMs);
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				return;
			}

			backoffMs = Math.min(backoffMs * 2,SUBSCRIBE_BACKOFF_MAX_MS);
		}
	}

	/** Detiene la suscripcion. Debe llamarse antes de cerrar el pool. */
	public void shutdown() {
		this.running.set(false);

		final Thread thread = this.subscriberThread;
		if (thread != null) {
			thread.interrupt();
		}

		try {
			if (this.pubSub != null && this.pubSub.isSubscribed()) {
				this.pubSub.unsubscribe();
			}
		} catch (Exception e) {
			LOG.warning("Error stopping the Pidgin subscription: " + e.getMessage());
		}
	}

	public void setPacketDispatcher(Consumer<Runnable> packetDispatcher) {
		this.packetDispatcher = packetDispatcher == null ? Runnable::run : packetDispatcher;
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

			final String json = object.toString();
			final String timestamp = String.valueOf(System.currentTimeMillis());

			try (Jedis jedis = this.pool.getResource()) {
				jedis.publish(this.channel,
						packet.id() + ";" + timestamp + ";" + this.signer.sign(timestamp,json) + ";" + json);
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
		}

		try {
			final Object instance = this.idToType.get(id).getDeclaredConstructor().newInstance();
			return (Packet) instance;
		} catch (Exception e) {
			LOG.warning("Could not create a new instance of packet id " + id + ": " + e.getMessage());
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
			LOG.warning("Could not register packet " + clazz.getName() + ": " + e.getMessage());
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