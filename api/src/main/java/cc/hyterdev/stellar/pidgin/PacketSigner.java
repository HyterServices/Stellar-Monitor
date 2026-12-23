package cc.hyterdev.stellar.pidgin;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/**
 * Firma y verifica los mensajes Pidgin que se intercambian por Redis.
 *
 * La clave se deriva de la contraseña de Redis (SHA-256), de modo que todos los
 * nodos que comparten la contraseña pueden verificar los mensajes y quien no la
 * conozca no puede inyectar comandos en la red. Cada mensaje lleva un timestamp
 * y se rechaza si queda fuera de la ventana anti-replay.
 *
 * Nota: sin contraseña de Redis la clave deriva de una cadena vacia, asi que la
 * firma sigue protegiendo contra corrupcion pero no contra atacantes con acceso
 * al servidor; por eso el plugin avisa en el arranque cuando no hay contraseña.
 */
public final class PacketSigner {

    /** Edad maxima (ms) que puede tener un mensaje para ser aceptado. */
    public static final long REPLAY_WINDOW_MS = 120000L;

    private static final String HMAC_ALGORITHM = "HmacSHA256";

    private final byte[] key;

    public PacketSigner(String redisPassword) {
        try {
            final String secret = redisPassword == null ? "" : redisPassword;
            this.key = MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available in this JVM", e);
        }
    }

    /** Firma el payload; el resultado viaja en el mensaje junto al timestamp. */
    public String sign(String timestamp, String json) {
        return hmac(timestamp + ";" + json);
    }

    /** Verifica la firma y la ventana anti-replay con comparacion de tiempo constante. */
    public boolean verify(String timestamp, String signature, String json) {
        if (timestamp == null || signature == null || json == null) {
            return false;
        }

        final long sentAt;
        try {
            sentAt = Long.parseLong(timestamp.trim());
        } catch (NumberFormatException e) {
            return false;
        }

        if (Math.abs(System.currentTimeMillis() - sentAt) > REPLAY_WINDOW_MS) {
            return false;
        }

        final byte[] expected = hmac(timestamp + ";" + json).getBytes(StandardCharsets.US_ASCII);
        final byte[] actual = signature.trim().getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(expected, actual);
    }

    private String hmac(String data) {
        try {
            final Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(new SecretKeySpec(this.key, HMAC_ALGORITHM));
            final byte[] digest = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));

            final StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                hex.append(Character.forDigit((b >> 4) & 0xF, 16));
                hex.append(Character.forDigit(b & 0xF, 16));
            }
            return hex.toString();
        } catch (Exception e) {
            throw new IllegalStateException(HMAC_ALGORITHM + " is not available in this JVM", e);
        }
    }
}