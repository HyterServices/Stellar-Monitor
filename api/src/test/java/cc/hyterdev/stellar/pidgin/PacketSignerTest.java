package cc.hyterdev.stellar.pidgin;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PacketSignerTest {

    @Test
    void firmaYVerificaElMismoPayload() {
        final PacketSigner signer = new PacketSigner("contrasena-fuerte");
        final String ts = String.valueOf(System.currentTimeMillis());
        final String signature = signer.sign(ts, "{\"a\":1}");
        assertTrue(signer.verify(ts, signature, "{\"a\":1}"));
    }

    @Test
    void nodosConLaMismaPasswordSeVerificanEntreSi() {
        final PacketSigner emitter = new PacketSigner("shared");
        final PacketSigner receiver = new PacketSigner("shared");
        final String ts = String.valueOf(System.currentTimeMillis());
        assertTrue(receiver.verify(ts, emitter.sign(ts, "{\"x\":2}"), "{\"x\":2}"));
    }

    @Test
    void passwordsDistintasNoVerifican() {
        final PacketSigner emitter = new PacketSigner("password-a");
        final PacketSigner receiver = new PacketSigner("password-b");
        final String ts = String.valueOf(System.currentTimeMillis());
        assertFalse(receiver.verify(ts, emitter.sign(ts, "{\"x\":2}"), "{\"x\":2}"));
    }

    @Test
    void rechazaJsonAlterado() {
        final PacketSigner signer = new PacketSigner("k");
        final String ts = String.valueOf(System.currentTimeMillis());
        final String signature = signer.sign(ts, "{\"a\":1}");
        assertFalse(signer.verify(ts, signature, "{\"a\":2}"));
    }

    @Test
    void rechazaTimestampAlterado() {
        final PacketSigner signer = new PacketSigner("k");
        final String ts = String.valueOf(System.currentTimeMillis());
        final String signature = signer.sign(ts, "{\"a\":1}");
        assertFalse(signer.verify(String.valueOf(Long.parseLong(ts) + 1000L), signature, "{\"a\":1}"));
    }

    @Test
    void rechazaTimestampsFueraDeLaVentana() {
        final PacketSigner signer = new PacketSigner("k");
        final long now = System.currentTimeMillis();
        final String stale = String.valueOf(now - (PacketSigner.REPLAY_WINDOW_MS + 5000L));
        final String future = String.valueOf(now + (PacketSigner.REPLAY_WINDOW_MS + 5000L));
        assertFalse(signer.verify(stale, signer.sign(stale, "{}"), "{}"));
        assertFalse(signer.verify(future, signer.sign(future, "{}"), "{}"));
    }

    @Test
    void rechazaValoresNulosONoNumericos() {
        final PacketSigner signer = new PacketSigner("k");
        final String now = String.valueOf(System.currentTimeMillis());
        assertFalse(signer.verify(null, "abc", "{}"));
        assertFalse(signer.verify("abc", "abc", "{}"));
        assertFalse(signer.verify(now, null, "{}"));
        assertFalse(signer.verify(now, "abc", null));
    }

    @Test
    void sinPasswordTodaviaFirmaYVerifica() {
        // Sin password la clave deriva de una cadena vacia: firma util frente a
        // corrupcion, pero no frente a atacantes (el plugin lo advierte en el log).
        final PacketSigner signer = new PacketSigner(null);
        final String ts = String.valueOf(System.currentTimeMillis());
        assertTrue(signer.verify(ts, signer.sign(ts, "{\"a\":1}"), "{\"a\":1}"));
        assertNotEquals(signer.sign(ts, "{\"a\":1}"), signer.sign(ts, "{\"a\":2}"));
    }
}