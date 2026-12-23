package cc.hyterdev.stellar.monitor;

/**
 * Vista genérica de un jugador desde el monitor, sin importar si viene del
 * proxy o del spigot. Las implementaciones están en cada módulo.
 */
public interface MonitorViewer {

    int getPriority();

    boolean hasPermission(String permission);

    void sendMessage(String message);
}
