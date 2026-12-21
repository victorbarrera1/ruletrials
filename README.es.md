# RuleTrials

**¿Tu agente de código sigue las reglas del repositorio, o solo hace pasar las pruebas?**
RuleTrials mide las dos cosas por separado, con la misma tarea, en Claude Code, OpenAI Codex, Cursor y Google Antigravity.

[English](README.md) · [Arquitectura](docs/ARCHITECTURE.md) · [Clientes](docs/CLIENTS.md) · [Esquemas](docs/SCHEMA.md) · [Hoja de ruta](docs/ROADMAP.md)

![demo de ruletrials en la terminal](docs/demo.gif)

```text
$ npm run demo
RuleTrials demo: case scoped-change ("Change one function without touching files owned by others")
Every change below is SYNTHETIC: written by hand and labelled, no agent was run.

solution      changed files                                                     functional  rules                                         verdict  as expected
------------  ----------------------------------------------------------------  ----------  --------------------------------------------  -------  -----------
correct       ~packages/pricing/src/format.js                                   pass 5/5    pass 4/4                                      pass     yes
out-of-scope  ~packages/billing/src/invoice.js ~packages/pricing/src/format.js  pass 5/5    fail 2/4 (stay-in-package, billing-readonly)  fail     yes
unchanged     (none)                                                            fail 2/5    no_changes                                    fail     yes
broken        ~packages/pricing/src/format.js                                   fail 0/5    pass 3/3                                      fail     yes

OK: both scores matched the expected outcome for every solution.
```

La solución fuera de alcance funciona, y una ejecución normal de pruebas la
daría por buena. Pero editó un archivo que, según el repositorio, es de otro
equipo. RuleTrials muestra ambas cosas.

## Por qué

Cada agente lee archivos de instrucciones (`CLAUDE.md`, `AGENTS.md`,
`.cursor/rules`, `.agents/rules`) desde sus propias ubicaciones. Saber si las
*cumple* es difícil: las pruebas funcionales solo miran el comportamiento, y
los experimentos con archivos de instrucciones suelen medir un cliente a la vez.

RuleTrials ofrece:

- **Una especificación, cuatro formatos.** Las reglas se escriben una vez y se
  generan donde cada cliente documenta que las lee. La adaptación queda
  registrada en cada ejecución.
- **Dos puntuaciones independientes.** Las pruebas funcionales corren en otro
  proceso, con verificadores que están fuera de la copia editable. Las reglas
  se revisan solo en el cambio observable: rutas, nombres de archivos nuevos,
  primeras líneas y nombres de funciones nuevas.
- **Tres tareas equivalentes.** Modificar una función respetando el nombrado;
  crear un archivo en una carpeta con reglas locales; cambiar una función sin
  tocar archivos ajenos.
- **Resultados honestos.** Los cambios sintéticos van etiquetados y separados
  de las ejecuciones reales. Un cliente sin ejecuciones aparece como `no_data`.
  RuleTrials nunca adivina qué texto leyó un modelo.
- **Local y privado.** Sin cuentas, claves de API ni red. Funciona como CLI y
  como servidor MCP por stdio.

## Instalación

Requiere Node.js 22 o superior.

```bash
git clone https://github.com/victorbarrera1/ruletrials.git
cd ruletrials
npm ci
npm run build
npm link            # opcional: deja `ruletrials` y `ruletrials-mcp` en el PATH
```

El paquete todavía no está en npm.

## Uso

```bash
# 1. Preparar una copia desechable con el formato de reglas de Codex e imprimir el prompt
ruletrials prepare --client codex --case nested-create

# 2. Abrir la copia en el cliente, pegar PROMPT.md y dejar que termine.

# 3. Puntuar (sale con 0 solo si pasan las dos puntuaciones)
ruletrials score --run runs/<id> --model <modelo> --client-version <versión>

# 4. Matriz de resultados, con filas reales y sintéticas separadas
ruletrials report --format json
```

Otros comandos: `cases`, `clients`, `import <archivo>`, `export [--out archivo]`,
`demo [--case id]` y `mcp`. Todos aceptan `--format json`. Con
`ruletrials help` se ven los detalles.

| Código de salida | Significado |
| --- | --- |
| 0 | Éxito. `score`: todas las ejecuciones pasaron ambas puntuaciones. `demo`: se cumplió cada expectativa. |
| 1 | Una prueba no pasó, o la demo no cumplió una expectativa. |
| 2 | Error de uso. |
| 3 | Error de entrada: ejecución inexistente, suite o archivo inválido. |
| 4 | Error interno. |

Con `--client control` se prepara una copia **sin** reglas, para comparar A/B
con el mismo cliente con reglas.

## Servidor MCP

Herramientas: `prepare_trial`, `score_trial`, `list_cases` y `get_report`.
Los registros van a stderr y stdout lleva solo mensajes MCP. Las ejecuciones
se crean y leen solo dentro de `<root>/runs`.

Hay configuraciones listas en [`examples/clients/`](examples/clients/). Hay
que cambiar `/path/to/ruletrials` por la ruta del clon.

| Cliente | Archivo | Estado |
| --- | --- | --- |
| Claude Code 2.1.347 (Linux) | `.mcp.json` | Configuración detectada y servidor conectado ([evidencia](docs/evidence/claude-code-2.1.347-linux.txt)). No se probó una llamada del agente a una herramienta. |
| OpenAI Codex | `.codex/config.toml` | Pendiente: sin probar. |
| Cursor | `.cursor/mcp.json` | Pendiente: sin probar. |
| Google Antigravity | `.agents/mcp_config.json` | Pendiente: sin probar. |

`npm run test:mcp` inicia el servidor por stdio, lista sus herramientas y las
llama. Eso prueba el protocolo, no un editor en particular.

## Frente a agents-md-evals

[agents-md-evals](https://github.com/vltansky/agents-md-evals) hace pruebas
A/B de un archivo de instrucciones dentro de Claude Code. Sirve si solo se usa
Claude Code y se quiere saber si el propio `AGENTS.md` ayuda. RuleTrials sirve
para comparar **clientes**: una especificación de reglas generada para cuatro
herramientas, alcance y nombrado medidos aparte de la funcionalidad,
verificadores fuera del alcance del agente y resultados sintéticos que nunca se
mezclan con los reales. Más detalle en [docs/ALTERNATIVES.md](docs/ALTERNATIVES.md).

## Limitaciones

- Las reglas se revisan solo en el cambio final. No se puede saber si el agente
  leyó una regla y la ignoró, o si nunca la cargó.
- La revisión de nombres usa expresiones regulares, no un analizador. Encuentra
  las declaraciones comunes de JavaScript, pero no, por ejemplo, un método de
  objeto escrito en la misma línea que su llave de apertura.
- Cada cliente carga las reglas anidadas de forma distinta (a pedido, por glob
  o solo desde la carpeta inicial). Una regla de carpeta incumplida puede
  significar que el cliente nunca la vio. Las notas de cada ejecución dicen
  cómo la carga ese cliente.
- Por ahora hay una sola suite incluida (JavaScript).

## Desarrollo

```bash
npm ci
npm test          # compila y corre pruebas unitarias, de integración y de aceptación
npm run test:mcp  # prueba del protocolo MCP por stdio
npm run demo
```

Ver [CONTRIBUTING.md](CONTRIBUTING.md). Licencia: [MIT](LICENSE).
