# Etiquetas de HyterServices/Stellar-Monitor

Este repositorio usa un vocabulario controlado de **25 etiquetas**: 21 de clasificación y 4 de estado. La definición canónica (nombre, color, descripción y tipo) está en [`.github/labels.json`](labels.json) y la lógica de validación en [`.github/scripts/labels-config.mjs`](scripts/labels-config.mjs).

## Reglas

1. **Cada Pull Request debe tener al menos una etiqueta de clasificación válida.** Las etiquetas de estado **no cuentan** como clasificación.
2. **Los colaboradores externos no pueden asignar etiquetas** en un repositorio del que no son colaboradores. Durante el triage, un mantenedor aplica las etiquetas. El bot puede **sugerir** etiquetas según las rutas modificadas, pero nunca las aplica automáticamente ni decide por el mantenedor.
3. **Coherencia:** el PR debe tener etiquetas coherentes con su contenido y con los archivos modificados. El Review Bot revisa la coherencia; el Label Gate comprueba la validez formal.
4. **Etiquetas contradictorias:** si un PR combina etiquetas contradictorias, el Label Gate **falla** y se requiere revisión humana para corregirlas. La lista de pares contradictorios está en `labels-config.mjs` (`CONFLICTING_PAIRS`).
5. **`approved` no sustituye la aprobación humana:** la etiqueta `approved` solo es válida si existe al menos una revisión humana `APPROVED` de otra persona (distinta del autor y de bots) y ninguna revisión humana vigente solicitando cambios. Nunca se aplica automáticamente y no autoriza el merge por sí sola.
6. **Estados:** las etiquetas de estado las gestionan los mantenedores. No se permite `approved` junto con `blocked`, `needs-changes` o `needs-review`; ni `needs-review` junto con `needs-changes` o `blocked`.
7. **Vocabulario cerrado:** las etiquetas que no estén en la lista (por ejemplo las etiquetas por defecto de GitHub que no forman parte del vocabulario) no cuentan como clasificación. El workflow `Labels · Sync` permite sincronizar las 25 etiquetas y, opcionalmente, eliminar las que no pertenezcan al vocabulario.

## Etiquetas de clasificación (21)

| Etiqueta | Cuándo usarla |
|---|---|
| `feature` | Nueva funcionalidad o capacidad (nuevo comando, paquete, integración, etc.). |
| `enhancement` | Mejora de una funcionalidad existente sin crear una capacidad nueva. |
| `improvement` | Mejora general de calidad, usabilidad, mensajes o mantenimiento. |
| `bug` | Error confirmado o reportado que requiere corrección. |
| `bug-fixed` | Corrección de un error reportado (puede acompañar a `bug` si el mantenedor quiere marcar ambos). |
| `fix` | Corrección puntual de código o configuración que no es un bug de comportamiento mayor. |
| `hotfix` | Corrección urgente destinada a `main` (por ejemplo, incidente en producción). |
| `security` | Cambios relacionados con seguridad o endurecimiento (sin vulnerabilidad concreta). |
| `vulnerability` | Vulnerabilidad conocida o dependencia afectada por un aviso de seguridad. |
| `performance` | Mejora de rendimiento (TPS, tiempos de respuesta, uso de CPU/memoria). |
| `optimization` | Optimización de recursos, procesos o código sin cambio funcional esperado. |
| `refactor` | Reestructuración del código sin cambio funcional esperado. |
| `code-quality` | Calidad, estilo, limpieza, tipado, manejo de errores o mantenibilidad. |
| `dependencies` | Cambios en dependencias (Maven, GitHub Actions, etc.). |
| `documentation` | Documentación, guías, README, comentarios o plantillas. |
| `tests` | Pruebas automatizadas o fixtures de prueba. |
| `build` | Sistema de compilación, empaquetado, POM, artefactos o JAR de `lib/`. |
| `ci/cd` | Integración continua, workflows de GitHub Actions o automatización. |
| `breaking-change` | Cambio incompatible con versiones anteriores (requiere nota en el changelog y, si aplica, incremento de MAJOR). |
| `duplicate` | Duplicado de otro issue o PR. No debe combinarse con otras etiquetas de clasificación funcional. |
| `invalid` | No es válido o no cumple el alcance del proyecto. No debe combinarse con etiquetas funcionales. |

## Etiquetas de estado (4)

| Etiqueta | Significado |
|---|---|
| `needs-review` | Pendiente de revisión por un mantenedor. |
| `needs-changes` | El mantenedor (o el bot, como recomendación) solicita cambios antes de integrar. |
| `blocked` | Bloqueado por una dependencia, incidencia externa o problema de seguridad. |
| `approved` | Aprobado por un mantenedor humano. Requiere al menos una revisión humana `APPROVED` vigente y no sustituye la revisión ni el merge. |

## Pares contradictorios (resumen)

El Label Gate falla si el PR contiene simultáneamente:

- Familia de error/corrección (`bug`, `bug-fixed`, `fix`, `hotfix`) o `refactor` junto con `feature` o `enhancement`.
- `duplicate` junto con cualquier otra etiqueta de clasificación (incluida `invalid`).
- `invalid` junto con cualquier etiqueta de clasificación funcional.
- Estados entre sí: `approved` + `blocked`, `approved` + `needs-changes`, `approved` + `needs-review`, `needs-review` + `needs-changes`, `needs-review` + `blocked`.

> Nota: `bug` + `bug-fixed`, `security` + `feature`, `breaking-change` + `feature`, `dependencies` + `ci/cd` y combinaciones similares **no** se consideran contradictorias; describen dimensiones distintas del mismo cambio.

## Sugerencias automáticas por rutas

El Review Bot sugiere etiquetas de clasificación según los archivos modificados (solo como ayuda, nunca las aplica):

- Solo documentación (`*.md`, `docs/`, plantillas) → `documentation`.
- Solo pruebas (`src/test/`) → `tests`.
- Solo POM/dependencias → `dependencies`.
- Solo workflows/Dependabot → `ci/cd`.
- Cualquier cambio en `src/main/java` → `code-quality` (además de la etiqueta funcional que corresponda).
- Cambios en `api/lib/`, `proxy/lib/` o `spigot/lib/` → `build` (además, el Review Bot bloquea binarios en PRs externos).

## Flujo recomendado de triage

1. El PR se abre sin etiquetas (un colaborador externo no puede etiquetar). El Label Gate falla con un mensaje explicativo y el Review Bot publica su análisis y sugerencias.
2. Un mantenedor revisa el contenido y aplica la etiqueta de clasificación adecuada (y `needs-review` si está pendiente).
3. Si el bot detecta incoherencias o hay una combinación contradictoria, un mantenedor corrige las etiquetas antes de continuar.
4. Cuando el mantenedor aprueba la revisión, puede aplicar `approved`; el Label Gate verifica que exista la revisión humana aprobada.
5. Tras el merge (squash), las etiquetas de estado pueden retirarse o dejarse como registro; `needs-changes` o `blocked` deben retirarse cuando dejen de aplicar.
