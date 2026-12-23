package cc.hyterdev.stellar.config;

import cc.hyterdev.stellar.Stellar;
import com.google.common.io.ByteStreams;
import lombok.Getter;
import net.md_5.bungee.config.Configuration;
import net.md_5.bungee.config.ConfigurationProvider;
import net.md_5.bungee.config.YamlConfiguration;

import java.io.*;

/**
 * @author HyterMC
 */
public class StellarConfig {

    private File file;

    @Getter private Stellar plugin;
    @Getter private Configuration configuration;

    public StellarConfig(Stellar plugin) {
        this.plugin = plugin;

        this.file = new File(plugin.getDataFolder().getAbsolutePath(), "config.yml");

        if (!plugin.getDataFolder().exists()) {
            plugin.getDataFolder().mkdir();
        }

        if (!this.file.exists()) {

            try {
                this.file.createNewFile();

                try (
                        InputStream is = plugin.getResourceAsStream("config.yml");
                        OutputStream os = new FileOutputStream(this.file)
                ) {
                    ByteStreams.copy(is, os);
                }
            } catch (IOException e) {
                throw new RuntimeException("No pude crear el config.yml de Stellar", e);
            }

        }

        try {
            this.configuration = ConfigurationProvider.getProvider(YamlConfiguration.class).load(file);
        } catch (IOException e) {
            throw new RuntimeException("No pude cargar el config.yml de Stellar", e);
        }

        this.save();
    }

    public void save() {

        try {
            ConfigurationProvider.getProvider(YamlConfiguration.class).save(configuration, file);
        } catch (IOException e) {
            java.util.logging.Logger.getLogger("Stellar")
                    .log(java.util.logging.Level.WARNING, "No pude guardar el config.yml de Stellar", e);
        }

    }
}
