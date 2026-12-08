# Velitas a distancia 🕯️

Una página para encender velitas virtuales junto a otras personas, cada quien desde su casa.

**En línea:** https://sirtechrepair.github.io/velitas/

Hecha con cariño: **Desarrollado por Sneider Rojas · 2026**.

## Cómo se usa

1. Abre el enlace de la página. Se crea automáticamente una sala con un nombre como `luna-482`.
2. Pulsa **“Encender una velita”**, escribe tu nombre y, si quieres, una intención.
3. Pulsa **“Invitar”** y comparte el enlace con las personas que quieras. Todas entran a la misma mesa.
4. Cada persona ve las velitas de las demás en tiempo real. Toca una velita para leer su mensaje.
5. Puedes soplar tu propia velita desde su detalle y volver a encenderla después.

Cada navegador puede tener una velita encendida a la vez. Si recargas la página, tu velita sigue ahí.

## Cómo funciona

- Es una página **estática** (HTML, CSS y JavaScript puro), pensada para GitHub Pages. No hay backend ni base de datos.
- La sincronización usa **MQTT sobre WebSocket seguro** con brokers públicos:
  - Principal: `wss://broker.hivemq.com:8884/mqtt`
  - Alternativos: `wss://test.mosquitto.org:8081/mqtt` y `wss://broker.emqx.io:8084/mqtt`
- Cada vela se guarda como un **mensaje retenido** en un topic de la sala. Así, quien llega después ve las velas que ya están encendidas.
- La presencia (“3 personas aquí”) se mantiene con un latido cada 25 segundos.
- Las velas de más de 48 horas se ocultan y se limpian al entrar a la sala.

## Privacidad

Los brokers son **públicos**: cualquiera que tenga el enlace o el código de la sala puede ver los nombres y mensajes de esa sala. Usa la página para mensajes que no te importe compartir y evita datos sensibles.

El código de sala se genera al azar. No hay cuentas, contraseñas ni rastreo; el nombre se guarda solo en el navegador (`localStorage`).

## Desarrollo local

```bash
python3 -m http.server 8000
```

Abre `http://localhost:8000/?sala=prueba` en dos ventanas o navegadores distintos para simular a dos personas.

## Personalización

- `config.js`: brokers, prefijo de topics, duración de las velas y límites de texto.
- `styles.css`: colores, tipografías y animaciones.
- `index.html`: textos, pie de página y estructura. El crédito está en el `<footer>`.
- `og.png`: imagen de vista previa al compartir el enlace.

## Publicación

El sitio se publica desde la rama `main` (raíz del repositorio) con GitHub Pages:

1. Sube los cambios a `main`.
2. En **Settings → Pages**, la fuente debe ser **Deploy from a branch → main → / (root)**.
3. GitHub Pages publica en `https://sirtechrepair.github.io/velitas/`.

## Notas

- Los brokers públicos no ofrecen garantías de disponibilidad. Si el broker principal no responde, la página intenta con los alternativos.
- Si dos personas usan el mismo navegador, comparten el nombre y la velita guardada.
- No hay moderación de la sala: comparte el enlace solo con personas de confianza.
