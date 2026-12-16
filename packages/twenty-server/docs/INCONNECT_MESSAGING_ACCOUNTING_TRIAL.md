# REQ-MSG-001-B · Vía focal para el ensayo físico

## Decisión

La vía reutiliza el aislamiento PostgreSQL 18.7 y Redis de CC-03-META. El
operador autorizó un respaldo consistente de DEV-LOCAL-R1 como baseline del
clon privado y reservó los fixtures sintéticos para las pruebas nuevas. Se
conserva el CLI oficial. El preflight offline verifica la identidad, el
inventario y los deltas de tracking antes de decidir si procede cada paso.
[Antecedente del 14 de diciembre](INCONNECT_DEV_LOCAL_R1_FAST_PLAN.md#resultado-del-ensayo-del-14-de-diciembre)

El baseline típico de 001-A deja un cursor global al final de los Slow de 2.32
o en su segmento de workspace. El Fast nuevo se registra **antes** de esos
Slow. Un `upgrade` directo puede reanudar después del Fast y llegar al paso de
permisos sin haber creado las tablas. `run-instance-commands` puede aplicar el
Fast de 001-B con tracking oficial si el inventario demuestra cero Legacy y
cero Fast adicionales pendientes. Es un recorrido agregado. El CLI no recibe
un nombre individual. Se usa sin `--force` y sin `--include-slow`.

El Fast guarda en la misma transacción el DDL y el intento de instancia más
un intento por workspace provisionado. Después, un `upgrade` nuevo carga esos
cursores como los más recientes. El cursor del Fast está fuera del segmento
de workspace y el lector planifica el segmento entero: primero
`2.32.0_RefreshVoicePermissionFlagsCommand_1795608000001`, después
`2.32.0_RefreshMessagingAccountingFlagsCommand_1797375600001`. Un intento
anterior de Voice permanece en el historial, aunque el cursor más reciente
ya es el Fast. Los Slow completados se recorren y se omiten por tracking.
Invocar el comando de permisos por su nombre con `-w` solo ejecuta su cuerpo
mediante el iterador y carece del tracking de `WorkspaceCommandRunnerService`.
[Runner agregado](../src/database/commands/run-instance-commands.command.ts) ·
[Secuencia oficial](../src/engine/core-modules/upgrade/services/upgrade-sequence-runner.service.ts) ·
[Tracking del Fast](../src/engine/core-modules/upgrade/services/instance-command-runner.service.ts) ·
[Tracking de workspace](../src/engine/core-modules/upgrade/services/workspace-command-runner.service.ts)

Existe una condición de cursor para una única llamada al CLI que podría evitar
la repetición: el cursor global debe permitir visitar el Fast y **cada**
workspace ya debe entrar en esa llamada con cursor de Voice completado. El
runner conserva los cursores de workspace leídos al inicio hasta entrar en el
segmento. Un cursor inicial de aprovisionamiento cuenta para ese segmento y
queda fuera del cursor global. El preflight distingue esa forma del caso
normal. No hay un baseline ficticio acreditado de 001-A con esa procedencia.
El aprovisionamiento oficial toma el cursor de la última instancia registrada;
los Slow interpuestos en la secuencia impiden asumir que un workspace nuevo
quede inicializado en Voice tras el Fast de Meta. Un snapshot con esa forma
requiere revisión de la procedencia antes de considerarlo ejecutable.

### Alcance de un ensayo nuevo solicitado con solo dos comandos

| Evidencia previa | Decisión |
| --- | --- |
| Baseline ficticio con tracking oficial, cursor global anterior al Fast, cursor Voice completado por workspace y plan efectivo limitado a los dos comandos financieros | Evaluar la variante de una sola invocación `node dist/command/command.js upgrade --verbose`. Acreditar la procedencia de los cursores y de cualquier Slow ya completado antes de admitirla. Esta variante carece de un baseline ficticio aceptado. |
| Baseline habitual de 001-A con tracking legítimo | Usar la secuencia oficial en dos invocaciones descrita abajo. Requiere incluir explícitamente el refresh Voice `1795608000001` una vez por workspace aplicable. Con solo los dos comandos, el inventario de esta variante impide el corte. |
| Baseline vacío, procedencia de tracking insuficiente u otros comandos pendientes | Detener el ensayo antes de invocar el runner. El bootstrap desde vacío arrastra los Fast F13C bloqueados. |

La segunda fila es la vía probada. Para un ensayo nuevo debe acreditarse un
baseline ficticio que reproduzca esa secuencia o autorizar específicamente el
uso de un respaldo privado anterior a 001-B como baseline del clon. El
respaldo utilizado en diciembre quedó amparado por la autorización de aquel
ensayo. Los fixtures nuevos son ficticios en ambas variantes. La autorización
del refresh Voice y del caso negativo de `down` en el clon se delimita por
acción. PG0, PG1, Stage C5 y exact-upgrade conservan sus gates.

## Resultado físico inicial del 15 de diciembre de 2026

El operador autorizó **los dos comandos financieros y una sola repetición del
refresh de permisos Voice por workspace de ensayo**. El refresh recalcula
`flatPermissionFlagMaps`, verifica dos definiciones existentes y deja un
intento real en tracking. En el clon autorizado el recorrido de upgrade
abarcó el único workspace restaurado. El segundo workspace sintético se creó
posteriormente con el seeder oficial para las pruebas cruzadas.

| Comprobación | Resultado en el clon |
| --- | --- |
| Origen y aislamiento | PostgreSQL dedicado `55432` verificado contra su identidad en disco, con consultas de solo lectura. Respaldo consistente y restauración verificados en un clúster nuevo, con namespaces privados, solo loopback y puertos `58432` y `58379`. Archivos privados y procesos desechables detenidos al terminar. |
| Fast `1797375600000` | Completado. El CLI informó cero Legacy pendientes y el preflight acreditó cero Slow pendientes. El delta contiene un intento de instancia y uno de workspace. Los Fast F13C históricos ya estaban registrados como completados. |
| Voice `1795608000001` | Un intento nuevo completado en el workspace restaurado. |
| Workspace `1797375600001` | Primer intento registrado como fallido. El comando devolvió `Messaging accounting permission definitions are unavailable`. El runner se detuvo y se conservó su intento. |
| Definiciones y asignaciones | Cero definiciones financieras en el workspace restaurado, dos en el workspace ficticio nuevo, cero asignaciones financieras. Las asignaciones anteriores conservaron su huella durante los comandos de upgrade. |
| DDL y persistencia | Tres tablas, nueve claves foráneas validadas y cuatro índices específicos válidos. Compatibilidad con las consultas SQL productivas comprobada. Con fixtures se verificaron 12 decimales, rechazo de escala excesiva y solapamiento, unicidad concurrente, revisión conservada, commit y rollback. |
| Aislamiento y protección | Las referencias a mensajes y tarifas del otro workspace fueron rechazadas. La proyección con ámbito ajeno devolvió cero mensajes. El `down` original rechazó el ledger poblado dentro de una transacción revertida. |
| Compatibilidad 001-A | 48 receipts y 32 eventos conservaron su huella. La correlación exacta confirmó tres receipts Meta con pricing y se contaron 29 callbacks históricos sin pricing. |

La caché de permisos proyecta las filas existentes de `core.permissionFlag`.
`1797375600001` invalida y recalcula esa caché, pero carece de un paso que
publique las dos definiciones estándar para un workspace instalado. El
aprovisionamiento oficial del workspace sintético sí sincroniza su metadata
estándar y materializó las dos definiciones. La corrección debe publicar solo
esas definiciones por la vía de metadata OSS, de forma idempotente y sin
asignarlas. Una sincronización global puede cambiar otra metadata del
workspace y queda fuera de este ensayo.
[Caché de permisos](../src/engine/metadata-modules/flat-permission-flag/services/workspace-flat-permission-flag-map-cache.service.ts) · [Comando financiero](../src/database/commands/upgrade-version-command/2-32/2-32-workspace-command-1797375600001-refresh-messaging-accounting-flags.command.ts)

Redis privado se inició sin consumidores. Tras `upgrade`, la DB de cola
contenía 17 claves. El conteo por sí solo no identifica trabajo ejecutable.
Antes de considerar un corte operativo queda pendiente verificar la carga
efectiva en colas y acreditar la ausencia de despachos automáticos. El ensayo
no modifica la aceptación de 001-A, los gates históricos ni DEV-LOCAL-R1.
[Gates de Operaciones](INCONNECT_OPERATIONS_AND_UPGRADES.md#execution-boundary)

## Corrección R1

`1797375600001` obtiene las definiciones canónicas del constructor de la
aplicación estándar. Lee la metadata durable de permisos del workspace y
verifica clave, identidad universal, aplicación y definición. Una colisión o
una definición incompatible detiene el comando. La matriz del runner OSS
contiene solo acciones de creación para las dos claves autorizadas que falten.
Los campos que vinculan la definición a Roles quedan vacíos.

El runner publica las filas de metadata en una transacción. El comando vuelve
a leerlas e invalida y reconstruye `flatPermissionFlagMaps`. Antes de devolver
éxito compara sus identidades en caché con las persistidas. Twenty registra
el intento del workspace después de la ejecución. Si el fallo sucede tras
confirmar la transacción, una nueva ejecución valida las filas durables y
repara la caché sin recrearlas. Cualquier reanudación debe cotejar el tracking
efectivo antes de ejecutar el CLI de upgrade.
[Comando R1](../src/database/commands/upgrade-version-command/2-32/2-32-workspace-command-1797375600001-refresh-messaging-accounting-flags.command.ts)

## Reensayo físico R1 del 15 de diciembre de 2026

El reensayo restauró el archivo previo a 001-B con su hash verificado y un
identificador de clúster nuevo. Conservó aparte el clon y el intento fallido
inicial. La captura anterior al Fast coincidió con el baseline archivado y sus
182 entradas Legacy. Cada invocación se cotejó contra su inventario efectivo.

| Comando | Tracking oficial en el clon limpio |
| --- | --- |
| `1797375600000` | `completed`, intento 1 de instancia y de workspace. Cero Legacy pendientes. |
| `1795608000001` | `completed`, intento 3 del workspace restaurado. Un intento nuevo. |
| `1797375600001` | `completed`, intento 1 del workspace restaurado. El runner de metadata ejecutó exactamente dos acciones `create:permissionFlag`. |

- El workspace restaurado y el nuevo workspace del seeder autorizado quedaron
  con dos definiciones financieras cada uno y cero asignaciones financieras.
  Se preservaron las huellas de Roles, sus destinos, asignaciones y demás
  definiciones del workspace existente.
- La invocación de prueba `node dist/command/command.js upgrade:2-32:refresh-messaging-accounting-flags -w <workspace-restaurado>`
  reconstruyó y verificó la caché con las mismas identidades durables. Las
  definiciones, los datos observados y el tracking oficial quedaron iguales.
  La prueba directa sirve para la lógica del comando. La instalación usa
  `upgrade --verbose` para registrar el intento oficial.
- Se conservaron las huellas de 48 receipts y 32 ProviderStatusEvent.
  La regresión focal confirmó las tres tablas, tres columnas `numeric`, nueve
  claves foráneas validadas y cuatro índices específicos válidos. El ledger
  quedó vacío. Se reutilizó la evidencia física inicial de precisión,
  concurrencia, aislamiento y protección del `down`.
- El workspace restaurado del clon tenía cero suscripciones webhook activas
  coincidentes con `metadata.permissionFlag.created`. El Fast y la reejecución
  idempotente dejaron 17 claves de metadata de BullMQ. La publicación de R1
  dejó seis claves adicionales en Redis privado, coherentes con el flujo
  estándar de publicación de metadata hacia la cola de webhooks. Ningún
  consumidor se inició. PostgreSQL y Redis del clon se detuvieron al cierre.

Pasaron 12 pruebas focales de R1, typecheck acotado, Oxlint con tipos,
Prettier y compilación aislada de los dos módulos Nest. El typecheck general
permanece inconcluso. Se conservaron el respaldo, las capturas intermedias y
finales y la evidencia local de las dos ejecuciones. DEV-LOCAL-R1 sigue en
001-A. El reensayo valida R1 en el clon y deja el corte operativo para una
autorización específica.

## Baseline y aislamiento para la ejecución futura

1. Preparar un build de referencia de 001-A previo a las dos registraciones y
   otro de 001-B, con sus artefactos y dependencias fijados en un manifiesto.
   Revisar en ambos el registro de instancia y workspace. Conservar el source
   y los binarios de la referencia antes de cambiar el build. El `dist` y
   las credenciales de DEV-LOCAL-R1 quedan fuera de la preparación.
2. Acreditar un baseline anterior a 001-B con historial verificable. En el
   ensayo autorizado se tomó un respaldo privado de DEV-LOCAL-R1 con
   `pg_dump --format=custom --serializable-deferrable --lock-wait-timeout=3s`
   después de comprobar el identificador del clúster por disco y TCP. Se
   comparó la proyección Legacy del clon con la del ensayo previo de CC-03-META
   y coincidieron las 182 filas. Un bootstrap desde vacío incluye los Fast
   F13C bloqueados y queda fuera de la vía. Separar la restauración del
   aprovisionamiento del workspace sintético de contraste. El seeder oficial
   `workspace:seed:dev --light` se ejecutó solo en el clon después de cotejar
   colisiones de identidades y después de guardar el resultado del upgrade.
3. Abrir un dominio privado por ensayo con el protocolo de red de la copia del
   14 de diciembre. Antes de conectar, conservar evidencias de namespaces de red
   y montaje distintos de los del host, únicamente loopback, sin interfaces ni
   rutas externas, sin montajes de las raíces operativas ni de sus sockets. En
   esa vista, PostgreSQL escucha solo en `127.0.0.1:58432`, sin socket Unix, con
   `PGDATA=/trial/pgdata`. Redis de caché y colas apuntan al Redis privado en
   `127.0.0.1:58379`. Conservar el system identifier obtenido de `pg_controldata`
   antes del arranque y cotejarlo con el de la sesión. Registrar las identidades
   conocidas de PostgreSQL protegido y DEV-LOCAL-R1 como exclusiones, sin
   conectar a esos destinos para obtenerlas durante el ensayo. La identidad
   de prueba usa base `ic_msg_b_<12 hex>` y rol `<base>_owner`.
4. Usar un entorno limpio con credenciales y `APP_SECRET` generados para la
   copia. Montar solo los artefactos requeridos, sin `.env` del checkout ni
   credenciales de Twilio, Meta, correo, storage externo o cuentas reales.
   Fijar `PG_DATABASE_URL` y `REDIS_URL` explícitas para esa vista. Usar
   `IS_BILLING_ENABLED=false`, `IS_FDW_ENABLED=false`, `TELEMETRY_ENABLED=false`,
   `PG_INSTALL_EXTENSIONS=false` y `MARKETPLACE_CATALOG_SYNC_CRON_ENABLED=false`.
   Excluir el registro de cron
   y los arranques que ejecutan migraciones o extensiones. Arrancar únicamente
   PostgreSQL y Redis, y ejecutar los CLI
   de línea de comandos. No se necesita iniciar Nest HTTP, worker ni proxies.
   La frontera de red y montaje, además de la ausencia de credenciales, impide
   que un fixture llegue a rutas de despacho, llamadas o webhooks reales.
5. Restaurar el archivo autorizado a una base nueva con el propietario de la
   copia, revisar la restauración y guardar el hash del archivo más el catálogo
   anterior de 001-A. El rol de restauración debe poder crear los objetos del
   archivo validado. El de captura debe poder leer los catálogos seleccionados,
   `pg_control_system()` y `data_directory`. Cualquier permiso de diagnóstico
   necesario se prepara exclusivamente en el clúster nuevo. El archivo de
   identidad del verificador se prepara desde
   `pg_controldata`, el inventario previo de workspaces y el registro
   Legacy común del build verificado. La lista Legacy esperada procede de un
   manifiesto revisado e independiente, vinculado al build. No debe deducirse
   copiando `legacyNames` del mismo snapshot. El verificador compara la lista
   sin abrir fuentes de migraciones Legacy. Si falta el manifiesto o cualquier
   intento previo, el plan permanece bloqueado. El JSON no sustituye la
   comprobación del aislamiento ni firma una autorización.
   [Roles de diagnóstico de PostgreSQL 18](https://www.postgresql.org/docs/18/predefined-roles.html)

## Comandos y controles

Desde la raíz del checkout, con Node Linux v24.16.0, se puede inventariar la
fuente sin iniciar Nest ni abrir conexiones:

```bash
trial=packages/twenty-server/src/database/scripts/inconnect-messaging-accounting-trial
node node_modules/tsx/dist/cli.mjs --tsconfig packages/twenty-server/tsconfig.json \
  "$trial/cli.ts" inventory
```

El archivo `identity.json` contiene `target` con `systemId`, `database`, `role`,
`address`, `port`, `dataDirectory` y `serverVersion`, además de
`independentFrom`, `expectedWorkspaceIds` y `expectedLegacyNames`. El operador
fija `B_TRIAL_SYSTEM_ID`, `B_TRIAL_DATABASE` y `PGPASSFILE` con pruebas de la
copia. La ruta SQL se monta en `/trial/plan/capture.sql`. En la sesión de
mantenimiento aprobada, comprobar que el destino pertenece al clúster fijado
y que corresponde a una base de ensayo nueva antes de restaurar:

```bash
PGCONNECT_TIMEOUT=3 timeout 120s /usr/lib/postgresql/18/bin/pg_restore \
  --exit-on-error --single-transaction --no-owner --no-privileges \
  -h 127.0.0.1 -p 58432 -U "${B_TRIAL_DATABASE}_owner" -d "$B_TRIAL_DATABASE" \
  /trial/baseline/001a-private.dump
```

Repetir la captura con un archivo nuevo por paso:

```bash
PGCONNECT_TIMEOUT=3 timeout 10s /usr/lib/postgresql/18/bin/psql -XqAtw \
  -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 58432 \
  -U "${B_TRIAL_DATABASE}_owner" -d "$B_TRIAL_DATABASE" \
  -f /trial/plan/capture.sql > /trial/evidence/baseline.json
```

El SQL usa `READ ONLY REPEATABLE READ` y límites de tiempo. Verifica primero
la identidad, luego los receipts y eventos de Messaging y las claves únicas
de conexión y Message que referenciará el Fast. Captura solo identidad,
workspaces, intentos, nombres Legacy y presencia de las tres tablas. El build
debe contener las definiciones nuevas de `twenty-shared` y la caché de
permisos debe apuntar al Redis privado antes de ejecutar el comando de
workspace. Copiar la evidencia
sanitizada al expediente privado e inspeccionarla offline:

```bash
node node_modules/tsx/dist/cli.mjs --tsconfig packages/twenty-server/tsconfig.json \
  "$trial/cli.ts" plan "$evidence/identity.json" "$evidence/baseline.json"
```

`plan` devuelve **3** cuando produce el informe offline y **1** cuando la
evidencia se rechaza. Su salida no es una autorización. Para la variante con el
compañero Voice aprobado y solo tras cotejar Legacy y todos los Fast y Slow
anteriores, los comandos exactos en el directorio del build 001-B son:

```bash
node dist/command/command.js run-instance-commands
# Capturar after-fast.json y verificar el delta antes de la continuación.
node dist/command/command.js upgrade --verbose
# Capturar after-workspace.json y verificar el delta completo.
```

Ambas invocaciones usan el entorno privado fijado. El análisis se repite
añadiendo `after-fast.json` y después `after-workspace.json` al argumento
`plan`. Exige que el primer cambio sea un intento del Fast por instancia y
por workspace, con las tres tablas presentes. Exige que el segundo delta sea
el paso Voice antes del financiero por workspace y que las filas anteriores
sigan iguales. El Workspace Command guarda su propio intento. Su cuerpo verifica las
dos definiciones de permisos en el mapa de caché. Los intentos `failed` o una
pérdida de conexión requieren comprobar catálogo y tracking antes de decidir
una reanudación. No corregir el historial a mano.

Tras el upgrade, comparar catálogo con el DDL y los contratos SQL de 001-B,
porque las tablas contables usan SQL nativo y carecen de entidades TypeORM.
En la copia únicamente, usar un Message ficticio Meta con receipts `SENT`,
`READ` y `DELIVERED` tardío, y un Message histórico sin pricing. Comprobar
FREE en cero, un caso facturable con decimal `0.123456789012`, duplicado
exacto y dos escritores concurrentes, versiones de tarifa solapadas,
referencias con workspace vecino, lectura financiera denegada sin permiso y
reconciliación combinada Twilio sin duplicar el cargo. Comparar antes y
después las asignaciones de roles de los workspaces ficticios. Verificar
commit y rollback con dos sesiones privadas. El caso negativo de `down`
sobre tablas con datos requiere aprobación en la copia para invocar el
cuerpo original en una transacción que se revierte; verificar que siguen
las tres tablas, sus filas y el tracking. Ese caso no es una vía de upgrade.

Para cerrar, conservar evidencia y hash de los respaldos ficticios. Detener
únicamente los dos procesos cuya identidad, directorio, propietario, inicio y
namespace coincidan con el expediente. Confirmar el cierre desde la vista
privada antes de retirar sus datos. Si hay discrepancia, conservar los
recursos y escalar al operador. El verificador no aprovisiona, señala ni
elimina procesos o archivos.

## Instalación posterior en DEV-LOCAL-R1

1. Preparar el build de Nest, CLI y worker de 001-B-R1 con las constantes
   compartidas verificadas. Confirmar identidad del PostgreSQL dedicado
   `127.0.0.1:55432`, inventario real, respaldo de 001-A y restauración
   acreditada. El principal de migración y el principal runtime son distintos.
2. Obtener autorización específica para los dos comandos financieros, el
   refresh Voice `1795608000001` si el inventario reproduce el clon, los
   grants que falten y el corte de Nest y worker. La publicación de
   definiciones funcionales queda dentro del comando financiero. Las
   asignaciones a Roles requieren una decisión independiente.
3. Verificar que no haya llamadas, transferencias ni despachos pendientes que
   puedan activarse al reiniciar. Antes de pausar escritores y consumidores,
   comprobar colas y suscripciones activas que coincidan con la creación de
   `permissionFlag`. El emisor OSS encola `CallWebhookJobsForMetadataJob` al
   publicar metadata. Si hay una suscripción coincidente o trabajo externo
   que pudiera ejecutarse, detener el corte y presentar el efecto al operador.
4. Con los escritores y consumidores requeridos en pausa, ejecutar
   `node dist/command/command.js run-instance-commands` desde el paquete del
   build R1 con solo `1797375600000` pendiente y cero Legacy. Capturar el
   tracking. Verificar la nueva secuencia y ejecutar
   `node dist/command/command.js upgrade --verbose` con los pasos de workspace
   autorizados. Antes de levantar el worker, cotejar la cola con el efecto
   conocido de publicación de metadata y confirmar nuevamente su alcance.
5. Verificar el esquema, las dos definiciones por workspace y el recálculo de
   caché, los intentos completados y cero asignaciones nuevas. Probar salud de
   Nest y worker, lectura de datos preexistentes de 001-A y compatibilidad de
   los receipts, sin iniciar despachos de prueba. Mantener PostgreSQL, Redis,
   los proxies y el Named Tunnel en servicio durante el corte de aplicación.
6. Si se requiere rollback, coordinar Nest y worker hacia el build anterior
   conservando tablas, tracking, definiciones y receipts. El Fast protege el
   `down` si existen datos financieros. La restauración íntegra del respaldo
   es recuperación del entorno y requiere evaluar las escrituras posteriores.

La comprobación de suscripciones debe devolver solo un conteo e incluir el
workspace del comando y las operaciones `metadata.permissionFlag.created`,
`metadata.permissionFlag.*`, `metadata.*.created`, `metadata.*.*` y `*.*` sobre
`core.webhook` con `deletedAt IS NULL`. Revisar el resultado antes del corte y
antes de reactivar el consumidor.

El rol runtime documentado es `twenty_inconnect_dev_local_r1_app`. Verificarlo
en la intervención de instalación y comprobar `SELECT` e `INSERT` efectivos
sobre las tres tablas. Si faltan, estas son las concesiones del esquema de
contabilidad a aprobar y aplicar después del Fast. La identidad `revision`
se genera en el `INSERT`, que devuelve la revisión por `RETURNING`. Verificar
los permisos de lectura y bloqueo de Message y ProviderConnection existentes.

```sql
GRANT SELECT, INSERT ON TABLE
  core."inconnectMessagingCostRate",
  core."inconnectMessagingCostEstimate",
  core."inconnectMessagingFinancialEvidence"
TO :"runtime_role";
```

[Runbook de 001-B](INCONNECT_MESSAGING_COST_ACCOUNTING.md#instalación-y-rollback-preparados)

## Instalación operacional del 15 de diciembre de 2026

001-B + R1 quedó activo en DEV-LOCAL-R1. Antes del corte se acreditó la
identidad del PostgreSQL dedicado `127.0.0.1:55432`. El respaldo nuevo y
privado se restauró en un clúster aislado y la captura restaurada coincidió con
el baseline previo a 001-B y sus 182 entradas Legacy. Se conservaron los
artefactos de 001-A y sus hashes antes de instalar los 21 archivos de servidor
y los tres archivos de constantes compartidas verificados en R1.

| Paso | Evidencia operacional |
| --- | --- |
| `1797375600000` | `completed`, intento 1 de instancia y de workspace. Único Fast pendiente y cero Legacy. |
| `1795608000001` | `completed`, intento 3 de workspace. Un intento nuevo durante este corte. |
| `1797375600001` | `completed`, intento 1 de workspace. Dos definiciones financieras durables y refresco de caché. |
| PostgreSQL runtime | Al rol `twenty_inconnect_dev_local_r1_app` le faltaban `SELECT` e `INSERT` en las tres tablas. Se concedieron y verificaron solo esos privilegios. Tres tablas, nueve claves foráneas y cuatro índices verificados. |
| Permisos y datos | Cero asignaciones financieras. Roles, sus asignaciones, otras definiciones, 49 receipts y 33 ProviderStatusEvent conservaron su huella. |
| Servicios | Nest, worker de `webhook-queue` y frontend verificados. Solo se reactivaron Nest y worker. PostgreSQL, Redis, proxies y `twenty-dev` conservaron sus procesos. |

El control inicial de reactivación se detuvo al encontrar un job prioritario.
El diagnóstico de solo lectura comprobó que era el único job, el evento
interno esperado `CallWebhookJobsForMetadataJob` con las dos definiciones,
y que carecía de suscripciones webhook coincidentes. Los conteos de efectos
externos seguían en cero. Se reanudó el mismo corte sin repetir los comandos
ni alterar el job. El worker lo procesó antes de reabrir Nest. Los conteos
finales de trabajo ejecutable de la cola quedaron en cero.

La referencia de 001-A de las 16:15:04 permaneció en `READ` con tres receipts
de pricing correlacionados. El cálculo puro de la build activa produjo cero
en memoria para el componente directo de Meta y no creó una estimación ni una
conciliación. El servicio `refreshEstimates` es una operación interna bajo
demanda sin invocador operativo en esta fase. El corte no realizó envíos ni
llamadas de prueba.

El rollback de código queda disponible con los artefactos previos verificados.
Su procedimiento conserva tablas, definiciones, tracking y evidencia. El
respaldo restaurado acredita la recuperación del baseline de 001-A. Los
archivos de datos quedan privados en el expediente local. El resumen
sanitizado vincula la instalación con sus verificaciones de build, tracking,
grants y salud. La instalación no inicia 001-C ni CC-04.

## Verificación de esta preparación

Se ejecutaron el inventario de fuente y cinco pruebas offline del verificador.
Pasaron el typecheck acotado, Oxlint con tipos, Prettier y los controles de
documentación. En el ensayo físico, se conservaron el respaldo, las capturas
de solo lectura, los intentos previos al arranque efectivo y la evidencia
del resultado. Los archivos con datos o identificadores están en directorios
privados locales. Las pruebas del clon se limitaron al alcance descrito.
