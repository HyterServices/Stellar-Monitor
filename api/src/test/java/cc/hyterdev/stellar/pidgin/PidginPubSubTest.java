package cc.hyterdev.stellar.pidgin;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class PidginPubSubTest {

    @Test
    void separaIdTimestampFirmaYJson() {
        final String json = "{\"name\":\"test\"}";
        assertArrayEquals(new String[]{"454", "1703337600000", "firma123", json},
                PidginPubSub.splitPayload("454;1703337600000;firma123;" + json));
    }

    @Test
    void conservaLosPuntosYComaDentroDelJson() {
        final String[] result = PidginPubSub.splitPayload("459;1703337600000;firma;{\"msg\":\"a;b;c\"}");
        assertArrayEquals(new String[]{"459", "1703337600000", "firma", "{\"msg\":\"a;b;c\"}"}, result);
    }

    @Test
    void rechazaPayloadsInvalidos() {
        assertNull(PidginPubSub.splitPayload(null));
        assertNull(PidginPubSub.splitPayload(""));
        assertNull(PidginPubSub.splitPayload("454"));
        assertNull(PidginPubSub.splitPayload("454;"));
        assertNull(PidginPubSub.splitPayload(";{}"));
        assertNull(PidginPubSub.splitPayload("  ; { }"));
        // Formato antigo sin firmar (1.0.0): solo dos partes, siempre rechazado.
        assertNull(PidginPubSub.splitPayload("454;{\"name\":\"test\"}"));
        // Firma o timestamp vacios.
        assertNull(PidginPubSub.splitPayload("454;1703337600000;;{\"a\":1}"));
        assertNull(PidginPubSub.splitPayload("454;;firma;{\"a\":1}"));
        // JSON vacio.
        assertNull(PidginPubSub.splitPayload("454;1703337600000;firma;"));
    }
}