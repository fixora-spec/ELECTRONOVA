# Boletas de pedido por WhatsApp

**Crear boleta** prepara el PDF con los productos, las cantidades y los importes del pedido. La vista previa inicia la descarga de una copia. El botón **Hablar por WhatsApp** abre el chat de pedidos de ELECTRONOVA, donde el cliente puede adjuntar el PDF como documento. El botón **Descargar PDF** del visor también permite guardarlo de nuevo. Los pedidos anteriores conservan su código y sus datos originales.

## Consultar y verificar una boleta

Desde que el cliente pulsa **Crear boleta**, el sistema guarda el PDF original con el pedido en MongoDB. Se puede abrir sin contraseña e imprimir. En Acrobat los permisos bloquean la edición de texto, las anotaciones, los formularios y los cambios de páginas.

En **Panel de Administración → Verificar boleta**, selecciona uno de los últimos 12 pedidos o escribe su código. Pulsa **Consultar original** para ver el total registrado y abrir o descargar la boleta antes de que llegue por WhatsApp. Si ya tienes el archivo del cliente, selecciónalo y pulsa **Comparar con el original**. La comparación se realiza en tu navegador. Cuando el archivo coincide, sus bytes son los mismos que archivó ELECTRONOVA. Si difiere, consulta el original para comprobar los importes.

Al descargar por primera vez una boleta anterior a esta actualización, el sistema prepara su copia protegida. Si MongoDB ya guardaba el PDF anterior, también conserva su huella para reconocer esa versión exacta. Las copias que el cliente ya tenía en su dispositivo conservan sus permisos originales.

## Enviar el archivo automáticamente al WhatsApp de la tienda

1. En WhatsApp Business Platform, registra un número emisor para Cloud API. El destinatario de los pedidos es **+51 914 068 562**. Usa un emisor distinto del número receptor y un token con permiso `whatsapp_business_messaging`. Verifica que el receptor haya autorizado los avisos y, si usas el emisor de prueba de Meta, que el número de la tienda esté registrado entre sus destinatarios de prueba.
2. En WhatsApp Manager, crea la plantilla `electronova_boleta_documento` en español. Selecciona el encabezado **Documento**, carga un PDF de muestra y escribe un cuerpo fijo sin variables. Un ejemplo de cuerpo es «Boleta de pedido adjunta.» Solicita la aprobación de Meta. Los productos y los importes aparecen en el PDF.
3. Configura el backend con los valores de tu cuenta. En `backend/.env` o en el entorno privado de tu servidor, añade:

   ```dotenv
   WHATSAPP_ACCESS_TOKEN=<token del emisor>
   WHATSAPP_PHONE_NUMBER_ID=<ID del número emisor en Meta>
   WHATSAPP_TEMPLATE_DOCUMENT_NAME=electronova_boleta_documento
   WHATSAPP_TEMPLATE_LANGUAGE=es
   WHATSAPP_NUMERO_PEDIDOS=51914068562
   ```

   Usa el identificador de idioma exacto de la plantilla aprobada. Si ya utilizabas la plantilla anterior con cuatro variables, cambia `WHATSAPP_TEMPLATE_DOCUMENT_NAME` al nombre de la nueva plantilla aprobada y reinicia el backend. Conserva el token solo en el servidor.
4. Reinicia el proyecto, entra al carrito y pulsa **Crear boleta**. Revisa el PDF y pulsa **Enviar PDF a la empresa**. El servidor sube los mismos bytes del PDF revisado a Meta y envía el documento al número de la tienda. El archivo se identifica como `Boleta-ELECTRONOVA-<codigo>.pdf`. El envío también funciona con la tienda en `localhost` si el backend puede conectarse a Meta por Internet.

Al confirmar, el navegador inicia la descarga de la copia del cliente y el servidor envía el archivo guardado para ese pedido. La tienda recibe el PDF en la conversación de WhatsApp con el número emisor registrado. En la pantalla del comprador, el estado **WhatsApp aceptó el documento PDF** indica que Meta recibió la solicitud. La entrega al dispositivo ocurre después.

Si Meta rechaza el documento, el comprador conserva el carrito y puede reintentar con la misma boleta. Si la respuesta del proveedor es incierta, el pedido queda pendiente para evitar que se envíe dos veces.

## Probar la tienda en Windows

Con MongoDB en ejecución, abre PowerShell en la raíz del proyecto y ejecuta:

```powershell
npm.cmd install
npm.cmd run admin:local
npm.cmd run dev
```

Abre la dirección local que imprima Vite, entra en **Iniciar sesión** y usa el correo y la contraseña de las variables `ADMIN_TEST_EMAIL` y `ADMIN_TEST_PASS` del archivo `backend/.env`. El comando prepara esa cuenta en MongoDB local y conserva las colecciones existentes.

El paquete de pruebas incluye los tres archivos de configuración originales: `.env`, `backend/.env` y `frontend/.env`. Git los ignora. Para publicar la web, usa las variables privadas del proveedor para el backend y las URL públicas reales de la tienda y la API en `FRONTEND_URL` y `VITE_API_URL`. La dirección del chat está disponible aunque la tienda no utilice el envío de documentos mediante Cloud API.

## Números de atención

El proyecto incluye **+51 914 068 562** para consultas y pedidos en `frontend/src/config/whatsapp.publico.json`. Para cambiar el destino de los pedidos, configura `WHATSAPP_NUMERO_PEDIDOS` en el backend. El botón flotante de consultas usa `WHATSAPP_NUMERO_CONSULTAS`. Escribe el código de país y el número con solo dígitos.

[Documentos en plantillas de WhatsApp Business Platform](https://www.postman.com/meta/whatsapp-business-platform/request/2qbotrb/send-message-template-media)
