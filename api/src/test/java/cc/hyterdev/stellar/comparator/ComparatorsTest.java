package cc.hyterdev.stellar.comparator;

import cc.hyterdev.stellar.proxy.Proxy;
import cc.hyterdev.stellar.proxy.comparator.ProxyPlayersComparator;
import cc.hyterdev.stellar.proxy.comparator.ProxyPortComparator;
import cc.hyterdev.stellar.proxy.comparator.ProxyRegionComparator;
import cc.hyterdev.stellar.proxy.comparator.ProxyStatusComparator;
import cc.hyterdev.stellar.proxy.fetch.ProxyRegion;
import cc.hyterdev.stellar.proxy.fetch.ProxyStatus;
import cc.hyterdev.stellar.server.Server;
import cc.hyterdev.stellar.server.comparator.ServerGroupComparator;
import cc.hyterdev.stellar.server.comparator.ServerPlayersComparator;
import cc.hyterdev.stellar.server.comparator.ServerPortComparator;
import cc.hyterdev.stellar.server.comparator.ServerStatusComparator;
import cc.hyterdev.stellar.server.fetch.ServerGroup;
import cc.hyterdev.stellar.server.fetch.ServerStatus;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Pruebas de los comparadores usados para ordenar servidores y proxies en los
 * menus e informes del monitor. Verifican que el orden sea el esperado por
 * jugadores, puerto, region/grupo (orden del enum) y estado.
 */
class ComparatorsTest {

    @Test
    void proxyPlayersComparatorOrdenaPorJugadores() {
        final Proxy a = new Proxy("A", 25565, ProxyRegion.EUROPE, 5, 100);
        final Proxy b = new Proxy("B", 25565, ProxyRegion.EUROPE, 40, 100);
        final Proxy c = new Proxy("C", 25565, ProxyRegion.EUROPE, 12, 100);

        final List<Proxy> proxies = new ArrayList<>(Arrays.asList(b, a, c));
        proxies.sort(new ProxyPlayersComparator());

        assertEquals(Arrays.asList(a, c, b), proxies);
        assertTrue(new ProxyPlayersComparator().compare(a, b) < 0);
    }

    @Test
    void proxyPortComparatorOrdenaPorPuerto() {
        final Proxy a = new Proxy("A", 25567, ProxyRegion.EUROPE, 0, 100);
        final Proxy b = new Proxy("B", 25565, ProxyRegion.EUROPE, 0, 100);
        final Proxy c = new Proxy("C", 25566, ProxyRegion.EUROPE, 0, 100);

        final List<Proxy> proxies = new ArrayList<>(Arrays.asList(a, c, b));
        proxies.sort(new ProxyPortComparator());

        assertEquals(Arrays.asList(b, c, a), proxies);
    }

    @Test
    void proxyRegionComparatorUsaOrdenDelEnum() {
        final Proxy us = new Proxy("US", 25565, ProxyRegion.UNITED_STATES, 0, 100);
        final Proxy eu = new Proxy("EU", 25565, ProxyRegion.EUROPE, 0, 100);
        final Proxy au = new Proxy("AU", 25565, ProxyRegion.AUSTRALIA, 0, 100);

        final List<Proxy> proxies = new ArrayList<>(Arrays.asList(us, au, eu));
        proxies.sort(new ProxyRegionComparator());

        assertEquals(Arrays.asList(eu, au, us), proxies);
    }

    @Test
    void proxyStatusComparatorUsaOrdenDelEnum() {
        final Proxy offline = new Proxy("Offline", 25566, ProxyRegion.EUROPE, 0, 100);
        offline.setStatus(ProxyStatus.OFFLINE);
        final Proxy online = new Proxy("Online", 25565, ProxyRegion.EUROPE, 0, 100);

        final List<Proxy> proxies = new ArrayList<>(Arrays.asList(offline, online));
        proxies.sort(new ProxyStatusComparator());

        assertEquals(Arrays.asList(online, offline), proxies);
    }

    @Test
    void serverPlayersComparatorOrdenaPorJugadores() {
        final Server a = new Server("A", 25565);
        a.setOnlinePlayers(3);
        final Server b = new Server("B", 25566);
        b.setOnlinePlayers(90);
        final Server c = new Server("C", 25567);
        c.setOnlinePlayers(25);

        final List<Server> servers = new ArrayList<>(Arrays.asList(b, c, a));
        servers.sort(new ServerPlayersComparator());

        assertEquals(Arrays.asList(a, c, b), servers);
        assertTrue(new ServerPlayersComparator().compare(a, b) < 0);
    }

    @Test
    void serverPortComparatorOrdenaPorPuerto() {
        final Server a = new Server("A", 25570);
        final Server b = new Server("B", 25565);
        final Server c = new Server("C", 25568);

        final List<Server> servers = new ArrayList<>(Arrays.asList(a, c, b));
        servers.sort(new ServerPortComparator());

        assertEquals(Arrays.asList(b, c, a), servers);
    }

    @Test
    void serverGroupComparatorUsaOrdenDelEnum() {
        final Server bedWars = new Server("BedWars-01", 25565);
        bedWars.setGroup(ServerGroup.BED_WARS);
        final Server hub = new Server("Hub-01", 25565);
        hub.setGroup(ServerGroup.HUB);
        final Server prison = new Server("Prison", 25565);
        prison.setGroup(ServerGroup.PRISON);

        final List<Server> servers = new ArrayList<>(Arrays.asList(bedWars, prison, hub));
        servers.sort(new ServerGroupComparator());

        assertEquals(Arrays.asList(hub, prison, bedWars), servers);
    }

    @Test
    void serverStatusComparatorUsaOrdenDelEnum() {
        final Server whitelisted = new Server("Whitelisted", 25565);
        whitelisted.setStatus(ServerStatus.WHITELISTED);
        final Server offline = new Server("Offline", 25565);
        offline.setStatus(ServerStatus.OFFLINE);
        final Server online = new Server("Online", 25565);
        online.setStatus(ServerStatus.ONLINE);

        final List<Server> servers = new ArrayList<>(Arrays.asList(whitelisted, offline, online));
        servers.sort(new ServerStatusComparator());

        assertEquals(Arrays.asList(online, offline, whitelisted), servers);
    }

    @Test
    void enumsConservanNombresDeConfiguracion() {
        assertEquals("United States", ProxyRegion.UNITED_STATES.getName());
        assertEquals("US", ProxyRegion.UNITED_STATES.getShortName());
        assertEquals("EU", ProxyRegion.EUROPE.getShortName());
        assertEquals("Bunkers-Lobby", ServerGroup.BUNKERS_LOBBY.getName());
        assertEquals("Hub", ServerGroup.HUB.getName());
        assertEquals("Whitelisted", ServerStatus.WHITELISTED.getName());
        assertEquals("Online", ProxyStatus.ONLINE.getName());
    }
}
