/* ============================================================
   Velitas a distancia — experiencia
   ============================================================ */
(function () {
  "use strict";

  const cfg = window.VELITAS_CONFIG || {};
  const helpers = window.VelitasHelpers || {};
  const cleanName = helpers.cleanName || ((value) => String(value || "").trim().slice(0, 24));
  const cleanMessage = helpers.cleanMessage || ((value) => String(value || "").trim().slice(0, 140));
  const randomId = helpers.randomId || ((prefix) => (prefix || "") + Math.random().toString(36).slice(2, 12));
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = window.matchMedia("(pointer: coarse)").matches;

  const ROOM_WORDS = [
    "luna", "sol", "mar", "flor", "nube", "brisa", "faro", "cielo",
    "fuego", "rio", "monte", "alba", "estrella", "sombra", "luz", "calma",
  ];

  const el = {
    sky: document.getElementById("sky"),
    sparks: document.getElementById("sparks"),
    roomBtn: document.getElementById("roomBtn"),
    roomCode: document.getElementById("roomCode"),
    inviteBtn: document.getElementById("inviteBtn"),
    soundBtn: document.getElementById("soundBtn"),
    presence: document.getElementById("presence"),
    presenceText: document.getElementById("presenceText"),
    presenceAvatars: document.getElementById("presenceAvatars"),
    candles: document.getElementById("candles"),
    emptyState: document.getElementById("emptyState"),
    lightBtn: document.getElementById("lightBtn"),
    lightBtnText: document.getElementById("lightBtnText"),
    counter: document.getElementById("counter"),
    lightDialog: document.getElementById("lightDialog"),
    lightForm: document.getElementById("lightForm"),
    nameInput: document.getElementById("nameInput"),
    nameError: document.getElementById("nameError"),
    messageInput: document.getElementById("messageInput"),
    messageCount: document.getElementById("messageCount"),
    detailDialog: document.getElementById("detailDialog"),
    detailKicker: document.getElementById("detailKicker"),
    detailName: document.getElementById("detailName"),
    detailTime: document.getElementById("detailTime"),
    detailMessage: document.getElementById("detailMessage"),
    blowBtn: document.getElementById("blowBtn"),
    toast: document.getElementById("toast"),
    candleTemplate: document.getElementById("candleTemplate"),
  };

  const state = {
    room: "",
    clientId: "",
    name: "",
    status: "connecting",
    net: null,
    candles: new Map(),
    nodes: new Map(),
    presence: [],
    myIds: new Set(),
    detailId: null,
    initialLoadDone: false,
    initialTimer: 0,
    toastTimer: 0,
  };

  let spawnSparks = function () {};
  let scaleFrame = 0;

  /* ---------- Almacenamiento seguro ---------- */

  function memoryStore() {
    const map = new Map();
    return {
      getItem: (key) => (map.has(key) ? map.get(key) : null),
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
    };
  }

  function getStore(kind) {
    try {
      const store = kind === "session" ? window.sessionStorage : window.localStorage;
      const test = "__velitas_test__";
      store.setItem(test, "1");
      store.removeItem(test);
      return store;
    } catch (error) {
      return memoryStore();
    }
  }

  const localStore = getStore("local");
  const sessionStore = getStore("session");

  /* ---------- Utilidades ---------- */

  function randomInt(max) {
    if (window.crypto && window.crypto.getRandomValues) {
      const buffer = new Uint8Array(1);
      window.crypto.getRandomValues(buffer);
      return buffer[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function generateRoom() {
    const word = ROOM_WORDS[randomInt(ROOM_WORDS.length)];
    return `${word}-${100 + randomInt(900)}`;
  }

  function resolveRoom() {
    const url = new URL(window.location.href);
    let candidate = url.searchParams.get("sala");
    if (!candidate && url.hash) {
      try {
        candidate = new URLSearchParams(url.hash.replace(/^#/, "")).get("sala");
      } catch (error) {
        candidate = null;
      }
    }

    let room = String(candidate || "")
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-{2,}/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);

    if (room.length < 3) room = generateRoom();

    if (url.searchParams.get("sala") !== room) {
      url.searchParams.set("sala", room);
      try {
        window.history.replaceState(null, "", url);
      } catch (error) {
        /* historial no disponible */
      }
    }
    return room;
  }

  function getClientId() {
    let id = sessionStore.getItem("velitas:client");
    if (!id || !/^v[a-z0-9]{8,30}$/.test(id)) {
      id = randomId("v", 16);
      sessionStore.setItem("velitas:client", id);
    }
    return id;
  }

  function loadMyIds() {
    const ids = new Set();
    try {
      const raw = localStore.getItem(`velitas:mine:${state.room}`);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        parsed.forEach((id) => {
          if (typeof id === "string" && /^[a-z0-9_-]{4,64}$/i.test(id)) ids.add(id);
        });
      }
    } catch (error) {
      /* datos antiguos */
    }
    return ids;
  }

  function persistMyIds() {
    try {
      localStore.setItem(
        `velitas:mine:${state.room}`,
        JSON.stringify(Array.from(state.myIds).slice(-24))
      );
    } catch (error) {
      /* sin almacenamiento */
    }
  }

  function hashString(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function relativeTime(timestamp) {
    const diff = Math.max(0, Date.now() - timestamp);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "hace un momento";
    if (minutes < 60) return `hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `hace ${hours} h`;
    const days = Math.floor(hours / 24);
    return days === 1 ? "hace 1 día" : `hace ${days} días`;
  }

  function roomUrl() {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("sala", state.room);
    return url.toString();
  }

  /* ---------- Interfaz ---------- */

  function toast(message, duration) {
    if (!el.toast) return;
    window.clearTimeout(state.toastTimer);
    el.toast.textContent = message;
    el.toast.classList.add("is-visible");
    state.toastTimer = window.setTimeout(() => {
      el.toast.classList.remove("is-visible");
    }, duration || 4200);
  }

  function updateCounter() {
    const count = state.candles.size;
    if (count === 0) {
      el.counter.textContent = "Aún no hay velitas encendidas";
    } else if (count === 1) {
      el.counter.textContent = "1 velita encendida";
    } else {
      el.counter.textContent = `${count} velitas encendidas`;
    }
  }

  function updateEmptyState() {
    el.emptyState.classList.toggle("is-hidden", state.candles.size > 0);
  }

  function getActiveMine() {
    for (const [id] of state.candles) {
      if (state.myIds.has(id)) return state.candles.get(id);
    }
    return null;
  }

  function updateLightButton() {
    const mine = getActiveMine();
    if (mine) {
      el.lightBtnText.textContent = "Tu velita está encendida";
      el.lightBtn.setAttribute("aria-label", "Ver mi velita encendida");
      el.lightBtn.classList.add("has-candle");
    } else {
      el.lightBtnText.textContent = "Encender una velita";
      el.lightBtn.removeAttribute("aria-label");
      el.lightBtn.classList.remove("has-candle");
    }
  }

  function refreshMine() {
    for (const [id, node] of state.nodes) {
      node.classList.toggle("is-mine", state.myIds.has(id));
    }
  }

  function updateUI() {
    updateCounter();
    updateEmptyState();
    refreshMine();
    updateLightButton();
    scheduleCandleScale();
  }

  function scheduleCandleScale() {
    if (scaleFrame) return;
    scaleFrame = window.requestAnimationFrame(() => {
      scaleFrame = 0;
      fitCandles();
    });
  }

  // Mantiene todas las velas en una sola fila: si no caben,
  // se reduce la escala del conjunto manteniendo la base sobre la mesa.
  function fitCandles() {
    const nodes = Array.from(el.candles.children).filter(
      (node) => node.classList.contains("candle") && !node.classList.contains("is-blown")
    );
    if (nodes.length === 0) {
      el.candles.style.setProperty("--fit-scale", "1");
      return;
    }

    const gap = parseFloat(window.getComputedStyle(el.candles).columnGap) || 0;
    const naturalWidth = nodes.reduce((total, node) => total + node.offsetWidth, 0)
      + gap * (nodes.length - 1);
    const available = el.candles.clientWidth;
    const scale = naturalWidth > available
      ? Math.min(1, Math.max(0.38, (available - 6) / naturalWidth))
      : 1;

    el.candles.style.setProperty("--fit-scale", scale.toFixed(3));
  }

  function renderPresence() {
    let text = "Conectando con la mesa…";
    if (state.status === "offline") {
      text = "Sin conexión · reintentando";
    } else if (state.status === "online") {
      const total = Math.max(1, state.presence.length);
      if (total === 1) text = "Solo tú en la sala";
      else if (total === 2) text = "2 personas aquí";
      else text = `${total} personas aquí`;
    }

    el.presence.dataset.status = state.status;
    el.presenceText.textContent = text;

    const others = state.status === "online"
      ? state.presence.filter((person) => person.id !== state.clientId && person.name)
      : [];

    el.presenceAvatars.replaceChildren();
    others.slice(0, 4).forEach((person) => {
      const avatar = document.createElement("span");
      avatar.className = "avatar";
      avatar.style.setProperty("--h", String(hashString(person.id) % 360));
      avatar.textContent = Array.from(person.name)[0] || "·";
      avatar.title = person.name;
      el.presenceAvatars.appendChild(avatar);
    });
  }

  /* ---------- Velas ---------- */

  function createCandleNode(candle) {
    const fragment = el.candleTemplate.content.cloneNode(true);
    const node = fragment.querySelector(".candle");
    node.dataset.id = candle.id;

    const hash = hashString(candle.id);
    const waxHeight = 64 + (hash % 67);
    const waxWidth = 27 + (hash % 9);
    const palette = hash % 4;

    node.classList.add(`wax-${palette}`);
    node.style.setProperty("--wax-h", `${waxHeight}px`);
    node.style.setProperty("--wax-w", `${waxWidth}px`);
    node.style.setProperty("--drip-h", `${7 + (hash % 18)}px`);
    node.style.setProperty("--drip-h2", `${5 + (hash % 10)}px`);
    node.style.setProperty("--flame-dur", `${(2.7 + (hash % 60) / 30).toFixed(2)}s`);
    node.style.setProperty("--flame-delay", `${-((hash % 100) / 25).toFixed(2)}s`);
    node.style.order = String(Math.floor(Math.min(candle.ts, Date.now()) / 1000));

    const button = node.querySelector(".candle-btn");
    button.addEventListener("click", () => openDetail(candle.id));

    updateCandleNode(node, candle);
    return node;
  }

  function updateCandleNode(node, candle) {
    node.querySelector(".candle-name").textContent = candle.name;
    const message = candle.message ? ` Mensaje: ${candle.message}` : " Sin mensaje.";
    node
      .querySelector(".candle-btn")
      .setAttribute("aria-label", `Velita de ${candle.name}.${message} Abrir detalle.`);
    node.classList.toggle("is-mine", state.myIds.has(candle.id));
  }

  function applyCandle(candle) {
    const existing = state.candles.get(candle.id);
    if (existing) {
      existing.name = candle.name;
      existing.message = candle.message;
      const node = state.nodes.get(candle.id);
      if (node) updateCandleNode(node, existing);
      updateUI();
      return false;
    }

    state.candles.set(candle.id, candle);
    const node = createCandleNode(candle);
    state.nodes.set(candle.id, node);
    el.candles.appendChild(node);
    updateUI();
    return true;
  }

  function removeCandle(id) {
    const existed = state.candles.delete(id);
    const node = state.nodes.get(id);

    if (state.myIds.delete(id)) persistMyIds();

    if (node && !node.classList.contains("is-blown")) {
      node.classList.add("is-blown");
      window.setTimeout(() => {
        node.remove();
        state.nodes.delete(id);
        scheduleCandleScale();
      }, 1050);
    } else if (node) {
      node.remove();
      state.nodes.delete(id);
    }

    if (state.detailId === id) {
      state.detailId = null;
      if (el.detailDialog.open) el.detailDialog.close();
    }

    updateUI();
    return existed;
  }

  function receiveCandle(id, candle) {
    if (!candle) {
      removeCandle(id);
      return;
    }

    const maxAge = (cfg.maxCandleAgeHours || 48) * 60 * 60 * 1000;
    if (Date.now() - candle.ts > maxAge) {
      if (state.net) state.net.clearCandle(id);
      removeCandle(id);
      return;
    }

    if (candle.ts > Date.now() + 5 * 60 * 1000) {
      candle.ts = Date.now();
    }

    const isNew = !state.candles.has(id);
    const isMine = state.myIds.has(id);
    applyCandle(candle);

    if (isNew && !isMine && state.initialLoadDone) {
      toast(`${candle.name} encendió una velita`);
      Sound.arrive();
      spawnSparksFor(id, 20);
    }
  }

  function spawnSparksFor(id, count) {
    if (prefersReduced) return;
    const node = state.nodes.get(id);
    if (!node) return;
    const flame = node.querySelector(".candle-flame");
    if (!flame) return;
    const rect = flame.getBoundingClientRect();
    spawnSparks(rect.left + rect.width / 2, rect.top + rect.height * 0.45, count);
  }

  /* ---------- Conexión ---------- */

  function connect() {
    state.net = new window.VelitasNet({
      room: state.room,
      clientId: state.clientId,
      presenceName: state.name,
      onStatus: (status) => {
        state.status = status;
        renderPresence();
      },
      onCandle: receiveCandle,
      onPresence: (people) => {
        state.presence = people;
        renderPresence();
      },
      onConnect: () => {
        if (state.initialTimer) return;
        state.initialTimer = window.setTimeout(() => {
          state.initialLoadDone = true;
        }, 1600);
      },
    });
    state.net.start();
  }

  /* ---------- Modales ---------- */

  function openModal(dialog) {
    if (!dialog || dialog.open) return;
    document.body.classList.add("has-modal");
    dialog.showModal();
  }

  function openLightDialog() {
    const mine = getActiveMine();
    if (mine) {
      openDetail(mine.id);
      return;
    }

    el.nameError.hidden = true;
    el.nameInput.removeAttribute("aria-invalid");
    el.nameInput.value = state.name || "";
    el.messageInput.value = "";
    updateMessageCount();
    openModal(el.lightDialog);

    window.setTimeout(() => {
      el.nameInput.focus({ preventScroll: true });
      if (el.nameInput.value) el.nameInput.select();
    }, 70);
  }

  function openDetail(id) {
    const candle = state.candles.get(id);
    if (!candle) return;

    const mine = state.myIds.has(id);
    state.detailId = id;
    el.detailKicker.textContent = mine ? "Tu velita encendida" : "Una velita encendida";
    el.detailName.textContent = candle.name;
    el.detailTime.textContent = `Encendida ${relativeTime(candle.ts)}`;
    el.detailMessage.textContent = candle.message || "Sin mensaje. Solo luz.";
    el.detailMessage.classList.toggle("is-empty", !candle.message);
    el.blowBtn.hidden = !mine;
    openModal(el.detailDialog);
  }

  function updateMessageCount() {
    const max = Number(el.messageInput.maxLength) || 140;
    el.messageCount.textContent = `${el.messageInput.value.length} / ${max}`;
  }

  function showNameError() {
    el.nameError.hidden = false;
    el.nameInput.setAttribute("aria-invalid", "true");
    el.nameInput.focus({ preventScroll: true });
  }

  function handleLightSubmit(event) {
    event.preventDefault();

    const name = cleanName(el.nameInput.value, cfg.maxNameLength || 24);
    if (!name) {
      showNameError();
      return;
    }

    const message = cleanMessage(el.messageInput.value, cfg.maxMessageLength || 140);
    const candle = {
      id: randomId("c", 10),
      name,
      message,
      ts: Date.now(),
    };

    state.name = name;
    localStore.setItem("velitas:name", name);
    state.myIds.add(candle.id);
    persistMyIds();

    const shared = state.net ? state.net.publishCandle(candle.id, candle) : false;
    if (state.net) state.net.setPresenceName(name);

    applyCandle(candle);
    if (el.lightDialog.open) el.lightDialog.close();

    window.setTimeout(() => {
      spawnSparksFor(candle.id, 34);
      Sound.ignite();
    }, 120);

    if (shared) {
      toast("Tu velita se encendió. Que tu deseo llegue lejos.");
    } else {
      toast("Tu velita está encendida. Se compartirá al recuperar la conexión.");
    }
  }

  function blowMyCandle() {
    const id = state.detailId;
    if (!id || !state.myIds.has(id)) return;

    if (state.net) state.net.clearCandle(id);
    removeCandle(id);
    Sound.blow();
    toast("Soplaste tu velita. Que tu deseo llegue lejos.");
  }

  /* ---------- Compartir ---------- */

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      /* probamos el método clásico */
    }

    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    } catch (error) {
      return false;
    }
  }

  async function shareRoom() {
    const url = roomUrl();
    const payload = {
      title: "Velitas a distancia",
      text: "Enciende una velita conmigo.",
      url,
    };

    if (isTouch && navigator.share) {
      try {
        await navigator.share(payload);
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }

    const copied = await copyText(url);
    if (copied) {
      toast("Enlace copiado. Compártelo para encender juntos.");
    } else {
      window.prompt("Copia este enlace para invitar a alguien:", url);
    }
  }

  /* ---------- Sonido ambiente ---------- */

  const Sound = {
    ctx: null,
    master: null,
    enabled: false,
    brownBuffer: null,
    whiteBuffer: null,
    ambience: null,
    crackleTimer: 0,

    _init() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      try {
        this.ctx = new AudioCtx();
      } catch (error) {
        return false;
      }

      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
      this.brownBuffer = this._makeNoise(4, true);
      this.whiteBuffer = this._makeNoise(1, false);
      return true;
    },

    _makeNoise(seconds, brown) {
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * seconds);
      const buffer = this.ctx.createBuffer(1, length, rate);
      const data = buffer.getChannelData(0);
      let last = 0;

      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        if (brown) {
          last = (last + 0.02 * white) / 1.02;
          data[i] = last * 3.2;
        } else {
          data[i] = white;
        }
      }
      return buffer;
    },

    async toggle() {
      if (!this.ctx && !this._init()) return null;
      if (this.ctx.state === "suspended") {
        try {
          await this.ctx.resume();
        } catch (error) {
          return null;
        }
      }

      this.enabled = !this.enabled;
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.master.gain.value, now);
      this.master.gain.linearRampToValueAtTime(this.enabled ? 0.85 : 0, now + 0.5);

      if (this.enabled) {
        this._startAmbience();
        this._crackleSoon(420);
      } else {
        this._stopAmbience();
      }
      return this.enabled;
    },

    _startAmbience() {
      if (!this.ctx || this.ambience) return;

      const source = this.ctx.createBufferSource();
      source.buffer = this.brownBuffer;
      source.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 460;
      filter.Q.value = 0.4;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.05;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start();

      this.ambience = { source, gain };
    },

    _stopAmbience() {
      window.clearTimeout(this.crackleTimer);
      this.crackleTimer = 0;
      if (!this.ambience) return;

      try {
        this.ambience.source.stop();
        this.ambience.source.disconnect();
      } catch (error) {
        /* ya detenido */
      }
      this.ambience = null;
    },

    _crackleSoon(delay) {
      window.clearTimeout(this.crackleTimer);
      this.crackleTimer = window.setTimeout(() => {
        if (!this.enabled) return;
        this._crackle();
        this._crackleSoon(180 + Math.random() * 1500);
      }, delay);
    },

    _crackle() {
      if (!this.ctx || !this.enabled) return;

      const source = this.ctx.createBufferSource();
      source.buffer = this.whiteBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1200 + Math.random() * 2400;
      filter.Q.value = 1.8;

      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime;

      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.018 + Math.random() * 0.026, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start(now, Math.random() * 0.7);
      source.stop(now + 0.07);
    },

    ignite() {
      if (!this.enabled || !this.ctx) return;
      this._whoosh(0.55, 1300, 320, 0.09);
    },

    blow() {
      if (!this.enabled || !this.ctx) return;
      this._whoosh(0.32, 700, 180, 0.06);
    },

    _whoosh(duration, startFreq, endFreq, volume) {
      const now = this.ctx.currentTime;
      const source = this.ctx.createBufferSource();
      source.buffer = this.whiteBuffer;
      source.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 0.8;
      filter.frequency.setValueAtTime(startFreq, now);
      filter.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start(now);
      source.stop(now + duration + 0.05);
    },

    arrive() {
      if (!this.enabled || !this.ctx) return;

      const now = this.ctx.currentTime;
      [784, 1174.66].forEach((frequency, index) => {
        const oscillator = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, now + index * 0.08);
        gain.gain.linearRampToValueAtTime(0.018, now + index * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
        oscillator.connect(gain);
        gain.connect(this.master);
        oscillator.start(now + index * 0.08);
        oscillator.stop(now + 1.35);
      });
    },
  };

  /* ---------- Cielo estrellado ---------- */

  function initSky() {
    if (!el.sky) return;
    const ctx = el.sky.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let stars = [];
    let frame = 0;
    let last = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      el.sky.width = Math.floor(width * dpr);
      el.sky.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.min(190, Math.max(60, Math.round((width * height) / 10500)));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height * 0.92,
        radius: 0.35 + Math.random() * 1.25,
        alpha: 0.16 + Math.random() * 0.58,
        phase: Math.random() * Math.PI * 2,
        speed: 0.3 + Math.random() * 0.9,
        warm: Math.random() < 0.22,
      }));
      draw(prefersReduced ? 0 : performance.now());
    }

    function draw(time) {
      ctx.clearRect(0, 0, width, height);
      for (const star of stars) {
        const twinkle = prefersReduced
          ? 1
          : 0.72 + 0.28 * Math.sin(time * 0.00055 * star.speed + star.phase);
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fillStyle = star.warm
          ? `rgba(255, 224, 178, ${(star.alpha * twinkle).toFixed(3)})`
          : `rgba(220, 232, 255, ${(star.alpha * twinkle).toFixed(3)})`;
        ctx.fill();
      }
    }

    function loop(time) {
      if (time - last > 55) {
        draw(time);
        last = time;
      }
      frame = window.requestAnimationFrame(loop);
    }

    resize();
    window.addEventListener("resize", resize);

    if (!prefersReduced) frame = window.requestAnimationFrame(loop);

    document.addEventListener("visibilitychange", () => {
      if (prefersReduced) return;
      if (document.hidden) {
        window.cancelAnimationFrame(frame);
      } else {
        frame = window.requestAnimationFrame(loop);
      }
    });
  }

  /* ---------- Chispas / brasas ---------- */

  function initSparks() {
    if (!el.sparks) return;
    const ctx = el.sparks.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let particles = [];
    let running = false;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      el.sparks.width = Math.floor(width * dpr);
      el.sparks.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      particles = particles.filter((particle) => particle.life > 0);
      for (const particle of particles) {
        particle.life -= 1;
        particle.x += particle.vx + Math.sin((particle.life + particle.seed) * 0.09) * 0.16;
        particle.y += particle.vy;
        particle.vy -= 0.004;

        const alpha = Math.pow(Math.max(0, particle.life / particle.maxLife), 1.5);
        const radius = particle.size * (0.7 + alpha * 0.5);

        ctx.beginPath();
        ctx.arc(particle.x, particle.y, radius * 2.6, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 150, 70, ${(alpha * 0.08).toFixed(3)})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
        const warm = 170 + Math.round(particle.warmth * 60);
        ctx.fillStyle = `rgba(255, ${warm}, 120, ${(alpha * 0.85).toFixed(3)})`;
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";

      if (particles.length > 0) {
        window.requestAnimationFrame(draw);
      } else {
        running = false;
        ctx.clearRect(0, 0, width, height);
      }
    }

    spawnSparks = function (x, y, count) {
      if (prefersReduced) return;
      const amount = Math.min(count || 1, 40);
      for (let i = 0; i < amount; i += 1) {
        const life = 42 + Math.floor(Math.random() * 48);
        particles.push({
          x: x + (Math.random() - 0.5) * 9,
          y: y + (Math.random() - 0.5) * 5,
          vx: (Math.random() - 0.5) * 0.8,
          vy: -0.35 - Math.random() * 0.95,
          life,
          maxLife: life,
          size: 0.7 + Math.random() * 1.7,
          seed: Math.random() * 100,
          warmth: Math.random(),
        });
      }
      if (!running) {
        running = true;
        window.requestAnimationFrame(draw);
      }
    };

    resize();
    window.addEventListener("resize", resize);
  }

  /* ---------- Eventos ---------- */

  function bindEvents() {
    el.lightBtn.addEventListener("click", () => {
      const mine = getActiveMine();
      if (mine) openDetail(mine.id);
      else openLightDialog();
    });

    el.inviteBtn.addEventListener("click", shareRoom);
    el.roomBtn.addEventListener("click", shareRoom);

    el.soundBtn.addEventListener("click", async () => {
      const enabled = await Sound.toggle();
      if (enabled === null) {
        toast("Tu navegador no permite reproducir el sonido ambiente.");
        return;
      }
      el.soundBtn.setAttribute("aria-pressed", String(enabled));
      el.soundBtn.setAttribute(
        "aria-label",
        enabled ? "Desactivar sonido ambiente" : "Activar sonido ambiente"
      );
    });

    el.lightForm.addEventListener("submit", handleLightSubmit);

    el.nameInput.addEventListener("input", () => {
      if (!el.nameInput.value.trim()) return;
      el.nameError.hidden = true;
      el.nameInput.removeAttribute("aria-invalid");
    });

    el.messageInput.addEventListener("input", updateMessageCount);

    el.blowBtn.addEventListener("click", blowMyCandle);

    document.querySelectorAll("[data-close]").forEach((button) => {
      const dialog = button.closest("dialog");
      button.addEventListener("click", () => {
        if (dialog) dialog.close();
      });
    });

    [el.lightDialog, el.detailDialog].forEach((dialog) => {
      dialog.addEventListener("close", () => {
        if (!document.querySelector("dialog[open]")) {
          document.body.classList.remove("has-modal");
        }
      });

      dialog.addEventListener("click", (event) => {
        const rect = dialog.getBoundingClientRect();
        const inside =
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom;
        if (!inside) dialog.close();
      });
    });

    // Mantiene el enlace actualizado si alguien pega otro ?sala= sin recargar.
    window.addEventListener("popstate", () => {
      const next = new URL(window.location.href).searchParams.get("sala");
      if (next && next !== state.room) window.location.reload();
    });
  }

  /* ---------- Inicio ---------- */

  function init() {
    state.room = resolveRoom();
    state.clientId = getClientId();
    state.name = cleanName(localStore.getItem("velitas:name") || "");
    state.myIds = loadMyIds();

    el.roomCode.textContent = state.room;
    el.inviteBtn.setAttribute("aria-label", "Invitar a esta sala");
    renderPresence();
    updateUI();
    updateMessageCount();

    initSky();
    initSparks();
    bindEvents();
    connect();

    window.addEventListener("resize", scheduleCandleScale);

    if (!prefersReduced) {
      window.setInterval(() => {
        if (document.hidden || state.candles.size === 0) return;
        if (Math.random() > 0.5) return;
        const ids = Array.from(state.nodes.keys());
        if (!ids.length) return;
        const id = ids[Math.floor(Math.random() * ids.length)];
        spawnSparksFor(id, 1);
      }, 1900);
    }
  }

  init();
})();
