# Enviar códigos de ELECTRONOVA desde Railway con Gmail

El administrador autoriza **una vez** el Gmail de la tienda en su computadora. Los clientes reciben los códigos de registro, recuperación y contacto sin conceder acceso a su Gmail. El servidor usa HTTPS y sólo solicita permiso para enviar correo.

Necesitas Node.js 24, la copia actualizada del repositorio y acceso a la cuenta remitente. Omite las ofertas de prueba con crédito. Si se te pide una tarjeta o activar facturación, detente.

## 1. Crear el cliente de Google

1. En [Google Cloud](https://console.cloud.google.com/projectcreate), crea un proyecto exclusivo para el correo de ELECTRONOVA. Comprueba que el proyecto quede seleccionado arriba.
2. Abre [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) y pulsa **Habilitar**.
3. En [Google Auth Platform](https://console.cloud.google.com/auth/overview), pulsa **Comenzar**. Escribe `ELECTRONOVA`, elige tu correo de soporte y completa el correo de contacto. Para una cuenta personal de Gmail, selecciona **Público externo**.
4. En **Acceso a datos**, añade sólo `https://www.googleapis.com/auth/gmail.send`. Guarda los cambios.
5. En **Público**, si el estado es **Pruebas**, añade el Gmail de la tienda a **Usuarios de prueba**. Para uso continuado, revisa los requisitos de Google y cambia a **En producción** antes de generar la autorización definitiva.
6. En [Clientes](https://console.cloud.google.com/auth/clients), pulsa **Crear cliente**. Elige **Aplicación de escritorio**, escribe `ELECTRONOVA correo` y descarga el JSON al crearlo.

**Importante.** Con público externo en modo **Pruebas**, [Google hace caducar el token de renovación a los 7 días](https://developers.google.com/identity/protocols/oauth2#expiration). Tras pasar a producción, vuelve a autorizar el correo y sustituye el token en Railway. Google puede pedir [verificación del permiso de envío](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) según el uso de la aplicación.

## 2. Autorizar desde tu PC

Abre PowerShell en la carpeta que contiene `backend` y `frontend`. Crea una carpeta privada de tu usuario, fuera del repositorio.

```powershell
$privada = Join-Path $env:LOCALAPPDATA "ElectronovaCorreo"
New-Item -ItemType Directory -Force -Path $privada | Out-Null
explorer.exe $privada
```

Mueve el JSON descargado a esa carpeta y renómbralo `cliente.json`. Verifica que Windows no le haya añadido dos veces la extensión. En la misma terminal, sustituye el correo del ejemplo por la dirección de la tienda.

```powershell
$json = Join-Path $privada "cliente.json"
$correo = "tu-cuenta@gmail.com"
node backend/src/scripts/autorizar-gmail.js "$json" "$correo"
```

Abre el enlace que empieza por `http://127.0.0.1:` en el navegador **de esa misma PC** antes de cinco minutos. Comprueba que Google muestra tu proyecto y el correo de la tienda. Autoriza únicamente el envío. Cierra la pestaña cuando recibas la respuesta y vuelve a PowerShell.

El programa guarda `electronova-railway.env` junto al JSON. Ninguno de los dos archivos debe subirse a GitHub, compartirse por chat ni aparecer en capturas. Si ya existe el archivo de variables, guárdalo con otro nombre en la carpeta privada antes de repetir la autorización.

## 3. Comprobar y cargar las cinco variables

Con las dependencias del proyecto instaladas, comprueba la renovación de acceso sin enviar mensajes.

```powershell
$variables = Join-Path $privada "electronova-railway.env"
node --env-file="$variables" backend/src/scripts/comprobar-correo.js
```

Si aparece **Google renovó el acceso OAuth**, abre el archivo en privado.

```powershell
notepad.exe "$variables"
```

1. En Railway, abre el servicio que ejecuta el servidor de ELECTRONOVA. En **Variables → RAW Editor**, conserva las variables existentes de la base de datos, administrador y sesión.
2. Añade o reemplaza las cinco líneas del archivo. Debe quedar una sola entrada para cada nombre, `EMAIL_TRANSPORT`, `EMAIL_USER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` y `GMAIL_REFRESH_TOKEN`. Para este modo puedes omitir `EMAIL_PASS`. Nunca uses prefijos `VITE_` para estos datos.
3. Guarda los cambios y aplica el despliegue. Cierra el archivo y borra los valores del portapapeles y de su historial si está activado.
4. En la tienda publicada, inicia el registro con un buzón tuyo aún disponible. Confirma que el correo llega desde la cuenta correcta y contiene diez dígitos. Revisa también Spam. La comprobación de OAuth por sí sola no prueba la entrega.

Si aparece **Acceso bloqueado** durante la autorización, revisa el usuario de prueba y el proyecto de Google. Si Google rechaza el remitente al enviar, verifica que `EMAIL_USER` coincida con la cuenta autorizada y que Gmail API esté habilitada en ese proyecto. Si se revoca el acceso, repite el paso 2 y actualiza Railway.

Referencias de [OAuth para escritorio](https://developers.google.com/identity/protocols/oauth2/native-app), [envío con Gmail API](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send) y [variables de Railway](https://docs.railway.com/variables).
