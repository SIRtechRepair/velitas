/* ============================================================
   Velitas a distancia — configuración
   Edita este archivo para cambiar la sala, los brokers o los
   límites. No necesitas recompilar nada.
   ============================================================ */
window.VELITAS_CONFIG = {
  // Brokers MQTT públicos (WebSocket seguro). Se intenta el
  // siguiente si el anterior no responde al entrar.
  // HiveMQ y Mosquitto conservan mensajes retenidos: gracias a eso
  // quien llega tarde ve las velitas que ya están encendidas.
  brokers: [
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://test.mosquitto.org:8081/mqtt",
    "wss://broker.emqx.io:8084/mqtt",
  ],

  // Prefijo de los topics. Cámbialo si quieres una mesa privada
  // entre varios sitios tuyos.
  topicRoot: "velitas/v1",

  // Una sola mesa para todas las velitas. Todas las personas que
  // abran la página comparten esta misma sala.
  room: "mesa-comun",

  // Modo Navidad: del 8 de diciembre al 6 de enero, ambos incluidos.
  // Si algún año prefieres la mesa de siempre, pon enabled: false.
  christmas: {
    enabled: true,
  },

  // Una vela se muestra si se encendió hace menos de estas horas.
  maxCandleAgeHours: 48,

  // Límites de texto (también están en el HTML).
  maxNameLength: 24,
  maxMessageLength: 140,

  // Latido de presencia y tiempo para considerar a alguien ausente.
  heartbeatMs: 25000,
  presenceTimeoutMs: 70000,
};
