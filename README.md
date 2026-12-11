# Velitas a distancia 🕯️

Una página para encender velitas virtuales junto a otras personas, cada quien desde su casa. **Todas las velitas del sitio comparten una sola mesa.**

**En línea:** https://sirtechrepair.github.io/velitas/

Hecha con cariño: **Desarrollado por Sneider Rojas · 2026**.

## Cómo se usa

1. Abre el enlace de la página: entras directamente a la mesa común, donde están todas las velitas.
2. Pulsa **“Encender una velita”**, escribe tu nombre y, si quieres, una intención.
3. Pulsa **“Invitar”** y comparte el enlace con las personas que quieras. Todas comparten la misma mesa.
4. Cada persona ve las velitas de las demás en tiempo real. La mesa se puede **girar**: arrástrala con el mouse o el dedo, o usa las flechas junto a la mesa. Así puedes ver y alcanzar las velitas de todos los lados.
5. Toca una velita para leer su mensaje.
6. Puedes soplar tu propia velita desde su detalle y volver a encenderla después.

Cada navegador puede tener una velita encendida a la vez. Si recargas la página, tu velita sigue ahí.

Los enlaces antiguos con `?sala=…` siguen funcionando: el parámetro se ignora y se limpia de la dirección, así que todos llegan a la misma mesa.

## Cómo funciona

- Es una página **estática** (HTML, CSS y JavaScript puro), pensada para GitHub Pages. No hay backend ni base de datos.
- La sincronización usa **MQTT sobre WebSocket seguro** con brokers públicos:
  - Principal: `wss://broker.hivemq.com:8884/mqtt`
  - Alternativos: `wss://test.mosquitto.org:8081/mqtt` y `wss://broker.emqx.io:8084/mqtt`
- Todas las velas viven en la misma sala (`mesa-comun`). Cada una se guarda como un **mensaje retenido** en un topic. Así, quien llega después ve las velas que ya están encendidas.
- La presencia (“3 personas aquí”) se mantiene con un latido cada 25 segundos.
- La mesa se dibuja en perspectiva y las velitas se reparten por toda su superficie. Al girarla, las que quedan al frente se ven más grandes y las del fondo más pequeñas, así caben muchas velitas sin que la página crezca.
- Las velas de más de 48 horas se ocultan y se limpian al entrar.

## Modo Navidad

Del **8 de diciembre al 6 de enero** (ambos incluidos) la página se viste de Navidad: el saludo de portada pasa a “Una luz para esta Navidad”, aparecen una estrella dorada y dos ramas de pino con luces cálidas, y los textos de invitación se adaptan a la temporada. La mesa, las velitas, el giro y la sincronización siguen funcionando exactamente igual.

Se activa y desactiva sola según la fecha del navegador. Para saltarlo algún año, pon `enabled: false` dentro de `christmas` en `config.js`. El 7 de diciembre y el 7 de enero se ve el diseño de siempre sin tocar nada.

## Privacidad

La mesa es **única y pública**: cualquiera que abra el sitio puede ver los nombres y mensajes de todas las velitas encendidas. Los brokers MQTT también son públicos. Usa la página para mensajes que no te importe compartir y evita datos sensibles.

No hay cuentas, contraseñas ni rastreo; el nombre se guarda solo en el navegador (`localStorage`). No hay moderación: si el enlace se comparte fuera de tu círculo, otras personas podrán ver y encender velitas en la misma mesa.

## Desarrollo local

```bash
python3 -m http.server 8000
```

Abre `http://localhost:8000/` en dos ventanas o navegadores distintos para simular a dos personas. Ten en cuenta que verás las mismas velitas que en el sitio publicado, porque comparten la misma sala.

Si prefieres probar sin mezclarte con la mesa pública, cambia `topicRoot` en `config.js` (por ejemplo, a `velitas-pruebas/v1`) mientras desarrollas.

## Personalización

- `config.js`: brokers, `room` (la sala única), prefijo de topics, duración de las velas, límites de texto y el interruptor del modo Navidad.
- `styles.css`: colores, tipografías y animaciones.
- `index.html`: textos, pie de página y estructura. El crédito está en el `<footer>`.
- `xmas-branch.svg`: rama de pino decorativa que solo aparece en modo Navidad.
- `og.png`: imagen de vista previa al compartir el enlace (se mantiene igual todo el año).

## Publicación

El sitio se publica desde la rama `main` (raíz del repositorio) con GitHub Pages:

1. Sube los cambios a `main`.
2. En **Settings → Pages**, la fuente debe ser **Deploy from a branch → main → / (root)**.
3. GitHub Pages publica en `https://sirtechrepair.github.io/velitas/`.

## Notas

- Los brokers públicos no ofrecen garantías de disponibilidad. Si el broker principal no responde, la página intenta con los alternativos.
- Si dos personas usan el mismo navegador, comparten el nombre y la velita guardada.
- Al ser una sola mesa, todas las velitas y mensajes son visibles para cualquiera que entre al sitio.
