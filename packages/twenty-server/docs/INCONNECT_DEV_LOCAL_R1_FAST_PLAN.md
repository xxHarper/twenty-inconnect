# DEV-LOCAL-R1 · Preparación offline de un Fast seleccionado

## CC-03-META al 14 de diciembre de 2026

El Fast `2.32.0_AddInconnectMessagingMetaFastInstanceCommand_1797274800000`
se aplicó con el CLI oficial en una copia restaurada. La instalación del
esquema y del backend en DEV-LOCAL-R1 activo sigue pendiente. La vía del
[ejecutor exacto](INCONNECT_EXACT_INSTANCE_COMMAND_RUNNER.md#execution-is-disabled)
permanece bloqueada.

El respaldo previo de DEV-LOCAL-R1 registra dos filas completadas para
el Fast de CC-03, ninguna fila para el Fast Meta, y la ausencia de la tabla
de aplicaciones Meta y de `metaAppId` en la comprobación de catálogo.
La revisión offline del tracking archivado encontró cero comandos de
instancia anteriores pendientes en el registro activo y no encontró
migraciones legacy comunes esperadas que faltaran. Identificó un workspace
provisionado sin un último intento completado de
`2.31.0_TrimMessageCampaignRecordPageCommand_1786456707000`, el cursor que
comprueba el CLI de instancia con `areAllWorkspacesAtCommand`. El informe
offline conserva la ausencia literal del intento. El CLI corregido también
considera el cursor oficial de aprovisionamiento.

Coincidieron los SHA-256 de las 49 fuentes y los 98 artefactos del build
privado anterior. La comprobación verifica los archivos preparados y el
HEAD del expediente. El dump conserva el SHA-256 registrado y su readback
previo fue correcto. El ensayo acreditó la restauración independiente de
ese archivo. La vigencia de la copia de seguridad para una instalación
posterior se comprueba durante su propia ventana de mantenimiento.

## Comprobación local reutilizable

El verificador de esta ejecución quedó en el expediente privado porque
fija la identidad del clúster y las rutas del checkout local. Desde ese
checkout, con el Node Linux del repositorio, usar
`DEV_LOCAL_FAST_EVIDENCE_DIR` con la ruta privada del expediente:

```bash
node node_modules/tsx/dist/cli.mjs \
  --tsconfig packages/twenty-server/tsconfig.json \
  packages/twenty-server/src/database/scripts/inconnect-dev-local-fast-plan/cli.ts \
  2.32.0_AddInconnectMessagingMetaFastInstanceCommand_1797274800000 \
  "$DEV_LOCAL_FAST_EVIDENCE_DIR"
```

El preparador exige el nombre canónico y el perfil versionado, la rama y el
HEAD del expediente, las dos identidades registradas del PostgreSQL dedicado
y los hashes de respaldo, fuentes y build. Reutiliza la lectura estática del
registro de Twenty y el orden por versión y tipo de instancia. Examina
solamente el tracking de instancia y workspace, los workspaces provisionados
y el tracking legacy común. Un intento previo del candidato, un prerrequisito
pendiente, tracking divergente o la falta del cursor previo se reflejan en el
resultado. La lectura usa `pg_restore --file=-` sobre un descriptor abierto
del archivo y proyecta columnas de los bloques COPY como datos.
[Salida de archivo de pg_restore](https://www.postgresql.org/docs/18/app-pgrestore.html)

El código de salida `3` entrega el informe JSON con el bloqueo operativo y
los hallazgos del expediente. El código `1` indica entrada o evidencia
inválida. La preparación carece de modo de escritura. No carga Nest,
TypeORM, Redis ni implementaciones de Fast. No ejecuta el texto de
`pg_restore`, no inicia una restauración y no actualiza tracking. El reporte
es evidencia offline y no otorga permiso para ejecutar.

Para un Fast futuro, revisar su nombre registrado, añadir un perfil con el
archivo previsto, el prerrequisito y las señales de catálogo específicas, y
generar el expediente con la evidencia de identidad, respaldo y compilación.
La validación del nombre, orden, tracking y artefactos se reutiliza. La
inclusión en el registro de preparación carece de efecto sobre la autorización
física de ese comando.

## Ensayo del upgrade oficial en una copia independiente

### Cursor 2.31 del workspace provisionado

El bootstrap del 18 de noviembre ejecutó comandos de instancia antes de
crear el workspace. El primer cursor de ese workspace en el respaldo es
`2.32.0_BackfillInconnectMessagingWebhookProjectionSlowInstanceCommand_1789040000001`,
con `isInitial=true`. El aprovisionamiento parte del último comando de
instancia e inicializa la metadata estándar de la versión instalada. Por
eso ese recorrido carece del intento individual que el CLI de instancia
exige para el último comando 2.31. [Checkpoint del bootstrap](INCONNECT_PROJECT_STATUS.md#checkpoint-del-18-de-noviembre-de-2026)

El comando 2.31 actúa solo sobre los widgets estándar de la pestaña Home
de Message Campaign. Elimina `Details` y `List` si existen y actualiza la
visibilidad de `Fields` y `Recipients` cuando su expresión difiere de
`noneEquals(selectedRecords, "status", "DRAFT")`. En el respaldo del 14
de diciembre los dos primeros están ausentes, y los otros dos tienen esa
expresión y conservan sus timestamps originales de aprovisionamiento. El
comando sería un no-op contra ese snapshot. La brecha es de tracking y el
respaldo no certifica el estado actual del workspace. [Comando 2.31](../src/database/commands/upgrade-version-command/2-31/2-31-workspace-command-1786456707000-trim-message-campaign-record-page.command.ts)

### Comportamiento de los CLI oficiales

- `upgrade:2-31:trim-message-campaign-record-page -w <workspace>` llama
  al comando mediante el iterador, sin pasar por el servicio que registra
  el resultado del upgrade. Puede cambiar el layout si éste difiere del
  respaldo y no reconcilia el cursor. El tracking oficial del comando se
  registra cuando `WorkspaceCommandRunnerService` lo ejecuta en el
  segmento 2.31 de `upgrade`.
- Antes de la corrección, `run-instance-commands` fallaba por el intento
  2.31 ausente, incluso después del upgrade. La corrección aplica el orden
  del registro para aceptar, cuando falta ese intento, un único cursor
  inicial posterior y completado. El último intento explícito del comando
  requerido, si existe, conserva prioridad y debe estar completado. Un
  cursor posterior que carece de procedencia de aprovisionamiento tampoco
  habilita la operación.
- `upgrade` se reanuda después de CC-03 `1796842800000`, el último intento
  de instancia y de workspace completado en el respaldo. No vuelve al
  segmento 2.31. Sin filtros, el recorrido previsto es Meta Fast, seis
  Slow 2.32 omitidos por tracking de instancia completado y un Workspace
  Command 2.32 que se ejecutaría de nuevo. El filtro `-w` se detiene antes
  del Fast. `--dry-run` no es una comprobación segura en este HEAD, porque
  el runner no lo aplica a los pasos de instancia.

El único comando adicional que se ejecutaría en el recorrido general es
`2.32.0_RefreshVoicePermissionFlagsCommand_1795608000001`. Usa el workspace
provisionado, el esquema de Voice V1.4 ya instalado y Redis dedicado.
Invalida y recalcula `flatPermissionFlagMaps`, valida
`DIAL_INCONNECT_VOICE` y `READ_UNLINKED_INCONNECT_VOICE_HISTORY` y registra
un nuevo intento. No cambia líneas ni realiza llamadas. El comando tiene
un intento completado del 25 de noviembre, pero el runner determina el
tramo pendiente a partir del cursor de CC-03, que está fuera del segmento
2.32 de workspace. El comando Voice estaba autorizado en la copia. El
intento generado corresponde a esa ejecución y el historial del comando
2.31 sigue vacío.

### Resultado del ensayo del 14 de diciembre

El clúster PostgreSQL 18.7 de la copia usó el puerto `58432`, el
directorio `/trial/pgdata` dentro del entorno aislado. Se comprobó que
el identificador del clúster difería del origen. Ambos identificadores
quedan en el expediente privado. El
respaldo restauró 148 tablas, un workspace activo y 189 filas de tracking,
con cero índices de usuario inválidos. Redis temporal escuchó en `58379`.
La red privada tuvo solo loopback. PostgreSQL y Redis se detuvieron al
cerrar el ensayo.

El primer `upgrade` instaló el esquema Meta y completó el refresh Voice.
La repetición dejó intacto el tracking. El CLI de instancia original aún
rechazó el cursor 2.31. Con el CLI corregido, otro recorrido desde el
respaldo produjo el mismo cambio de tracking, conservó los datos
comparados de 49 tablas y publicó ambos permisos de Voice en Redis, sin
claves de jobs. La repetición de `upgrade` y la comprobación posterior de
`run-instance-commands` terminaron sin cambios de datos ni nuevos intentos.

### Preparar la instalación en DEV-LOCAL-R1 activo

1. Obtener autorización para la ventana y la secuencia efectiva de este
   entorno. Incluir el Fast Meta, la actualización de caché Voice y los
   permisos mínimos de runtime de la nueva tabla. Identificar los destinos
   PostgreSQL y Redis dedicados. Pausar escritores y consumidores y
   comprobar la ausencia de trabajo externo pendiente.
2. Tomar un respaldo verificable del estado vigente con los escritores
   detenidos. Comparar el catálogo y el tracking con lo ensayado. El último
   Fast debe ser CC-03, Meta debe estar ausente, el cursor inicial posterior
   debe seguir acreditado y los seis Slow deben estar completados. Si el
   orden o los cambios efectivos difieren, revisar el nuevo alcance antes
   de ejecutar.
3. Preparar un build privado con los artefactos Meta verificados y la
   corrección del cursor. Ejecutar el CLI de ese build con
   `node dist/command/command.js upgrade --verbose` desde la raíz del
   paquete y con la configuración dedicada explícita. Mantener desactivadas
   las migraciones al arrancar, cron y consumidores. El ensayo empleó el
   CLI general, sin filtro de workspace, sin `--force` y sin `--dry-run`.
4. Verificar dos registros completados del Fast, uno de instancia y uno
   del workspace. Confirmar que el único otro intento es el de Voice, que
   sus dos permisos están en la caché y que no se registró ningún intento
   2.31. Revisar el catálogo, los datos previos y los grants de runtime
   antes de instalar el backend. La copia conservó el ACL del respaldo y
   el Fast no concedió `SELECT`, `INSERT` ni `UPDATE` al principal de
   aplicación sobre la nueva tabla. Los privilegios exactos están en el
   [contrato CC-03-META](INCONNECT_COMMUNICATION_CHANNELS_CC_03_META.md#fast-instance-command).
5. Desplegar el build dentro de la ventana autorizada, reiniciar solo los
   servicios dedicados necesarios y comprobar salud y formulario. Mantener
   Voice en `channels` y Messaging en `legacy`. La configuración del primer
   remitente continúa en el [procedimiento del operador](INCONNECT_COMMUNICATION_CHANNELS_CC_03_META.md#referencia-de-instalación-inicial).

Si la confirmación del resultado se pierde, volver a comprobar el tracking
y el catálogo antes de repetir. Conservar la instancia activa y verificar
la recuperación en un destino independiente. PG0/PG1, Stage C5 y PHYS-A0
conservan sus gates vigentes.

### Aprovisionar el privilegio de runtime después del Fast

En la sesión administrativa del PostgreSQL dedicado, comprobar el catálogo
y derivar `runtime_role` del usuario de `PG_DATABASE_URL` de `app.env` sin
imprimir la URL. En DEV-LOCAL-R1 el principal es
`twenty_inconnect_dev_local_r1_app`. Ejecutar estas sentencias después de
confirmar el Fast y con autorización para ese entorno.

```sql
GRANT SELECT, INSERT ON TABLE core."inconnectMessagingMetaApplication"
  TO :"runtime_role";
GRANT UPDATE ("encryptedCredentials", "graphVersion", "revision")
  ON TABLE core."inconnectMessagingMetaApplication" TO :"runtime_role";
```

`runtime_role` es una variable de `psql` que se usa como identificador entre
comillas. Verificar `SELECT` e `INSERT` a nivel de tabla y `UPDATE` solo
para esas tres columnas con `has_table_privilege` y `has_column_privilege`.
Comprobar que el rol carece de `DELETE`, `TRUNCATE`, `UPDATE` de tabla y
capacidad de conceder privilegios sobre el objeto. El propietario
administrativo y los permisos de ProviderConnection se conservan.
