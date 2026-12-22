package cc.hyterdev.stellar.server.fetch;

import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * @author HyterDevelopment (HyterMC)
 */
@AllArgsConstructor
public enum ServerGroup {

    HUB("Hub"),
    HCF("HCF"),
    KIT_MAP("KitMap"),
    PRACTICE("Practice"),
    BUNKERS("Bunkers"),
    BUNKERS_LOBBY("Bunkers-Lobby"),
    UHC("UHC"),
    EARTH("EARTH"),
    ONE_BLOCK("ONEBLOCK"),
    MINI_GAMES("MINI-GAMES"),
    DEV("DEV"),
    SURVIVAL("Survival"),
    GENS("Gens"),
    KIT_PVP("KitPvP"),
    SKY_BLOCK("SkyBlock"),
    PRISON("Prison"),
    FACTIONS("Factions"),
    SKY_WARS("SkyWars"),
    BED_WARS("BedWars");
    @Getter private String name;
}