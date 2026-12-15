# Entrega · RuleTrials 0.1.0

Autor y dueño: victorbarrera1. Fecha: 2026-12-15.

## Estado

Listo para publicar, sin publicar. El repositorio git es solo local, con
`main`, `develop`, ramas `feature/*`, `release/0.1.0` y el tag local `v0.1.0`.
No se creó repositorio en GitHub, no se subió nada y no se publicó en npm.

## Qué es

Evaluador reproducible que mide por separado si el cambio de un agente de
código **funciona** y si **respeta las reglas observables** del repositorio,
en Claude Code, OpenAI Codex, Cursor y Google Antigravity.

## Comandos

```bash
npm ci
npm run build
npm test            # 53 pruebas
npm run demo        # sale con 0 solo si las 4 soluciones puntúan como se espera
npm run test:mcp    # inicializa el servidor, lista herramientas y las llama

node dist/src/cli.js prepare --client codex --case nested-create
node dist/src/cli.js score --run runs/demo
node dist/src/cli.js report --format json
```

## Versiones usadas

Node.js 22.23.5, npm 10.9.9, TypeScript 7.0.2, zod 4.6.7,
@modelcontextprotocol/sdk 1.32.2, picomatch 4.0.7, diff 9.0.0. Linux 6.18.
Sin dependencias de pago.

## Resultados (copia limpia descomprimida del ZIP)

| Comando | Resultado |
| --- | --- |
| `npm ci` | 0 vulnerabilidades |
| `npm run build` | sin errores |
| `npm test` | 53 de 53 pasan, 8 grupos, 0 fallas |
| `npm run demo` | salida 0; correcta pass/pass, fuera de alcance pass/fail, sin cambios fail/no_changes, rota fail/pass |
| `npm run test:mcp` | 8 de 8 verificaciones |

Criterios de aceptación cubiertos por pruebas (`test/acceptance.test.ts`):
una copia intacta no pasa en ninguno de los 3 casos; una solución funcional
que edita un archivo prohibido pasa funcionalidad y falla alcance; un cambio
que cumple las reglas con código roto falla funcionalidad; un cliente sin
ejecuciones muestra `no_data`; la herramienta no infiere qué texto leyó el
modelo.

## Evidencia

- Salida de la demo y de `score`: copiada tal cual en `README.md`.
- Claude Code: `docs/evidence/claude-code-2.1.347-linux.txt`.
- Pruebas: `test/` y `test-mcp/mcp-smoke.ts`.

## Compatibilidad por cliente

| Cliente | Estado | Detalle |
| --- | --- | --- |
| Claude Code 2.1.347, Linux | Verificado en parte | Detecta `.mcp.json` y conecta el servidor. No se probó que el agente llame una herramienta, porque eso requiere usar el modelo. |
| OpenAI Codex | Pendiente | No instalado en el entorno de prueba. Configuración según su documentación. |
| Cursor | Pendiente | No instalado. Configuración según su documentación. |
| Google Antigravity | Pendiente | No instalado. Configuración según su documentación. |

Ningún cliente tiene ejecuciones reales de un agente todavía; todos aparecen
como `no_data` en el informe.

## Limitaciones

- Las reglas se juzgan solo por el cambio final; no se sabe si el agente leyó
  la regla.
- El chequeo de nombres usa expresiones regulares, no un analizador.
- Cada cliente carga las reglas de carpeta de forma distinta; una falla puede
  significar que nunca la vio.
- Una sola suite incluida, en JavaScript.
- AgentContextMap no se pudo leer durante la investigación; no se compara.

## Próxima tarea pendiente

Hacer ejecuciones reales con cada cliente (con cuenta propia) y registrar la
evidencia en `docs/evidence/`, partiendo por confirmar MCP en Codex, Cursor y
Antigravity.

## Descripción corta para GitHub

Score coding agents twice on the same task: does the change work, and did it
follow the repo's rules? One rule spec rendered for Claude Code, Codex, Cursor
and Antigravity. Local CLI and MCP server.

Temas: ver `docs/GITHUB.md`.

## Guion de demo de 20 segundos

Ver `docs/DEMO.md`: título, `npm run demo`, resaltar la fila fuera de alcance
(funciona pero rompe una regla), luego sin cambios y rota, y cerrar con
`ruletrials report` mostrando `no_data` por cliente.

## Primera tarea para contribuidores

Agregar el tipo de chequeo `max-files-changed` (falla si un cambio toca más de
`n` archivos), con prueba y entrada en `docs/SCHEMA.md`.

## Licencia propuesta

MIT, a nombre de victorbarrera1.
