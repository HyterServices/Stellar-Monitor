package cc.hyterdev.stellar.proxy.fetch;

import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * @author HyterDevelopment (HyterMC)
 */
@AllArgsConstructor
public enum ProxyRegion {

    EUROPE("Europe","EU"),
    AUSTRALIA("Australia","AU"),
    UNITED_STATES("United States","US");

    @Getter private String name;
    @Getter private String shortName;
}
