package cc.hyterdev.stellar.proxy;

import cc.hyterdev.stellar.StellarHandler;
import com.google.gson.JsonObject;

import lombok.Getter;
import lombok.Setter;

import cc.hyterdev.stellar.proxy.fetch.ProxyRegion;
import cc.hyterdev.stellar.proxy.fetch.ProxyStatus;

import redis.clients.jedis.Jedis;
import redis.clients.jedis.JedisPool;

import java.util.concurrent.atomic.AtomicInteger;

/**
 * @author HyterDevelopment (HyterMC)
 */
public class Proxy {

    @Getter private String name;
    @Getter private Integer port;

    @Getter @Setter private ProxyStatus status;
    @Getter @Setter private ProxyRegion region;

    @Getter private AtomicInteger onlinePlayers;
    @Getter private AtomicInteger maximumPlayers;

    public Proxy(String name,Integer port) {
        this.name = name;
        this.port = port;

        this.status = ProxyStatus.OFFLINE;
        this.region = ProxyRegion.UNITED_STATES;

        this.onlinePlayers = new AtomicInteger(0);
        this.maximumPlayers = new AtomicInteger(0);
    }

    public Proxy(String name,int port,ProxyRegion region,int onlinePlayers,int maximumPlayers) {
        this.name = name;
        this.port = port;

        this.status = ProxyStatus.ONLINE;
        this.region = region;

        this.onlinePlayers = new AtomicInteger(onlinePlayers);
        this.maximumPlayers = new AtomicInteger(maximumPlayers);
    }

    public Proxy(JsonObject jsonObject) {
        this.name = jsonObject.get("name").getAsString();
        this.port = jsonObject.get("port").getAsInt();

        this.status = ProxyStatus.valueOf(jsonObject.get("status").getAsString());
        this.region = ProxyRegion.valueOf(jsonObject.get("region").getAsString());

        this.onlinePlayers = new AtomicInteger(jsonObject.get("onlinePlayers").getAsInt());
        this.maximumPlayers = new AtomicInteger(jsonObject.get("maximumPlayers").getAsInt());
    }

    public JsonObject toJsonObject() {

        final JsonObject toReturn = new JsonObject();

        toReturn.addProperty("name",this.name);
        toReturn.addProperty("port",this.port);

        toReturn.addProperty("status",this.status.name());
        toReturn.addProperty("region",this.region.name());

        toReturn.addProperty("onlinePlayers",this.onlinePlayers.get());
        toReturn.addProperty("maximumPlayers",this.maximumPlayers.get());

        return toReturn;
    }

    public void refresh(JsonObject jsonObject) {
        this.status = ProxyStatus.valueOf(jsonObject.get("status").getAsString());
        this.region = ProxyRegion.valueOf(jsonObject.get("region").getAsString());

        this.onlinePlayers.set(jsonObject.get("onlinePlayers").getAsInt());
        this.maximumPlayers.set(jsonObject.get("maximumPlayers").getAsInt());
    }

    public void setOnlinePlayers(int onlinePlayers) {
        this.onlinePlayers.set(onlinePlayers);
    }

    public void setMaximumPlayers(int maximumPlayers) {
        this.maximumPlayers.set(maximumPlayers);
    }

    public void cache(JedisPool pool) {

        final String key = StellarHandler.PROXY_CACHE_KEY + this.name;

        try (Jedis jedis = pool.getResource()) {

            jedis.hset(key,"name",this.name);
            jedis.hset(key,"port","" + this.port);

            jedis.hset(key,"status",this.status.name());
            jedis.hset(key,"region",this.region.name());

            jedis.hset(key,"onlinePlayers","" + this.onlinePlayers.get());
            jedis.hset(key,"maximumPlayers",""+ this.maximumPlayers.get());

            jedis.expire(key,10);

            jedis.hset(StellarHandler.PROXY_LOOKUP_KEY + "port","" + this.port,this.name);
            jedis.hset(StellarHandler.PROXY_LOOKUP_KEY + "name",this.name,"" + this.port);
        }

    }
}
