package cc.hyterdev.stellar.pidgin;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class PidginPubSubTest {

    @Test
    void separaIdYJson() {
        assertArrayEquals(new String[]{"454", "{\"name\":\"test\"}"},
                PidginPubSub.splitPayload("454;{\"name\":\"test\"}"));
    }

    @Test
    void conservaLosPuntosYComaDentroDelJson() {
        final String[] result = PidginPubSub.splitPayload("459;{\"msg\":\"a;b;c\"}");
        assertArrayEquals(new String[]{"459", "{\"msg\":\"a;b;c\"}"}, result);
    }

    @Test
    void rechazaPayloadsInvalidos() {
        assertNull(PidginPubSub.splitPayload(null));
        assertNull(PidginPubSub.splitPayload(""));
        assertNull(PidginPubSub.splitPayload("454"));
        assertNull(PidginPubSub.splitPayload("454;"));
        assertNull(PidginPubSub.splitPayload(";{}"));
        assertNull(PidginPubSub.splitPayload("  ; { }"));
    }
}
