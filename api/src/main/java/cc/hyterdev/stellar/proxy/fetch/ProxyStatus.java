package cc.hyterdev.stellar.proxy.fetch;

import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * @author HyterDevelopment (HyterMC)
 */
@AllArgsConstructor
public enum ProxyStatus {

    ONLINE("Online"),
    OFFLINE("Offline");

    @Getter private String name;
}
