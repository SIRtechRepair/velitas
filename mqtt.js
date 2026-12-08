/* ============================================================
   Velitas a distancia — capa de tiempo real (MQTT)
   Cada sala usa topics separados; las velas se publican como
   mensajes retenidos para que quien llegue después las vea.
   ============================================================ */
(function () {
  "use strict";

  const cfg = window.VELITAS_CONFIG || {};
  const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return bytes;
  }

  function randomId(prefix, length) {
    const size = length || 12;
    const bytes = randomBytes(size);
    let id = prefix || "";
    for (let i = 0; i < size; i += 1) id += ALPHABET[bytes[i] % ALPHABET.length];
    return id;
  }

  // Quita caracteres de control y normaliza espacios.
  function cleanText(value) {
    return String(value == null ? "" : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .replace(/\r\n?/g, "\n");
  }

  function cleanName(value, maxLength) {
    const max = maxLength || cfg.maxNameLength || 24;
    return cleanText(value).replace(/\s+/g, " ").trim().slice(0, max).trim();
  }

  function cleanMessage(value, maxLength) {
    const max = maxLength || cfg.maxMessageLength || 140;
    return cleanText(value)
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, max)
      .trim();
  }

  function cleanRoom(value) {
    return String(value == null ? "" : value)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-{2,}/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
  }

  function cleanTopicId(value) {
    return /^[a-z0-9_-]{4,64}$/i.test(String(value)) ? String(value) : "";
  }

  class VelitasNet {
    constructor(options) {
      const opts = options || {};
      this.room = cleanRoom(opts.room) || "mesa";
      this.clientId = opts.clientId || randomId("v", 16);
      this.presenceName = cleanName(opts.presenceName || "");
      this.onCandle = typeof opts.onCandle === "function" ? opts.onCandle : null;
      this.onPresence = typeof opts.onPresence === "function" ? opts.onPresence : null;
      this.onStatus = typeof opts.onStatus === "function" ? opts.onStatus : null;
      this.onConnect = typeof opts.onConnect === "function" ? opts.onConnect : null;

      this.brokers = Array.isArray(cfg.brokers) && cfg.brokers.length
        ? cfg.brokers.slice()
        : ["wss://broker.emqx.io:8084/mqtt"];
      this.brokerIndex = 0;
      this.client = null;
      this.status = "connecting";
      this.presence = new Map();
      this.pending = new Map();
      this.heartbeatTimer = 0;
      this.sweepTimer = 0;
      this.fallbackTimer = 0;
      this.destroyed = false;
      this.everConnected = false;

      this._handleVisibility = this._handleVisibility.bind(this);
    }

    get root() {
      return `${cfg.topicRoot || "velitas/v1"}/${this.room}`;
    }

    get candlesWildcard() {
      return `${this.root}/candles/+`;
    }

    get presencePrefix() {
      return `${this.root}/presence/`;
    }

    get presenceTopic() {
      return `${this.presencePrefix}${this.clientId}`;
    }

    get online() {
      return Boolean(this.client && this.client.connected);
    }

    start() {
      this.destroyed = false;
      document.addEventListener("visibilitychange", this._handleVisibility);
      this._connect();
    }

    _setStatus(status) {
      if (this.status === status) return;
      this.status = status;
      if (this.onStatus) this.onStatus(status);
    }

    _connect() {
      if (this.destroyed) return;
      if (this.client) {
        try {
          this.client.removeAllListeners();
          this.client.end(true);
        } catch (error) {
          /* sin conexión previa */
        }
      }

      window.clearTimeout(this.fallbackTimer);
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = 0;
      this.presence.clear();
      this._emitPresence();
      this._setStatus("connecting");

      const url = this.brokers[this.brokerIndex % this.brokers.length];
      let settled = false;

      let client;
      try {
        client = window.mqtt.connect(url, {
          clientId: this.clientId,
          clean: true,
          keepalive: 30,
          reconnectPeriod: 3000,
          connectTimeout: 8000,
          resubscribe: true,
          will: {
            topic: this.presenceTopic,
            payload: "",
            qos: 0,
            retain: true,
          },
        });
      } catch (error) {
        this._scheduleReconnect();
        return;
      }

      this.client = client;

      this.fallbackTimer = window.setTimeout(() => {
        if (settled || this.client !== client) return;
        // Ningún broker respondió: probamos el siguiente.
        this.brokerIndex += 1;
        try {
          client.removeAllListeners();
          client.end(true);
        } catch (error) {
          /* ignorar */
        }
        if (!this.destroyed) this._connect();
      }, 11000);

      client.on("connect", () => {
        if (this.client !== client) return;
        settled = true;
        this.everConnected = true;
        window.clearTimeout(this.fallbackTimer);
        this._setStatus("online");

        client.subscribe(
          [this.candlesWildcard, `${this.presencePrefix}+`],
          { qos: 1 },
          (error) => {
            if (error) console.warn("[velitas] No se pudo suscribir:", error.message);
          }
        );

        this._flushPending();
        this._publishPresence();

        window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = window.setInterval(
          () => this._publishPresence(),
          cfg.heartbeatMs || 25000
        );

        if (this.onConnect) this.onConnect();
      });

      client.on("message", (topic, payload) => {
        if (this.client !== client) return;
        this._handleMessage(topic, payload);
      });

      client.on("reconnect", () => {
        if (this.client === client) this._setStatus("connecting");
      });

      client.on("offline", () => {
        if (this.client === client) this._setStatus("offline");
      });

      client.on("close", () => {
        if (this.client !== client) return;
        window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = 0;
        this.presence.clear();
        this._emitPresence();
        this._setStatus("offline");
      });

      client.on("error", (error) => {
        if (error && error.message) console.warn("[velitas] MQTT:", error.message);
      });
    }

    _scheduleReconnect() {
      if (this.destroyed) return;
      this.brokerIndex += 1;
      window.setTimeout(() => {
        if (!this.destroyed) this._connect();
      }, 4000);
    }

    _handleVisibility() {
      if (document.visibilityState === "visible" && this.online) {
        this._publishPresence();
      }
    }

    _publishPresence() {
      if (!this.online) return;
      const payload = JSON.stringify({
        v: 1,
        n: this.presenceName,
        t: Date.now(),
      });

      this.client.publish(this.presenceTopic, payload, { qos: 0, retain: true });
      this.presence.set(this.clientId, {
        name: this.presenceName,
        ts: Date.now(),
      });
      this._emitPresence();
      this._startSweep();
    }

    _startSweep() {
      if (this.sweepTimer) return;
      this.sweepTimer = window.setInterval(() => {
        const now = Date.now();
        let changed = false;
        for (const [id, entry] of this.presence) {
          if (id === this.clientId) continue;
          if (now - entry.ts > (cfg.presenceTimeoutMs || 70000)) {
            this.presence.delete(id);
            changed = true;
          }
        }
        if (changed) this._emitPresence();
      }, 10000);
    }

    _emitPresence() {
      if (!this.onPresence) return;
      const people = Array.from(this.presence.entries()).map(([id, entry]) => ({
        id,
        name: entry.name,
      }));
      this.onPresence(people);
    }

    _handleMessage(topic, payload) {
      const raw = payload ? payload.toString() : "";

      if (topic.indexOf(this.presencePrefix) === 0) {
        const id = topic.slice(this.presencePrefix.length);
        if (!id || id.indexOf("/") !== -1) return;

        if (!raw) {
          if (this.presence.delete(id)) this._emitPresence();
          return;
        }
        if (raw.length > 512) return;

        let data;
        try {
          data = JSON.parse(raw);
        } catch (error) {
          return;
        }
        if (!data || typeof data !== "object") return;

        const ts = Number(data.t);
        if (!Number.isFinite(ts) || ts <= 0) return;
        if (id === this.clientId) return;

        const age = Date.now() - ts;
        if (age > (cfg.presenceTimeoutMs || 70000) || age < -300000) {
          // Presencia retenida de alguien que ya se fue: la limpiamos.
          if (this.online) {
            this.client.publish(topic, "", { qos: 0, retain: true });
          }
          return;
        }

        this.presence.set(id, {
          name: cleanName(data.n),
          ts,
        });
        this._emitPresence();
        this._startSweep();
        return;
      }

      const candlePrefix = `${this.root}/candles/`;
      if (topic.indexOf(candlePrefix) !== 0) return;

      const id = topic.slice(candlePrefix.length);
      if (!cleanTopicId(id)) return;

      if (!raw) {
        if (this.onCandle) this.onCandle(id, null);
        return;
      }
      if (raw.length > 1200) return;

      let data;
      try {
        data = JSON.parse(raw);
      } catch (error) {
        return;
      }
      if (!data || typeof data !== "object") return;

      const name = cleanName(data.n);
      if (!name) return;

      const timestamp = Number(data.t);
      if (!Number.isFinite(timestamp) || timestamp <= 0) return;

      const candle = {
        id,
        name,
        message: cleanMessage(data.m),
        ts: timestamp,
      };

      if (this.onCandle) this.onCandle(id, candle);
    }

    _publish(topic, payload, retain) {
      if (this.online) {
        this.client.publish(topic, payload, { qos: 1, retain: Boolean(retain) });
        return true;
      }
      this.pending.set(topic, { payload, retain: Boolean(retain) });
      return false;
    }

    _flushPending() {
      if (!this.online || this.pending.size === 0) return;
      for (const [topic, entry] of this.pending) {
        this.client.publish(topic, entry.payload, {
          qos: 1,
          retain: entry.retain,
        });
      }
      this.pending.clear();
    }

    publishCandle(id, candle) {
      const topicId = cleanTopicId(id);
      if (!topicId) return false;
      const normalizedName = cleanName(candle && candle.name);
      if (!normalizedName) return false;

      const payload = JSON.stringify({
        v: 1,
        n: normalizedName,
        m: cleanMessage(candle && candle.message),
        t: Number(candle && candle.ts) || Date.now(),
      });

      return this._publish(`${this.root}/candles/${topicId}`, payload, true);
    }

    clearCandle(id) {
      const topicId = cleanTopicId(id);
      if (!topicId) return false;
      return this._publish(`${this.root}/candles/${topicId}`, "", true);
    }

    setPresenceName(name) {
      this.presenceName = cleanName(name);
      if (this.online) this._publishPresence();
    }

    destroy() {
      this.destroyed = true;
      document.removeEventListener("visibilitychange", this._handleVisibility);
      window.clearInterval(this.heartbeatTimer);
      window.clearInterval(this.sweepTimer);
      window.clearTimeout(this.fallbackTimer);
      this.heartbeatTimer = 0;
      this.sweepTimer = 0;

      if (this.online) {
        this.client.publish(this.presenceTopic, "", { qos: 0, retain: true });
      }
      if (this.client) {
        try {
          this.client.removeAllListeners();
          this.client.end(true);
        } catch (error) {
          /* ignorar */
        }
      }
      this.client = null;
      this.pending.clear();
      this.presence.clear();
    }
  }

  window.VelitasNet = VelitasNet;
  window.VelitasHelpers = {
    randomId,
    cleanName,
    cleanMessage,
    cleanRoom,
  };
})();
