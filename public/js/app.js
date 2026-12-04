(() => {
  'use strict';

  // ===== Utilities =====
  const $ = (id) => document.getElementById(id);
  const sanitizeId = (v) => String(v || '').replace(/\D/g, '').slice(0, 10);
  const formatId = (id) => {
    const clean = sanitizeId(id);
    if (clean.length === 10) {
      return `${clean.slice(0, 1)} ${clean.slice(1, 4)} ${clean.slice(4, 7)} ${clean.slice(7, 10)}`;
    }
    if (clean.length > 6) {
      return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
    }
    if (clean.length > 3) {
      return `${clean.slice(0, 3)} ${clean.slice(3)}`;
    }
    return clean;
  };
  const generate10DigitId = () => '1' + String(Math.floor(100000000 + Math.random() * 900000000));
  const newSessionId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  const isAndroidApp = Boolean(window.AndroidBridge);
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

  const SVG = {
    phone: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>',
    desktop: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
    audioOn: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M19.07 4.93a10 10 0 010 14.14M15.54 8.46a5 5 0 010 7.07"/></svg>',
    audioOff: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    clip: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>'
  };

  async function sha256(text) {
    if (!text) return null;
    if (crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'fb_' + (h >>> 0).toString(16);
  }

  function detectDevice() {
    const ua = navigator.userAgent || '';
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    let name = 'Web Device';
    if (isAndroidApp) name = 'Android App';
    else if (/Android/i.test(ua)) name = 'Android Phone';
    else if (/iPhone/i.test(ua)) name = 'iPhone';
    else if (/iPad/i.test(ua)) name = 'iPad';
    else if (/Windows/i.test(ua)) name = 'Windows PC';
    else if (/Mac/i.test(ua)) name = 'Mac';
    else if (/Linux/i.test(ua)) name = 'Linux PC';
    return { isMobile, name };
  }

  function toast(msg, type = 'info', duration = 3200) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('toastContainer').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  // ===== Persistent State =====
  const deviceInfo = detectDevice();
  let savedId = sanitizeId(localStorage.getItem('desklink_id'));
  if (savedId.length < 9 || savedId.length > 10) {
    savedId = generate10DigitId();
    localStorage.setItem('desklink_id', savedId);
  }

  const state = {
    myId: savedId,
    deviceToken: localStorage.getItem('desklink_token') || (Math.random().toString(36).slice(2) + Date.now().toString(36)),
    deviceName: localStorage.getItem('desklink_name') || deviceInfo.name,
    deviceType: (deviceInfo.isMobile || isAndroidApp) ? 'mobile' : 'desktop',
    quality: localStorage.getItem('desklink_quality') || 'auto',
    autoAccept: localStorage.getItem('desklink_auto_accept') !== '0',
    unattendedEnabled: localStorage.getItem('desklink_unattended') === '1',
    unattendedHash: localStorage.getItem('desklink_unattended_hash') || null,
    shareMode: isAndroidApp ? 'screen' : (localStorage.getItem('desklink_share_mode') || (navigator.mediaDevices?.getDisplayMedia ? 'screen' : 'camera-rear')),
    recents: JSON.parse(localStorage.getItem('desklink_recents') || '[]'),
    pendingAutoConnectId: null,

    signalingReady: false,

    // Active WebRTC session
    inSession: false,
    role: null, // 'host' | 'viewer'
    sessionId: null,
    peerId: null,
    peerName: '',
    peerIsNativeAndroid: false,
    permissions: { control: true, audio: true, fileTransfer: true, chat: true },
    pc: null,
    dc: null,
    pendingIce: [],
    localStream: null,
    currentSourceMode: 'screen',
    statsTimer: null,
    canvasPumpTimer: null,
    dcFrameTimer: null,
    dcFallbackCheckTimer: null,
    relayFrameTimer: null,
    relayFallbackCheckTimer: null,
    relayStreamingActive: false,
    lastRelaySentAt: 0,
    lastNativeDataUrl: null,
    remoteApps: [],
    pendingIncoming: null, // { fromId, fromName, fromDeviceType, sessionId }
    pendingOutgoing: null, // { targetId, sessionId, timer }

    // UI tools
    activeTool: 'pointer', // 'pointer' | 'draw'
    isDrawing: false,
    lastNormPt: null,
    pointerStartPt: null,
    pointerStartTime: 0,
    unreadChats: 0,
    audioEnabled: false,

    // File receive buffer
    rxFile: null,

    // PWA install prompt
    deferredInstallPrompt: null
  };

  localStorage.setItem('desklink_token', state.deviceToken);

  const ICE_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      {
        urls: [
          'turn:turn.evan-brass.net',
          'turn:turn.evan-brass.net?transport=tcp',
          'turns:turn.evan-brass.net:443?transport=tcp'
        ],
        username: 'user',
        credential: 'password'
      }
    ],
    iceCandidatePoolSize: 4
  };

  // ===== Status Pill =====
  function setServerStatus(online, text) {
    state.signalingReady = online;
    const dot = $('serverStatus').querySelector('.dot');
    dot.className = 'dot ' + (online ? 'online' : 'offline');
    $('serverStatusText').textContent = text;
    if (online && state.pendingAutoConnectId && !state.inSession && !state.pendingOutgoing) {
      const idToCall = state.pendingAutoConnectId;
      state.pendingAutoConnectId = null;
      initiateConnection(idToCall);
    }
  }

  // ===== Dual-Channel Zero-Error Signaling Client =====
  // 1. Local WebSocket (server.js) if /api/info reports wsEnabled: true
  // 2. Global: EMQX MQTT-over-WSS (primary, no payload limit) + Port-443 ntfy.sh SSE/POST (backup)
  const SignalingClient = {
    mode: null, // 'ws' | 'global'
    ws: null,
    sse: null,
    mqttClient: null,
    mqttConnected: false,
    sseConnected: false,
    onMsgHandler: null,
    stopped: false,
    ntfyPrefix: 'dl-sig-ahmad-v2-',
    mqttPrefix: 'desklink/v2/inbox/',
    iceBuffer: new Map(), // targetId -> { sessionId, candidates: [], timer }
    chunkMap: new Map(), // cid -> { parts: [], count: 0, total }
    seenIds: new Set(),
    peerHasMqtt: new Map(), // peerId -> boolean

    onMessage(fn) {
      this.onMsgHandler = fn;
    },

    updateGlobalStatus() {
      if (this.mode !== 'global') return;
      if (this.mqttConnected || this.sseConnected) {
        setServerStatus(true, 'Ready · Global P2P');
      } else {
        setServerStatus(false, 'Connecting...');
      }
    },

    dispatch(msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.__chunk && msg.cid) {
        let entry = this.chunkMap.get(msg.cid);
        if (!entry) {
          entry = { parts: new Array(msg.total), count: 0, total: msg.total };
          this.chunkMap.set(msg.cid, entry);
        }
        if (entry.parts[msg.idx] === undefined) {
          entry.parts[msg.idx] = msg.data;
          entry.count++;
        }
        if (entry.count >= entry.total) {
          this.chunkMap.delete(msg.cid);
          try {
            const full = JSON.parse(entry.parts.join(''));
            this.dispatch(full);
          } catch {}
        }
        return;
      }

      if (msg._mid) {
        if (this.seenIds.has(msg._mid)) return;
        this.seenIds.add(msg._mid);
        if (this.seenIds.size > 200) {
          const first = this.seenIds.values().next().value;
          this.seenIds.delete(first);
        }
      }

      if (msg.fromId && typeof msg.hasMqtt === 'boolean') {
        this.peerHasMqtt.set(sanitizeId(msg.fromId), msg.hasMqtt);
      }

      if (this.onMsgHandler) {
        this.onMsgHandler(msg);
      }
    },

    async start() {
      this.stop();
      this.stopped = false;
      setServerStatus(false, 'Connecting...');

      // Step 1: Probe same-origin /api/info for local Node.js WebSocket server
      if (location.hostname !== 'appassets.androidplatform.net') {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 1500);
          const res = await fetch('/api/info', { signal: ctrl.signal, cache: 'no-store' });
          clearTimeout(t);
          if (res.ok) {
            const info = await res.json();
            if (info && info.wsEnabled) {
              this.connectLocalWs();
              return;
            }
          }
        } catch {}
      }

      // Step 2: Connect EMQX MQTT-WSS (shared primary broker so peers never split-brain); only start ntfy SSE if MQTT is offline
      this.mode = 'global';
      const mqttOk = await this.connectMqtt('wss://broker.emqx.io:8084/mqtt', 4500);
      if (!mqttOk && !this.stopped) {
        const hiveOk = await this.connectMqtt('wss://broker.hivemq.com:8884/mqtt', 3500);
        if (!hiveOk && !this.stopped) {
          this.connectNtfySse();
        }
      }
    },

    stop() {
      this.stopped = true;
      this.mqttConnected = false;
      this.sseConnected = false;
      if (this.ws) { try { this.ws.close(); } catch {} this.ws = null; }
      if (this.mqttClient) { try { this.mqttClient.end(true); } catch {} this.mqttClient = null; }
      if (this.sse) { try { this.sse.close(); } catch {} this.sse = null; }
      setServerStatus(false, 'Signed out');
    },

    connectLocalWs() {
      this.mode = 'ws';
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${location.host}`);
      this.ws = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({
          type: 'register',
          id: state.myId,
          deviceToken: state.deviceToken,
          deviceName: state.deviceName,
          deviceType: state.deviceType,
          unattendedEnabled: state.unattendedEnabled,
          unattendedHash: state.unattendedHash
        }));
      };

      ws.onmessage = (event) => {
        let msg;
        try { msg = JSON.parse(event.data); } catch { return; }

        if (msg.type === 'registered') {
          state.myId = msg.id;
          localStorage.setItem('desklink_id', msg.id);
          $('myAddressId').textContent = formatId(msg.id);
          setServerStatus(true, `Ready · Local WS (${msg.onlineCount})`);
          return;
        }
        if (msg.type === 'relay' && msg.payload) {
          this.dispatch(msg.payload);
          return;
        }
        if (msg.type === 'relay-error') {
          if (state.pendingOutgoing && state.pendingOutgoing.targetId === msg.toId) {
            clearTimeout(state.pendingOutgoing.timer);
            state.pendingOutgoing = null;
            $('pendingModal').classList.add('hidden');
            toast(msg.message || 'Remote device is offline.', 'error');
          }
          return;
        }
      };

      ws.onclose = () => {
        if (this.stopped) return;
        setServerStatus(false, 'Reconnecting...');
        setTimeout(() => {
          if (!this.stopped && this.mode === 'ws') this.connectLocalWs();
        }, 2500);
      };

      ws.onerror = () => {
        try { ws.close(); } catch {}
      };
    },

    connectMqtt(brokerUrl = 'wss://broker.emqx.io:8084/mqtt', timeoutMs = 4000) {
      return new Promise((resolve) => {
        if (typeof window.mqtt === 'undefined') {
          resolve(false);
          return;
        }
        const clientId = 'dl-' + state.myId + '-' + Math.random().toString(36).slice(2, 7);
        let client;
        let settled = false;
        try {
          client = window.mqtt.connect(brokerUrl, {
            clientId,
            clean: true,
            connectTimeout: timeoutMs,
            reconnectPeriod: 0, // Never spam errors if blocked on a network
            keepalive: 20
          });
        } catch {
          resolve(false);
          return;
        }

        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            try { client.end(true); } catch {}
            resolve(false);
          }
        }, timeoutMs);

        let hasConnectedOnce = false;
        const inboxTopic = this.mqttPrefix + sanitizeId(state.myId);

        client.on('connect', () => {
          client.subscribe(inboxTopic, { qos: 0 }, (err) => {
            if (!err) {
              hasConnectedOnce = true;
              this.mqttClient = client;
              this.mqttConnected = true;
              client.options.reconnectPeriod = 4000;
              this.updateGlobalStatus();
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                resolve(true);
              }
            }
          });
        });

        client.on('message', (_topic, payloadBuf) => {
          try {
            const payload = JSON.parse(payloadBuf.toString());
            this.dispatch(payload);
          } catch {}
        });

        client.on('offline', () => {
          if (this.mqttClient === client) {
            this.mqttConnected = false;
            this.updateGlobalStatus();
          }
        });

        client.on('close', () => {
          if (this.mqttClient === client) {
            this.mqttConnected = false;
            this.updateGlobalStatus();
          }
        });

        client.on('error', () => {
          if (!hasConnectedOnce) {
            try { client.end(true); } catch {}
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve(false);
            }
          } else if (this.mqttClient === client) {
            this.mqttConnected = false;
            this.updateGlobalStatus();
          }
        });
      });
    },

    connectNtfySse() {
      if (this.sse) {
        try { this.sse.close(); } catch {}
      }
      const topic = this.ntfyPrefix + sanitizeId(state.myId);
      const sse = new EventSource(`https://ntfy.sh/${topic}/sse`);
      this.sse = sse;

      sse.onopen = () => {
        this.sseConnected = true;
        this.updateGlobalStatus();
      };

      sse.onmessage = (event) => {
        try {
          const envelope = JSON.parse(event.data);
          if (envelope && envelope.event === 'message' && typeof envelope.message === 'string') {
            const payload = JSON.parse(envelope.message);
            this.dispatch(payload);
          }
        } catch {}
      };

      sse.onerror = () => {
        this.sseConnected = false;
        this.updateGlobalStatus();
        if (this.mqttConnected) {
          try { sse.close(); } catch {}
          return;
        }
        if (sse.readyState === EventSource.CLOSED) {
          setTimeout(() => {
            if (!this.stopped && this.mode === 'global' && !this.mqttConnected) this.connectNtfySse();
          }, 8000);
        }
      };
    },

    async postNtfy(targetId, msg) {
      const topic = this.ntfyPrefix + sanitizeId(targetId);
      const raw = JSON.stringify(msg);
      const CHUNK_LIMIT = 1500;
      if (raw.length <= CHUNK_LIMIT) {
        try {
          const res = await fetch(`https://ntfy.sh/${topic}`, {
            method: 'POST',
            body: raw
          });
          return res.ok;
        } catch {
          return false;
        }
      }

      const total = Math.ceil(raw.length / CHUNK_LIMIT);
      const cid = Math.random().toString(36).slice(2, 10);
      for (let i = 0; i < total; i++) {
        const chunkPayload = JSON.stringify({
          __chunk: true,
          cid,
          idx: i,
          total,
          data: raw.slice(i * CHUNK_LIMIT, (i + 1) * CHUNK_LIMIT)
        });
        try {
          const res = await fetch(`https://ntfy.sh/${topic}`, {
            method: 'POST',
            body: chunkPayload
          });
          if (!res.ok) return false;
        } catch {
          return false;
        }
        if (i + 1 < total) {
          await new Promise((r) => setTimeout(r, 80));
        }
      }
      return true;
    },

    async deliverGlobal(clean, msg) {
      let ok = false;
      const peerCanMqtt = this.peerHasMqtt.get(clean);

      if (this.mqttClient && this.mqttConnected) {
        this.mqttClient.publish(this.mqttPrefix + clean, JSON.stringify(msg), { qos: 0 });
        ok = true;
      }

      // Mirror over ntfy if peer doesn't have MQTT or for initial handshake / fallback
      if (!ok || peerCanMqtt !== true) {
        const ntfyOk = await this.postNtfy(clean, msg);
        ok = ok || ntfyOk;
      }
      return ok;
    },

    async sendTo(targetId, payload) {
      const clean = sanitizeId(targetId);
      const msg = {
        ...payload,
        fromId: state.myId,
        hasMqtt: this.mqttConnected,
        _mid: Math.random().toString(36).slice(2, 10)
      };

      if (this.mode === 'ws' && this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'relay', toId: clean, payload: msg }));
        return true;
      }

      // Batch ICE candidates to avoid rapid bursts on HTTPS fallback
      if (payload.type === 'rtc-ice' && payload.candidate) {
        let entry = this.iceBuffer.get(clean);
        if (!entry) {
          entry = { sessionId: payload.sessionId, candidates: [], timer: null };
          this.iceBuffer.set(clean, entry);
        }
        entry.candidates.push(payload.candidate);
        if (!entry.timer) {
          entry.timer = setTimeout(() => {
            const batch = entry.candidates.splice(0);
            entry.timer = null;
            if (batch.length) {
              this.deliverGlobal(clean, {
                type: 'rtc-ice-batch',
                sessionId: entry.sessionId,
                candidates: batch,
                fromId: state.myId,
                hasMqtt: this.mqttConnected,
                _mid: Math.random().toString(36).slice(2, 10)
              });
            }
          }, 180);
        }
        return true;
      }

      return this.deliverGlobal(clean, msg);
    }
  };

  // ===== PWA Install & Service Worker =====
  if ('serviceWorker' in navigator && !isAndroidApp) {
    navigator.serviceWorker.register('/sw.js?v=22').then((reg) => {
      reg.update().catch(() => {});
    }).catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    $('downloadModal')?.classList.add('hidden');
    toast('DeskLink installed on your phone!', 'success');
  });

  async function triggerPwaInstall() {
    const hintEl = $('pwaInstallHint');
    if (isStandalone) {
      toast('DeskLink Web App is already installed!', 'success', 2800);
      return;
    }
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      if (hintEl) hintEl.classList.add('hidden');
      return;
    }
    const ua = navigator.userAgent || '';
    let msg = 'In Chrome/Edge: tap menu (⋮) → "Install app" or "Add to Home screen".';
    if (/iPhone|iPad/i.test(ua)) {
      msg = 'On iPhone/iPad: tap Share (↑) in Safari → "Add to Home Screen".';
    } else if (/SamsungBrowser/i.test(ua)) {
      msg = 'In Samsung Internet: tap Menu (≡) at bottom-right → "Add page to" → "Home screen" (or tap the + install icon in the address bar).';
    }
    if (hintEl) {
      hintEl.textContent = msg;
      hintEl.classList.remove('hidden');
    }
    toast(msg, 'info', 6000);
  }

  // ===== Native Android Screen Capture & Accessibility Bridge =====
  window.onNativeScreenFrame = (dataUrl) => {
    state.lastNativeDataUrl = dataUrl;
    if (state.inSession && state.role === 'host' && state.currentSourceMode === 'screen') {
      const now = Date.now();
      if (state.dc && state.dc.readyState === 'open') {
        if (now - state.lastRelaySentAt >= 50 && state.dc.bufferedAmount < 48 * 1024) {
          state.lastRelaySentAt = now;
          dcSend({ type: 'dc-frame', dataUrl });
        }
        return;
      }
      if (state.relayStreamingActive) {
        if (now - state.lastRelaySentAt >= 110) {
          state.lastRelaySentAt = now;
          publishRelayFrame(dataUrl);
        }
        return;
      }
    }
    const canvas = $('nativeScreenCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      if (canvas.width !== img.width || canvas.height !== img.height) {
        canvas.width = img.width;
        canvas.height = img.height;
      }
      ctx.drawImage(img, 0, 0);
    };
    img.src = dataUrl;
  };

  window.onNativeScreenStarted = () => {
    if (state.inSession && state.role === 'host') {
      toast('Full phone screen capture active — Home & all apps ready!', 'success', 2600);
    }
  };

  window.onNativeScreenCancelled = () => {
    if (state.inSession && state.role === 'host') {
      toast('Screen share permission was cancelled. Tap Switch Source or allow "Start now".', 'error', 4500);
      const canvas = $('nativeScreenCanvas');
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0F1117';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#FCA5A5';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Permission Cancelled', canvas.width / 2, canvas.height / 2 - 14);
        ctx.fillStyle = '#98A2B3';
        ctx.font = '15px sans-serif';
        ctx.fillText('Tap "Start now" on Android prompt', canvas.width / 2, canvas.height / 2 + 18);
      }
    }
  };

  function refreshAndroidControlBanner() {
    if (!isAndroidApp) return;
    try {
      const enabled = Boolean(window.AndroidBridge.isAccessibilityEnabled());
      $('androidControlBanner').classList.toggle('hidden', enabled);
      if (state.inSession && state.role === 'host') {
        dcSend({ type: 'control-status', enabled });
      }
    } catch {}
  }

  // ===== Recent Devices =====
  function saveRecent(id, name, deviceType = 'mobile') {
    const clean = sanitizeId(id);
    if (!clean || clean === state.myId) return;
    state.recents = state.recents.filter((r) => r.id !== clean);
    state.recents.unshift({ id: clean, name: name || 'Remote Device', deviceType, lastSeen: Date.now() });
    state.recents = state.recents.slice(0, 12);
    localStorage.setItem('desklink_recents', JSON.stringify(state.recents));
    renderRecents();
  }

  function removeRecent(id) {
    state.recents = state.recents.filter((r) => r.id !== id);
    localStorage.setItem('desklink_recents', JSON.stringify(state.recents));
    renderRecents();
  }

  function renderRecents() {
    const container = $('recentList');
    if (!container) return;
    if (!state.recents.length) {
      container.innerHTML = `<div class="empty-state">No recent connections yet. Enter a Remote ID above or scan the QR code on another phone to start.</div>`;
      return;
    }

    container.innerHTML = '';
    state.recents.forEach((item) => {
      const isDesk = item.deviceType === 'desktop';
      const row = document.createElement('div');
      row.className = 'recent-item';
      row.innerHTML = `
        <div class="recent-meta">
          <div class="recent-avatar">${isDesk ? SVG.desktop : SVG.phone}</div>
          <div>
            <div class="recent-name"></div>
            <div class="recent-id">${formatId(item.id)}</div>
          </div>
        </div>
        <div class="recent-actions">
          <button class="btn btn-primary btn-xs btn-quick-connect">Connect</button>
          <button class="icon-btn btn-remove-recent" title="Remove" style="height:28px;min-width:28px;padding:0">${SVG.close}</button>
        </div>
      `;
      row.querySelector('.recent-name').textContent = item.name;
      row.querySelector('.btn-quick-connect').onclick = () => {
        $('remoteIdInput').value = formatId(item.id);
        initiateConnection(item.id);
      };
      row.querySelector('.btn-remove-recent').onclick = () => removeRecent(item.id);
      container.appendChild(row);
    });
  }

  // ===== Connection Initiation (Viewer -> Host) =====
  async function initiateConnection(targetIdRaw) {
    const targetId = sanitizeId(targetIdRaw);
    if (targetId.length < 9 || targetId.length > 10) {
      toast('Please enter a valid 9 or 10-digit DeskLink ID.', 'error');
      return;
    }
    if (targetId === state.myId) {
      toast('You cannot connect to your own device ID.', 'error');
      return;
    }
    if (!state.signalingReady) {
      toast('Still connecting to signaling network. Please wait a second...', 'error');
      return;
    }

    const pwd = $('connectPasswordInput').value.trim();
    const passwordHash = pwd ? await sha256(pwd) : null;
    const sessionId = newSessionId();

    $('pendingTargetText').textContent = `Ringing ${formatId(targetId)}...`;
    $('pendingModal').classList.remove('hidden');

    const timer = setTimeout(() => {
      if (state.pendingOutgoing && state.pendingOutgoing.sessionId === sessionId) {
        $('pendingModal').classList.add('hidden');
        state.pendingOutgoing = null;
        toast('No response. Make sure the other device has DeskLink open.', 'error', 4200);
      }
    }, 25000);

    state.pendingOutgoing = { targetId, sessionId, timer };
    SignalingClient.isFastPolling = true;

    const sent = await SignalingClient.sendTo(targetId, {
      type: 'connect-request',
      sessionId,
      fromName: state.deviceName,
      fromDeviceType: state.deviceType,
      passwordHash
    });

    if (!sent) {
      clearTimeout(timer);
      state.pendingOutgoing = null;
      $('pendingModal').classList.add('hidden');
      toast('Failed to send connection request. Check network.', 'error');
    }
  }

  // ===== Incoming Signaling Message Router =====
  async function handleSignalingMessage(msg) {
    switch (msg.type) {
      case 'connect-request': {
        if (state.inSession) {
          SignalingClient.sendTo(msg.fromId, {
            type: 'connect-rejected',
            sessionId: msg.sessionId,
            reason: 'Remote device is busy in another session.'
          });
          return;
        }

        // Unattended password auto-accept
        if (state.unattendedEnabled && state.unattendedHash && msg.passwordHash) {
          if (msg.passwordHash === state.unattendedHash) {
            const permissions = { control: true, audio: true, fileTransfer: true, chat: true };
            await SignalingClient.sendTo(msg.fromId, {
              type: 'connect-accepted',
              sessionId: msg.sessionId,
              targetName: state.deviceName,
              targetDeviceType: state.deviceType,
              isNativeAndroid: isAndroidApp,
              controlEnabled: isAndroidApp ? Boolean(window.AndroidBridge?.isAccessibilityEnabled?.()) : true,
              permissions
            });
            saveRecent(msg.fromId, msg.fromName, msg.fromDeviceType);
            toast(`Unattended session started by ${msg.fromName}`, 'info');
            await startHostSession(msg.fromId, msg.fromName, msg.sessionId, state.shareMode, permissions);
          } else {
            SignalingClient.sendTo(msg.fromId, {
              type: 'connect-rejected',
              sessionId: msg.sessionId,
              reason: 'Incorrect unattended access password.'
            });
          }
          return;
        }

        const canNativeOrDisplay = isAndroidApp || Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
        const autoMode = canNativeOrDisplay ? state.shareMode : (state.shareMode === 'screen' ? 'camera-rear' : state.shareMode);

        // Auto-Accept incoming connections when Auto mode is enabled (unless password lock is enabled)
        if (state.autoAccept && !state.unattendedEnabled) {
          const permissions = { control: true, audio: true, fileTransfer: true, chat: true };
          await SignalingClient.sendTo(msg.fromId, {
            type: 'connect-accepted',
            sessionId: msg.sessionId,
            targetName: state.deviceName,
            targetDeviceType: state.deviceType,
            isNativeAndroid: isAndroidApp,
            controlEnabled: isAndroidApp ? Boolean(window.AndroidBridge?.isAccessibilityEnabled?.()) : true,
            permissions
          });
          saveRecent(msg.fromId, msg.fromName, msg.fromDeviceType);
          toast(`Auto-connected with ${msg.fromName || 'Remote Device'}`, 'success', 2500);
          await startHostSession(msg.fromId, msg.fromName, msg.sessionId, autoMode, permissions);
          return;
        }

        state.pendingIncoming = msg;
        $('incomingName').textContent = msg.fromName || 'Remote Device';
        $('incomingId').textContent = formatId(msg.fromId);
        $('incomingShareMode').value = autoMode;
        $('incomingModal').classList.remove('hidden');
        if (navigator.vibrate) navigator.vibrate([180, 100, 180]);
        break;
      }

      case 'connect-cancelled': {
        if (state.pendingIncoming && state.pendingIncoming.sessionId === msg.sessionId) {
          $('incomingModal').classList.add('hidden');
          state.pendingIncoming = null;
          toast('Caller cancelled the request.', 'info');
        }
        break;
      }

      case 'connect-accepted': {
        if (!state.pendingOutgoing || state.pendingOutgoing.sessionId !== msg.sessionId) return;
        clearTimeout(state.pendingOutgoing.timer);
        state.pendingOutgoing = null;
        $('pendingModal').classList.add('hidden');
        saveRecent(msg.fromId, msg.targetName, msg.targetDeviceType);
        await startViewerSession(
          msg.fromId,
          msg.targetName,
          msg.sessionId,
          msg.permissions,
          Boolean(msg.isNativeAndroid)
        );
        if (msg.isNativeAndroid && msg.controlEnabled === false) {
          state.warnedControlDisabled = true;
          $('viewerTouchNotice')?.classList.remove('hidden');
          toast('On the remote phone, tap "Enable" on Remote Touch Control so taps & clicks work inside apps.', 'info', 6000);
        } else {
          $('viewerTouchNotice')?.classList.add('hidden');
        }
        break;
      }

      case 'connect-rejected': {
        if (state.pendingOutgoing && state.pendingOutgoing.sessionId === msg.sessionId) {
          clearTimeout(state.pendingOutgoing.timer);
          state.pendingOutgoing = null;
          $('pendingModal').classList.add('hidden');
          toast(msg.reason || 'Connection declined by remote device.', 'error');
        }
        break;
      }

      case 'rtc-offer': {
        // Handle rare race where rtc-offer arrives slightly before connect-accepted
        if (!state.inSession && state.pendingOutgoing && state.pendingOutgoing.sessionId === msg.sessionId) {
          clearTimeout(state.pendingOutgoing.timer);
          state.pendingOutgoing = null;
          $('pendingModal').classList.add('hidden');
          await startViewerSession(msg.fromId, 'Remote Device', msg.sessionId, {
            control: true, audio: true, fileTransfer: true, chat: true
          }, Boolean(msg.isNativeAndroid));
        } else if (msg.isNativeAndroid && !state.peerIsNativeAndroid) {
          state.peerIsNativeAndroid = true;
          $('remoteNavBar').classList.remove('hidden');
          resizeOverlayCanvas();
        }
        if (!state.inSession || state.role !== 'viewer' || !state.pc || msg.sessionId !== state.sessionId) return;
        $('stageOverlayText').textContent = 'Negotiating encrypted P2P media stream...';
        await state.pc.setRemoteDescription(new RTCSessionDescription(msg.offer));
        await flushPendingIce();
        const answer = await state.pc.createAnswer();
        await state.pc.setLocalDescription(answer);
        await SignalingClient.sendTo(msg.fromId, {
          type: 'rtc-answer',
          sessionId: state.sessionId,
          answer: { type: answer.type, sdp: answer.sdp }
        });
        break;
      }

      case 'rtc-answer': {
        if (!state.inSession || state.role !== 'host' || !state.pc || msg.sessionId !== state.sessionId) return;
        await state.pc.setRemoteDescription(new RTCSessionDescription(msg.answer));
        await flushPendingIce();
        break;
      }

      case 'rtc-ice': {
        if (!state.inSession || !state.pc || msg.sessionId !== state.sessionId || !msg.candidate) return;
        if (state.pc.remoteDescription) {
          try { await state.pc.addIceCandidate(new RTCIceCandidate(msg.candidate)); } catch {}
        } else {
          state.pendingIce.push(msg.candidate);
        }
        break;
      }

      case 'rtc-ice-batch': {
        if (!state.inSession || !state.pc || msg.sessionId !== state.sessionId || !Array.isArray(msg.candidates)) return;
        for (const c of msg.candidates) {
          if (!c) continue;
          if (state.pc.remoteDescription) {
            try { await state.pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
          } else {
            state.pendingIce.push(c);
          }
        }
        break;
      }

      case 'need-relay-frames': {
        if (state.role === 'host' && msg.sessionId === state.sessionId) {
          if (msg.active) startRelayFrameHost();
          else stopRelayFrameHost();
        }
        break;
      }

      case 'relay-frame': {
        if (state.role === 'viewer' && msg.sessionId === state.sessionId && msg.dataUrl) {
          const video = $('remoteVideo');
          if (state.peerIsNativeAndroid || !video.videoWidth) {
            const img = $('remoteFallbackImg');
            const wasHidden = img.classList.contains('hidden');
            img.src = msg.dataUrl;
            img.classList.remove('hidden');
            if (wasHidden) img.onload = () => resizeOverlayCanvas();
            $('stageOverlay').classList.add('hidden');
            $('btnTapToPlay').classList.add('hidden');
            $('sessionStats').textContent = 'Relay Stream · Encrypted';
          } else {
            SignalingClient.sendTo(state.peerId, { type: 'need-relay-frames', sessionId: state.sessionId, active: false });
          }
        }
        break;
      }

      case 'control-disabled':
      case 'control-status':
      case 'pointer-tap':
      case 'remote-tap':
      case 'remote-swipe':
      case 'remote-action':
      case 'list-apps':
      case 'apps-list':
      case 'launch-app':
      case 'app-launched':
      case 'host-mode-note':
      case 'type-text':
      case 'open-search':
      case 'file-meta':
      case 'file-chunk-b64':
      case 'file-end':
      case 'draw-seg':
      case 'draw-clear':
      case 'chat':
      case 'clipboard-text': {
        if (state.inSession && msg.sessionId === state.sessionId) {
          handleDataMessage(msg);
        }
        break;
      }

      case 'session-ended': {
        if (state.inSession && (!msg.sessionId || msg.sessionId === state.sessionId)) {
          toast(msg.reason || 'Remote device ended the session.', 'info');
          cleanupSession(false);
        }
        break;
      }
    }
  }

  async function flushPendingIce() {
    while (state.pendingIce.length && state.pc && state.pc.remoteDescription) {
      const c = state.pendingIce.shift();
      try { await state.pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
    }
  }

  // ===== Media Capture (Native Android / Browser Screen / Camera / Board) =====
  function getVideoConstraints() {
    if (state.quality === 'hd') return { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
    if (state.quality === 'mobile') return { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 20 } };
    return { width: { ideal: 1080 }, height: { ideal: 720 }, frameRate: { ideal: 24 } };
  }

  function stopCanvasPump() {
    if (state.canvasPumpTimer) {
      clearInterval(state.canvasPumpTimer);
      state.canvasPumpTimer = null;
    }
  }

  function startCanvasPump(canvas, intervalMs = 100) {
    stopCanvasPump();
    let tick = false;
    const ctx = canvas.getContext('2d');
    // Keep captureStream emitting live frames continuously across Chrome/Safari/WebView
    state.canvasPumpTimer = setInterval(() => {
      if (!state.inSession) {
        stopCanvasPump();
        return;
      }
      tick = !tick;
      ctx.fillStyle = tick ? '#121622' : '#131723';
      ctx.fillRect(canvas.width - 2, canvas.height - 2, 2, 2);
    }, intervalMs);
  }

  function initBoardCanvas(reason = '') {
    const canvas = $('boardSourceCanvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#121622';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#EF443B';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DeskLink Live Board', canvas.width / 2, canvas.height / 2 - 68);
    ctx.fillStyle = '#E5E7EB';
    ctx.font = '18px sans-serif';
    if (reason === 'mobile-browser') {
      ctx.fillText('Phone is using Web Browser (not APK)', canvas.width / 2, canvas.height / 2 - 20);
      ctx.fillStyle = '#98A2B3';
      ctx.font = '16px sans-serif';
      ctx.fillText('Install & open DeskLink Android APK', canvas.width / 2, canvas.height / 2 + 16);
      ctx.fillText('on the target phone to see Home & all apps', canvas.width / 2, canvas.height / 2 + 44);
    } else {
      ctx.fillStyle = '#98A2B3';
      ctx.font = '20px sans-serif';
      ctx.fillText('Tap "Pick Photo / Screenshot" below', canvas.width / 2, canvas.height / 2 + 4);
      ctx.fillText('or draw live from either phone!', canvas.width / 2, canvas.height / 2 + 38);
    }
    startCanvasPump(canvas);
    return canvas.captureStream(15);
  }

  async function acquireMediaStream(mode) {
    stopCanvasPump();
    const vc = getVideoConstraints();
    const browserReason = (!isAndroidApp && deviceInfo.isMobile) ? 'mobile-browser' : '';
    if (mode === 'screen') {
      if (isAndroidApp && window.AndroidBridge?.startScreenCapture) {
        const canvas = $('nativeScreenCanvas');
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0F1117';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#F3F5F9';
        ctx.font = 'bold 24px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Starting Android Screen Share...', canvas.width / 2, canvas.height / 2 - 12);
        ctx.fillStyle = '#98A2B3';
        ctx.font = '16px sans-serif';
        ctx.fillText('Tap "Start now" on the Android popup', canvas.width / 2, canvas.height / 2 + 22);
        startCanvasPump(canvas, 1000);
        window.AndroidBridge.startScreenCapture();
        return { stream: canvas.captureStream(2), actualMode: 'screen' };
      }
      if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
        try {
          const stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              width: { ideal: 1280, max: 1280 },
              height: { ideal: 720, max: 720 },
              frameRate: { ideal: 20, max: 24 },
              cursor: 'always'
            },
            audio: false
          });
          return { stream, actualMode: 'screen' };
        } catch {
          toast('Screen share cancelled or unsupported — switching to Live Board.', 'info', 4000);
          return { stream: initBoardCanvas(browserReason), actualMode: 'board' };
        }
      } else {
        toast('Mobile browsers block full-screen capture. Open DeskLink Android APK on this phone to view & control all apps.', 'info', 5500);
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { ...vc, facingMode: { ideal: 'environment' } },
            audio: false
          });
          return { stream, actualMode: 'camera-rear' };
        } catch {
          return { stream: initBoardCanvas(browserReason), actualMode: 'board' };
        }
      }
    }

    if (mode === 'camera-rear' || mode === 'camera-front') {
      const facing = mode === 'camera-rear' ? 'environment' : 'user';
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { ...vc, facingMode: { ideal: facing } },
          audio: false
        });
        return { stream, actualMode: mode };
      } catch {
        toast('Camera permission denied — open DeskLink Android APK to share your screen & apps.', 'error', 4500);
        return { stream: initBoardCanvas(browserReason), actualMode: 'board' };
      }
    }

    return { stream: initBoardCanvas(browserReason), actualMode: 'board' };
  }

  function sourceModeLabel(mode) {
    if (mode === 'screen') return 'Screen';
    if (mode === 'camera-rear') return 'Rear Camera';
    if (mode === 'camera-front') return 'Front Camera';
    return 'Photo / Board';
  }

  function preferCompatibleVideoCodec(pc) {
    try {
      if (typeof RTCRtpSender === 'undefined' || !RTCRtpSender.getCapabilities) return;
      const caps = RTCRtpSender.getCapabilities('video');
      if (!caps || !caps.codecs) return;
      const vp8 = caps.codecs.filter((c) => c.mimeType.toLowerCase() === 'video/vp8');
      const h264 = caps.codecs.filter((c) => c.mimeType.toLowerCase() === 'video/h264');
      const rest = caps.codecs.filter((c) => {
        const m = c.mimeType.toLowerCase();
        return m !== 'video/vp8' && m !== 'video/h264';
      });
      const ordered = [...vp8, ...h264, ...rest];
      pc.getTransceivers().forEach((t) => {
        if (t.sender?.track?.kind === 'video' && typeof t.setCodecPreferences === 'function') {
          t.setCodecPreferences(ordered);
        }
      });
    } catch {}
  }

  function captureHostFrameDataUrl(video, canvas, ctx, maxW, quality) {
    if (isAndroidApp && state.currentSourceMode === 'screen' && state.lastNativeDataUrl) {
      return state.lastNativeDataUrl;
    }
    if (!video.videoWidth || !video.videoHeight) return null;
    const scale = video.videoWidth > maxW ? (maxW / video.videoWidth) : 1;
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  }

  function startDcFrameFallbackHost() {
    stopDcFrameFallbackHost();
    const video = $('remoteVideo');
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    state.dcFrameTimer = setInterval(() => {
      if (!state.inSession || state.role !== 'host' || !state.dc || state.dc.readyState !== 'open') {
        stopDcFrameFallbackHost();
        return;
      }
      if (state.dc.bufferedAmount > 256 * 1024) return;
      const dataUrl = captureHostFrameDataUrl(video, c, ctx, 540, 0.55);
      if (dataUrl) dcSend({ type: 'dc-frame', dataUrl });
    }, 125);
  }

  function stopDcFrameFallbackHost() {
    if (state.dcFrameTimer) {
      clearInterval(state.dcFrameTimer);
      state.dcFrameTimer = null;
    }
  }

  function scheduleViewerDcFallbackCheck() {
    clearTimeout(state.dcFallbackCheckTimer);
    state.dcFallbackCheckTimer = setTimeout(() => {
      if (!state.inSession || state.role !== 'viewer') return;
      const video = $('remoteVideo');
      if (!video.videoWidth && state.dc && state.dc.readyState === 'open') {
        dcSend({ type: 'need-dc-frames', active: true });
      }
    }, 3200);
  }

  function publishRelayFrame(dataUrl) {
    if (!dataUrl || !state.peerId) return;
    if (SignalingClient.mqttClient && SignalingClient.mqttConnected) {
      SignalingClient.mqttClient.publish(
        SignalingClient.mqttPrefix + sanitizeId(state.peerId),
        JSON.stringify({
          type: 'relay-frame',
          sessionId: state.sessionId,
          dataUrl,
          fromId: state.myId,
          _mid: Math.random().toString(36).slice(2, 10)
        }),
        { qos: 0 }
      );
    }
  }

  function startRelayFrameHost() {
    stopRelayFrameHost();
    state.relayStreamingActive = true;
    const video = $('remoteVideo');
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    state.relayFrameTimer = setInterval(() => {
      if (!state.inSession || state.role !== 'host' || !state.peerId) {
        stopRelayFrameHost();
        return;
      }
      // Native Android pushes frames directly inside onNativeScreenFrame without timer throttling
      if (isAndroidApp && state.currentSourceMode === 'screen') return;
      const dataUrl = captureHostFrameDataUrl(video, c, ctx, 640, 0.48);
      if (dataUrl) publishRelayFrame(dataUrl);
    }, 250);
  }

  function stopRelayFrameHost() {
    state.relayStreamingActive = false;
    if (state.relayFrameTimer) {
      clearInterval(state.relayFrameTimer);
      state.relayFrameTimer = null;
    }
  }

  function scheduleViewerRelayFallback() {
    clearTimeout(state.relayFallbackCheckTimer);
    state.relayFallbackCheckTimer = setTimeout(() => {
      if (!state.inSession || state.role !== 'viewer') return;
      const video = $('remoteVideo');
      const img = $('remoteFallbackImg');
      const hasImg = img && !img.classList.contains('hidden');
      const needsNativeFeed = state.peerIsNativeAndroid && !hasImg && (!state.dc || state.dc.readyState !== 'open');
      if ((!video.videoWidth && !hasImg && state.peerId) || (needsNativeFeed && state.peerId)) {
        $('stageOverlayText').textContent = 'Switching to Mobile Data / Relay Stream...';
        SignalingClient.sendTo(state.peerId, {
          type: 'need-relay-frames',
          sessionId: state.sessionId,
          active: true
        });
      }
    }, 1500);
  }

  // ===== Native WebRTC PeerConnection & DataChannel =====
  function createPeerConnection(targetId, sessionId) {
    const pc = new RTCPeerConnection(ICE_CONFIG);
    state.pendingIce = [];

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        const serialized = e.candidate.toJSON ? e.candidate.toJSON() : {
          candidate: e.candidate.candidate,
          sdpMid: e.candidate.sdpMid,
          sdpMLineIndex: e.candidate.sdpMLineIndex
        };
        SignalingClient.sendTo(targetId, {
          type: 'rtc-ice',
          sessionId,
          candidate: serialized
        });
      }
    };

    const handleConnUpdate = () => {
      const st = pc.connectionState || pc.iceConnectionState;
      const ice = pc.iceConnectionState;
      if (st === 'connected' || ice === 'connected' || ice === 'completed') {
        const video = $('remoteVideo');
        if (state.role === 'host' || video.videoWidth > 0) {
          $('stageOverlay').classList.add('hidden');
        }
        toast('Encrypted P2P connection active!', 'success', 2200);
      } else if (ice === 'checking' || st === 'connecting') {
        $('stageOverlayText').textContent = 'Connecting across network...';
      } else if (st === 'failed' || ice === 'failed') {
        const img = $('remoteFallbackImg');
        const hasImg = img && !img.classList.contains('hidden');
        if (state.role === 'viewer' && state.peerId && !hasImg) {
          $('sessionStats').textContent = 'Relay Stream · Active';
          $('stageOverlayText').textContent = 'Switching to Mobile Data Relay Stream...';
          SignalingClient.sendTo(state.peerId, {
            type: 'need-relay-frames',
            sessionId: state.sessionId,
            active: true
          });
          toast('Direct P2P blocked — using encrypted Relay Stream.', 'info', 3000);
        } else if (!hasImg) {
          $('sessionStats').textContent = 'Connection failed — retry';
          $('stageOverlay').classList.remove('hidden');
          $('stageOverlayText').textContent = 'Direct P2P blocked between these two networks. Connect both devices to Wi-Fi or add a TURN server.';
          toast('P2P connection failed (network/firewall).', 'error', 4000);
        }
      } else if (st === 'disconnected' || ice === 'disconnected') {
        $('sessionStats').textContent = 'Reconnecting P2P...';
      }
    };

    pc.onconnectionstatechange = handleConnUpdate;
    pc.oniceconnectionstatechange = handleConnUpdate;

    pc.ontrack = (e) => {
      const video = $('remoteVideo');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      const stream = (e.streams && e.streams[0]) ? e.streams[0] : new MediaStream([e.track]);
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      // Keep muted for guaranteed mobile autoplay; user can toggle Audio button later
      video.muted = true;
      const tryPlay = () => {
        video.play().then(() => {
          $('btnTapToPlay').classList.add('hidden');
        }).catch(() => {
          $('stageOverlay').classList.remove('hidden');
          $('stageOverlayText').textContent = 'Remote screen ready — tap below to view';
          $('btnTapToPlay').classList.remove('hidden');
        });
      };

      video.onloadedmetadata = () => {
        if (video.videoWidth > 0) {
          $('remoteFallbackImg').classList.add('hidden');
          $('stageOverlay').classList.add('hidden');
          $('btnTapToPlay').classList.add('hidden');
          resizeOverlayCanvas();
          dcSend({ type: 'need-dc-frames', active: false });
          SignalingClient.sendTo(state.peerId, { type: 'need-relay-frames', sessionId: state.sessionId, active: false });
        }
      };
      video.onplaying = video.onloadedmetadata;

      if (e.track.kind === 'video') {
        tryPlay();
        scheduleViewerDcFallbackCheck();
      }
    };

    pc.ondatachannel = (e) => {
      setupDataChannel(e.channel);
    };

    return pc;
  }

  function setupDataChannel(dc) {
    state.dc = dc;
    dc.binaryType = 'arraybuffer';

    dc.onopen = () => {
      const sys = document.createElement('div');
      sys.className = 'chat-system';
      sys.textContent = 'Encrypted DataChannel connected.';
      $('chatMessages').appendChild(sys);
      if (state.role === 'viewer') {
        scheduleViewerDcFallbackCheck();
      }
    };

    dc.onmessage = (e) => {
      if (typeof e.data === 'string') {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        handleDataMessage(msg);
      } else if (e.data instanceof ArrayBuffer) {
        handleIncomingFileChunk(e.data);
      }
    };

    dc.onclose = () => {
      if (state.dc === dc) state.dc = null;
      if (state.inSession && state.pc && state.pc.connectionState === 'closed') {
        toast('Session closed.', 'info');
        cleanupSession(false);
      }
    };
  }

  function dcSend(obj) {
    if (state.dc && state.dc.readyState === 'open') {
      try {
        state.dc.send(JSON.stringify(obj));
        return;
      } catch {}
    }
    if (state.inSession && state.peerId) {
      const relayTypes = [
        'control-disabled', 'control-status', 'pointer-tap', 'remote-tap', 'remote-swipe', 'remote-action',
        'list-apps', 'apps-list', 'launch-app', 'app-launched', 'host-mode-note',
        'type-text', 'open-search',
        'file-meta', 'file-chunk-b64', 'file-end',
        'draw-seg', 'draw-clear', 'chat', 'clipboard-text'
      ];
      if (relayTypes.includes(obj.type)) {
        SignalingClient.sendTo(state.peerId, { ...obj, sessionId: state.sessionId });
      }
    }
  }

  async function startHostSession(callerId, callerName, sessionId, chosenMode, permissions) {
    state.inSession = true;
    state.role = 'host';
    state.peerId = callerId;
    state.peerName = callerName;
    state.sessionId = sessionId;
    state.peerIsNativeAndroid = false;
    state.permissions = permissions;

    enterSessionUI('SHARING', callerName);
    $('remoteNavBar').classList.add('hidden');

    const { stream, actualMode } = await acquireMediaStream(chosenMode);
    state.localStream = stream;
    state.currentSourceMode = actualMode;
    updateHostSourceUI(actualMode);

    const video = $('remoteVideo');
    video.srcObject = stream;
    video.muted = true;
    video.play().catch(() => {});
    $('stageOverlay').classList.add('hidden');

    const vTrack = stream.getVideoTracks()[0];
    if (vTrack) {
      vTrack.onended = () => {
        if (state.inSession && state.currentSourceMode === 'screen') {
          toast('Screen sharing stopped.', 'info');
          cleanupSession(true);
        }
      };
    }

    const pc = createPeerConnection(callerId, sessionId);
    state.pc = pc;
    stream.getTracks().forEach((track) => {
      const sender = pc.addTrack(track, stream);
      if (isAndroidApp && actualMode === 'screen' && track.kind === 'video' && sender.getParameters) {
        try {
          const p = sender.getParameters();
          if (!p.encodings || !p.encodings.length) p.encodings = [{}];
          p.encodings[0].maxBitrate = 120000;
          sender.setParameters(p).catch(() => {});
        } catch {}
      }
    });
    preferCompatibleVideoCodec(pc);

    const dc = pc.createDataChannel('desklink-data', { ordered: true });
    setupDataChannel(dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await SignalingClient.sendTo(callerId, {
      type: 'rtc-offer',
      sessionId,
      isNativeAndroid: isAndroidApp,
      offer: { type: offer.type, sdp: offer.sdp }
    });

    if (actualMode === 'board' && !isAndroidApp && deviceInfo.isMobile) {
      setTimeout(() => {
        if (state.inSession && state.role === 'host') {
          dcSend({ type: 'host-mode-note', mode: 'board', isMobileBrowser: true });
        }
      }, 900);
    }

    startStatsPolling();
  }

  async function startViewerSession(targetId, targetName, sessionId, permissions, peerIsNativeAndroid = false) {
    state.inSession = true;
    state.role = 'viewer';
    state.peerId = targetId;
    state.peerName = targetName;
    state.sessionId = sessionId;
    state.peerIsNativeAndroid = peerIsNativeAndroid;
    state.permissions = permissions || { control: true, audio: true, fileTransfer: true, chat: true };

    enterSessionUI('VIEWING', targetName);
    $('stageOverlayText').textContent = 'Accepted! Waiting for host to share screen...';
    $('hostBanner').classList.add('hidden');
    $('hostBoardBar').classList.add('hidden');
    $('remoteNavBar').classList.toggle('hidden', !peerIsNativeAndroid);
    resizeOverlayCanvas();

    state.pc = createPeerConnection(targetId, sessionId);
    scheduleViewerRelayFallback();
    startStatsPolling();
  }

  async function switchHostSource() {
    if (state.role !== 'host' || !state.pc) return;
    if (isAndroidApp && state.currentSourceMode === 'screen' && window.AndroidBridge?.stopScreenCapture) {
      try { window.AndroidBridge.stopScreenCapture(); } catch {}
    }

    const order = ['screen', 'camera-rear', 'camera-front', 'board'];
    const nextMode = order[(order.indexOf(state.currentSourceMode) + 1) % order.length];

    const { stream, actualMode } = await acquireMediaStream(nextMode);
    const newVideoTrack = stream.getVideoTracks()[0];
    const sender = state.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
    if (sender && newVideoTrack) {
      await sender.replaceTrack(newVideoTrack);
    }

    if (state.localStream) {
      state.localStream.getTracks().forEach((t) => t.stop());
    }
    state.localStream = stream;
    state.currentSourceMode = actualMode;
    $('remoteVideo').srcObject = stream;
    updateHostSourceUI(actualMode);
    toast(`Switched to ${sourceModeLabel(actualMode)}`, 'success', 2000);
  }

  function updateHostSourceUI(mode) {
    $('hostBanner').classList.remove('hidden');
    $('hostSourceLabel').textContent = sourceModeLabel(mode);
    $('hostBoardBar').classList.toggle('hidden', mode !== 'board');
  }

  function enterSessionUI(badgeText, peerName) {
    $('homeView').classList.add('hidden');
    $('mainTopbar').classList.add('hidden');
    $('sessionView').classList.remove('hidden');
    $('sessionRoleBadge').textContent = badgeText;
    $('sessionPeerName').textContent = peerName;
    $('sessionStats').textContent = 'Connecting P2P...';
    $('stageOverlay').classList.remove('hidden');
    $('stageOverlayText').textContent = 'Establishing encrypted WebRTC video stream...';
    $('chatMessages').innerHTML = `<div class="chat-system">Encrypted P2P session with ${peerName}.</div>`;
    state.unreadChats = 0;
    updateUnreadBadge();
    resizeOverlayCanvas();
  }

  function cleanupSession(notifyPeer = true) {
    if (notifyPeer && state.peerId) {
      SignalingClient.sendTo(state.peerId, {
        type: 'session-ended',
        sessionId: state.sessionId,
        reason: 'Remote device ended the session.'
      });
    }
    stopCanvasPump();
    stopDcFrameFallbackHost();
    stopRelayFrameHost();
    clearTimeout(state.dcFallbackCheckTimer);
    clearTimeout(state.relayFallbackCheckTimer);
    clearInterval(state.statsTimer);
    state.statsTimer = null;

    if (isAndroidApp && window.AndroidBridge?.stopScreenCapture) {
      try { window.AndroidBridge.stopScreenCapture(); } catch {}
    }

    if (state.dc) {
      try { state.dc.close(); } catch {}
      state.dc = null;
    }
    if (state.pc) {
      try { state.pc.close(); } catch {}
      state.pc = null;
    }
    if (state.localStream) {
      state.localStream.getTracks().forEach((t) => t.stop());
      state.localStream = null;
    }

    $('remoteVideo').srcObject = null;
    $('remoteFallbackImg').src = '';
    $('remoteFallbackImg').classList.add('hidden');
    $('btnTapToPlay').classList.add('hidden');
    clearOverlayCanvas();
    $('remotePointer').classList.add('hidden');
    $('remoteNavBar').classList.add('hidden');
    $('viewerBrowserNotice')?.classList.add('hidden');
    $('viewerTouchNotice')?.classList.add('hidden');
    $('remoteAppsModal')?.classList.add('hidden');
    $('chatDrawer').classList.add('hidden');
    $('sessionView').classList.add('hidden');
    $('mainTopbar').classList.remove('hidden');
    $('homeView').classList.remove('hidden');

    state.inSession = false;
    state.role = null;
    state.peerId = null;
    state.sessionId = null;
    state.peerIsNativeAndroid = false;
    state.lastNativeDataUrl = null;
    state.remoteApps = [];
    state.warnedControlDisabled = false;
    state.pendingIce = [];
    state.rxFile = null;
  }

  function renderRemoteAppsList(filterText = '') {
    const listEl = $('remoteAppsList');
    if (!listEl) return;
    const q = filterText.trim().toLowerCase();
    const items = (state.remoteApps || []).filter((a) =>
      !q || (a.name && a.name.toLowerCase().includes(q)) || (a.pkg && a.pkg.toLowerCase().includes(q))
    );
    if (!items.length) {
      listEl.innerHTML = `<div class="empty-state">${q ? 'No matching apps found.' : 'No launchable apps reported.'}</div>`;
      return;
    }
    listEl.innerHTML = '';
    items.forEach((app) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'remote-app-item';
      btn.innerHTML = `<div class="remote-app-meta"><span class="remote-app-name"></span><span class="remote-app-pkg"></span></div><span class="badge-pill">Open</span>`;
      btn.querySelector('.remote-app-name').textContent = app.name || app.pkg;
      btn.querySelector('.remote-app-pkg').textContent = app.pkg || '';
      btn.onclick = () => {
        dcSend({ type: 'launch-app', pkg: app.pkg, name: app.name });
        $('remoteAppsModal').classList.add('hidden');
        toast(`Opening ${app.name || app.pkg} on remote phone...`, 'info', 2000);
      };
      listEl.appendChild(btn);
    });
  }

  // ===== Live WebRTC Stats =====
  function startStatsPolling() {
    clearInterval(state.statsTimer);
    state.statsTimer = setInterval(async () => {
      const img = $('remoteFallbackImg');
      if (img && !img.classList.contains('hidden') && img.naturalWidth > 0) {
        $('sessionStats').textContent = `${img.naturalWidth}×${img.naturalHeight} · Relay Stream`;
        return;
      }
      if (!state.pc) return;
      try {
        const stats = await state.pc.getStats();
        let fps = 0, w = 0, h = 0, rttMs = null;
        stats.forEach((report) => {
          if ((report.type === 'inbound-rtp' || report.type === 'outbound-rtp') && report.kind === 'video') {
            if (report.framesPerSecond) fps = Math.round(report.framesPerSecond);
            if (report.frameWidth) w = report.frameWidth;
            if (report.frameHeight) h = report.frameHeight;
          }
          if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime != null) {
            rttMs = Math.round(report.currentRoundTripTime * 1000);
          }
        });
        const parts = [];
        if (w && h) parts.push(`${w}×${h}`);
        if (fps) parts.push(`${fps} fps`);
        if (rttMs !== null) parts.push(`${rttMs} ms`);
        const ice = state.pc.iceConnectionState;
        parts.push((ice === 'connected' || ice === 'completed') ? 'P2P Encrypted' : `ICE: ${ice || 'connecting'}`);
        $('sessionStats').textContent = parts.join(' · ');
      } catch {}
    }, 2000);
  }

  // ===== Interactive Overlay (Remote Pointer, Tap/Swipe Control, Drawing) =====
  const overlayCanvas = $('overlayCanvas');
  const overlayCtx = overlayCanvas.getContext('2d');

  function resizeOverlayCanvas() {
    const rect = $('stageContainer').getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    overlayCanvas.width = rect.width;
    overlayCanvas.height = rect.height;
  }
  window.addEventListener('resize', resizeOverlayCanvas);

  function getRenderedVideoRect() {
    const video = $('remoteVideo');
    const img = $('remoteFallbackImg');
    const stage = $('stageContainer').getBoundingClientRect();
    const useImg = img && !img.classList.contains('hidden') && img.naturalWidth > 0;
    const vw = useImg ? img.naturalWidth : (video.videoWidth || stage.width);
    const vh = useImg ? img.naturalHeight : (video.videoHeight || stage.height);
    const videoRatio = vw / vh;
    const stageRatio = stage.width / stage.height;

    let drawW, drawH, offsetX, offsetY;
    if (stageRatio > videoRatio) {
      drawH = stage.height;
      drawW = drawH * videoRatio;
      offsetX = (stage.width - drawW) / 2;
      offsetY = 0;
    } else {
      drawW = stage.width;
      drawH = drawW / videoRatio;
      offsetX = 0;
      offsetY = (stage.height - drawH) / 2;
    }
    return { offsetX, offsetY, drawW, drawH, stageLeft: stage.left, stageTop: stage.top };
  }

  function clientToNorm(clientX, clientY) {
    const r = getRenderedVideoRect();
    const x = (clientX - r.stageLeft - r.offsetX) / r.drawW;
    const y = (clientY - r.stageTop - r.offsetY) / r.drawH;
    return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
  }

  function normToStage(nx, ny) {
    const r = getRenderedVideoRect();
    return { x: r.offsetX + nx * r.drawW, y: r.offsetY + ny * r.drawH };
  }

  function showRemotePointer(nx, ny) {
    const pt = normToStage(nx, ny);
    const el = $('remotePointer');
    el.style.left = `${pt.x}px`;
    el.style.top = `${pt.y}px`;
    el.classList.remove('hidden');
  }

  function spawnTapRipple(nx, ny) {
    const pt = normToStage(nx, ny);
    const rip = document.createElement('div');
    rip.className = 'tap-ripple';
    rip.style.left = `${pt.x}px`;
    rip.style.top = `${pt.y}px`;
    $('stageContainer').appendChild(rip);
    setTimeout(() => rip.remove(), 600);
  }

  function drawSegment(x1, y1, x2, y2, color = '#EF443B') {
    const p1 = normToStage(x1, y1);
    const p2 = normToStage(x2, y2);
    overlayCtx.strokeStyle = color;
    overlayCtx.lineWidth = 4;
    overlayCtx.lineCap = 'round';
    overlayCtx.beginPath();
    overlayCtx.moveTo(p1.x, p1.y);
    overlayCtx.lineTo(p2.x, p2.y);
    overlayCtx.stroke();
  }

  function clearOverlayCanvas() {
    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  }

  overlayCanvas.addEventListener('pointerdown', (e) => {
    if (!state.inSession) return;
    overlayCanvas.setPointerCapture(e.pointerId);
    const pt = clientToNorm(e.clientX, e.clientY);

    if (state.activeTool === 'pointer') {
      state.pointerStartPt = pt;
      state.pointerStartTime = Date.now();
      spawnTapRipple(pt.x, pt.y);
      showRemotePointer(pt.x, pt.y);
      dcSend({ type: 'pointer-tap', x: pt.x, y: pt.y });
    } else if (state.activeTool === 'draw') {
      state.isDrawing = true;
      state.lastNormPt = pt;
    }
  });

  overlayCanvas.addEventListener('pointermove', (e) => {
    if (!state.inSession) return;
    const pt = clientToNorm(e.clientX, e.clientY);

    if (state.activeTool === 'pointer' && e.buttons > 0) {
      showRemotePointer(pt.x, pt.y);
      dcSend({ type: 'pointer-move', x: pt.x, y: pt.y });
    } else if (state.activeTool === 'draw' && state.isDrawing && state.lastNormPt) {
      drawSegment(state.lastNormPt.x, state.lastNormPt.y, pt.x, pt.y);
      dcSend({
        type: 'draw-seg',
        x1: state.lastNormPt.x,
        y1: state.lastNormPt.y,
        x2: pt.x,
        y2: pt.y
      });
      state.lastNormPt = pt;
    }
  });

  overlayCanvas.addEventListener('pointerup', (e) => {
    if (state.inSession && state.activeTool === 'pointer' && state.role === 'viewer' && state.pointerStartPt) {
      const endPt = clientToNorm(e.clientX, e.clientY);
      const dist = Math.hypot(endPt.x - state.pointerStartPt.x, endPt.y - state.pointerStartPt.y);
      const dur = Math.max(70, Math.min(350, Date.now() - state.pointerStartTime));
      if (dist < 0.045) {
        dcSend({ type: 'remote-tap', x: endPt.x, y: endPt.y });
      } else {
        dcSend({
          type: 'remote-swipe',
          x1: state.pointerStartPt.x,
          y1: state.pointerStartPt.y,
          x2: endPt.x,
          y2: endPt.y,
          durationMs: dur
        });
      }
    }
    state.pointerStartPt = null;
    state.isDrawing = false;
    state.lastNormPt = null;
  });

  overlayCanvas.addEventListener('pointercancel', () => {
    state.pointerStartPt = null;
    state.isDrawing = false;
    state.lastNormPt = null;
  });

  // ===== DataChannel Messages (Pointer, Control, Draw, Chat, Clipboard, Files) =====
  function handleDataMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'need-dc-frames':
        if (state.role === 'host') {
          if (msg.active) startDcFrameFallbackHost();
          else stopDcFrameFallbackHost();
        }
        break;
      case 'dc-frame':
        if (state.role === 'viewer' && msg.dataUrl) {
          const video = $('remoteVideo');
          if (state.peerIsNativeAndroid || !video.videoWidth) {
            const img = $('remoteFallbackImg');
            const wasHidden = img.classList.contains('hidden');
            img.src = msg.dataUrl;
            img.classList.remove('hidden');
            if (wasHidden) img.onload = () => resizeOverlayCanvas();
            $('stageOverlay').classList.add('hidden');
            $('btnTapToPlay').classList.add('hidden');
          } else {
            dcSend({ type: 'need-dc-frames', active: false });
          }
        }
        break;
      case 'control-disabled':
        if (state.role === 'viewer') {
          $('viewerTouchNotice')?.classList.remove('hidden');
          if (!state.warnedControlDisabled) {
            state.warnedControlDisabled = true;
            toast('On the remote phone, tap "Enable" on Remote Touch Control so taps & swipes work inside all apps.', 'info', 5500);
          }
        }
        break;
      case 'control-status':
        if (state.role === 'viewer') {
          $('viewerTouchNotice')?.classList.toggle('hidden', Boolean(msg.enabled));
          if (msg.enabled) {
            state.warnedControlDisabled = false;
            toast('Remote Touch Control enabled — clicks active!', 'success', 2200);
          }
        }
        break;
      case 'pointer-move':
        showRemotePointer(msg.x, msg.y);
        break;
      case 'pointer-tap':
        showRemotePointer(msg.x, msg.y);
        spawnTapRipple(msg.x, msg.y);
        break;
      case 'remote-tap':
        if (state.role === 'host' && state.permissions.control && isAndroidApp) {
          if (window.AndroidBridge?.isAccessibilityEnabled?.()) {
            const ok = window.AndroidBridge.tap(msg.x, msg.y);
            if (ok === false) dcSend({ type: 'control-disabled' });
          } else {
            dcSend({ type: 'control-disabled' });
          }
        }
        break;
      case 'remote-swipe':
        if (state.role === 'host' && state.permissions.control && isAndroidApp) {
          if (window.AndroidBridge?.isAccessibilityEnabled?.()) {
            window.AndroidBridge.swipe(msg.x1, msg.y1, msg.x2, msg.y2, msg.durationMs || 250);
          } else {
            dcSend({ type: 'control-disabled' });
          }
        }
        break;
      case 'remote-action':
        if (state.role === 'host' && state.permissions.control && isAndroidApp) {
          if (window.AndroidBridge?.isAccessibilityEnabled?.()) {
            window.AndroidBridge.performAction(msg.action);
          } else {
            dcSend({ type: 'control-disabled' });
          }
        }
        break;
      case 'list-apps':
        if (state.role === 'host' && isAndroidApp && window.AndroidBridge?.getLaunchableApps) {
          try {
            const apps = JSON.parse(window.AndroidBridge.getLaunchableApps() || '[]');
            dcSend({ type: 'apps-list', apps });
          } catch {
            dcSend({ type: 'apps-list', apps: [] });
          }
        }
        break;
      case 'apps-list':
        if (state.role === 'viewer') {
          state.remoteApps = Array.isArray(msg.apps) ? msg.apps : [];
          renderRemoteAppsList($('remoteAppsSearch')?.value || '');
        }
        break;
      case 'launch-app':
        if (state.role === 'host' && state.permissions.control && isAndroidApp && msg.pkg && window.AndroidBridge?.launchApp) {
          const ok = window.AndroidBridge.launchApp(msg.pkg);
          dcSend({ type: 'app-launched', ok, name: msg.name || msg.pkg });
        }
        break;
      case 'app-launched':
        if (state.role === 'viewer') {
          if (msg.ok) toast(`Opened ${msg.name} on remote phone`, 'success', 2200);
          else toast(`Could not open ${msg.name}`, 'error', 2800);
        }
        break;
      case 'host-mode-note':
        if (state.role === 'viewer' && msg.mode === 'board' && msg.isMobileBrowser) {
          $('viewerBrowserNotice')?.classList.remove('hidden');
          toast('Remote phone is open in a web browser. Open DeskLink Android APK on that phone to view & control all apps.', 'info', 6000);
        }
        break;
      case 'draw-seg':
        drawSegment(msg.x1, msg.y1, msg.x2, msg.y2, '#FACC15');
        break;
      case 'draw-clear':
        clearOverlayCanvas();
        break;
      case 'chat':
        addChatBubble(msg.text, 'them');
        if ($('chatDrawer').classList.contains('hidden')) {
          state.unreadChats++;
          updateUnreadBadge();
          toast(`${state.peerName}: ${msg.text.slice(0, 50)}`, 'info', 2600);
        }
        break;
      case 'clipboard-text':
        if (state.role === 'host' && isAndroidApp && state.permissions.control) {
          if (window.AndroidBridge?.isAccessibilityEnabled?.() && window.AndroidBridge?.typeText) {
            window.AndroidBridge.typeText(msg.text, false);
          }
        }
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(msg.text).catch(() => {});
        }
        addChatBubble(`Clipboard received:\n${msg.text}`, 'them');
        toast('Text received (typed & copied)!', 'success', 3000);
        break;
      case 'type-text':
        if (state.role === 'host' && isAndroidApp && state.permissions.control) {
          if (window.AndroidBridge?.isAccessibilityEnabled?.() && window.AndroidBridge?.typeText) {
            window.AndroidBridge.typeText(msg.text || '', Boolean(msg.submit));
          } else {
            dcSend({ type: 'control-disabled' });
          }
        }
        break;
      case 'open-search':
        if (state.role === 'host' && state.permissions.control && msg.query) {
          if (isAndroidApp && window.AndroidBridge?.openSearchOrUrl) {
            window.AndroidBridge.openSearchOrUrl(msg.query);
          } else {
            const raw = String(msg.query).trim();
            const url = /^https?:\/\//i.test(raw) ? raw : (!raw.includes(' ') && raw.includes('.') ? `https://${raw}` : `https://www.google.com/search?q=${encodeURIComponent(raw)}`);
            window.open(url, '_blank', 'noopener');
          }
        }
        break;
      case 'file-meta':
        state.rxFile = {
          name: msg.name,
          size: msg.size,
          mime: msg.mime || 'application/octet-stream',
          received: 0,
          chunks: []
        };
        showFileProgress(`Receiving ${msg.name}...`, 0);
        break;
      case 'file-chunk-b64':
        if (state.rxFile && msg.data) {
          const bin = atob(msg.data);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          handleIncomingFileChunk(bytes.buffer);
        }
        break;
      case 'file-end':
        if (state.rxFile) {
          const blob = new Blob(state.rxFile.chunks, { type: state.rxFile.mime });
          const url = URL.createObjectURL(blob);
          addChatFileBubble(state.rxFile.name, state.rxFile.size, url, 'them');
          if ($('chatDrawer').classList.contains('hidden')) {
            state.unreadChats++;
            updateUnreadBadge();
            toast(`File received: ${state.rxFile.name}`, 'success');
          }
          state.rxFile = null;
          hideFileProgress();
        }
        break;
    }
  }

  function handleIncomingFileChunk(buf) {
    if (!state.rxFile) return;
    state.rxFile.chunks.push(buf);
    state.rxFile.received += buf.byteLength;
    const pct = state.rxFile.size ? Math.min(100, Math.round((state.rxFile.received / state.rxFile.size) * 100)) : 100;
    showFileProgress(`Receiving ${state.rxFile.name} (${pct}%)`, pct);
  }

  async function sendFileOverDataChannel(file) {
    if (!state.inSession || !state.peerId) {
      toast('Connect to a remote device first.', 'error');
      return;
    }
    const useDc = Boolean(state.dc && state.dc.readyState === 'open');
    if (!useDc && file.size > 5 * 1024 * 1024) {
      toast('Relay mode supports files up to 5 MB on mobile data.', 'error', 3500);
      return;
    }
    const CHUNK_SIZE = 16384;
    dcSend({ type: 'file-meta', name: file.name, size: file.size, mime: file.type });
    showFileProgress(`Sending ${file.name} (0%)`, 0);

    const buffer = await file.arrayBuffer();
    let offset = 0;
    while (offset < buffer.byteLength) {
      if (useDc && state.dc && state.dc.readyState === 'open') {
        if (state.dc.bufferedAmount > 1024 * 1024) {
          await new Promise((r) => setTimeout(r, 30));
          continue;
        }
        const slice = buffer.slice(offset, offset + CHUNK_SIZE);
        state.dc.send(slice);
        offset += slice.byteLength;
      } else {
        const sliceBytes = new Uint8Array(buffer.slice(offset, offset + CHUNK_SIZE));
        let bin = '';
        for (let i = 0; i < sliceBytes.length; i++) bin += String.fromCharCode(sliceBytes[i]);
        await SignalingClient.sendTo(state.peerId, {
          type: 'file-chunk-b64',
          sessionId: state.sessionId,
          data: btoa(bin)
        });
        offset += sliceBytes.length;
        await new Promise((r) => setTimeout(r, 40));
      }
      const pct = Math.min(100, Math.round((offset / buffer.byteLength) * 100));
      showFileProgress(`Sending ${file.name} (${pct}%)`, pct);
    }

    dcSend({ type: 'file-end' });
    hideFileProgress();
    const localUrl = URL.createObjectURL(file);
    addChatFileBubble(file.name, file.size, localUrl, 'me');
  }

  function showFileProgress(label, pct) {
    $('fileProgressBox').classList.remove('hidden');
    $('fileProgressLabel').textContent = label;
    $('fileProgressFill').style.width = `${pct}%`;
  }

  function hideFileProgress() {
    setTimeout(() => $('fileProgressBox').classList.add('hidden'), 600);
  }

  function addChatBubble(text, who) {
    const el = document.createElement('div');
    el.className = `chat-bubble ${who}`;
    el.textContent = text;
    $('chatMessages').appendChild(el);
    $('chatMessages').scrollTop = $('chatMessages').scrollHeight;
  }

  function addChatFileBubble(name, size, url, who) {
    const kb = size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
    const el = document.createElement('div');
    el.className = `chat-bubble ${who}`;
    el.innerHTML = `<div style="display:flex;align-items:center;gap:6px">${SVG.clip} <strong></strong> (${kb})</div><a class="chat-file-link" download>${SVG.download} Download File</a>`;
    el.querySelector('strong').textContent = name;
    const a = el.querySelector('a');
    a.href = url;
    a.download = name;
    $('chatMessages').appendChild(el);
    $('chatMessages').scrollTop = $('chatMessages').scrollHeight;
  }

  function updateUnreadBadge() {
    const badge = $('chatUnreadBadge');
    if (state.unreadChats > 0) {
      badge.textContent = state.unreadChats > 9 ? '9+' : String(state.unreadChats);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  // ===== UI Event Bindings =====
  function bindEvents() {
    $('myDeviceNameChip').textContent = state.deviceName;
    $('myAddressId').textContent = formatId(state.myId);

    // Native Android remote control accessibility banner
    if (isAndroidApp) {
      refreshAndroidControlBanner();
      window.addEventListener('focus', refreshAndroidControlBanner);
      document.addEventListener('visibilitychange', refreshAndroidControlBanner);
      $('btnEnableRemoteControl').onclick = () => {
        try { window.AndroidBridge.openAccessibilitySettings(); } catch {}
      };
      const btnAppInfo = $('btnOpenAppInfo');
      if (btnAppInfo) {
        btnAppInfo.onclick = () => {
          try { window.AndroidBridge.openAppInfoSettings(); } catch {}
        };
      }
    }

    const canScreen = isAndroidApp || Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
    const screenBadge = $('screenSupportBadge');
    if (screenBadge) {
      screenBadge.textContent = canScreen ? 'Screen + Cam Ready' : 'Mobile Cam + Board Ready';
    }

    const tiles = document.querySelectorAll('.mode-tile');
    tiles.forEach((tile) => {
      if (tile.dataset.mode === state.shareMode) {
        tiles.forEach((t) => t.classList.remove('active'));
        tile.classList.add('active');
      }
      tile.onclick = () => {
        tiles.forEach((t) => t.classList.remove('active'));
        tile.classList.add('active');
        state.shareMode = tile.dataset.mode;
        localStorage.setItem('desklink_share_mode', state.shareMode);
      };
    });

    // Download / Install Modal
    const openDownloadModal = () => $('downloadModal').classList.remove('hidden');
    $('btnInstallApp').onclick = openDownloadModal;
    if ($('btnBannerInstall')) $('btnBannerInstall').onclick = openDownloadModal;
    $('btnCloseDownload').onclick = () => $('downloadModal').classList.add('hidden');
    if ($('btnDownloadPwa')) $('btnDownloadPwa').onclick = triggerPwaInstall;
    $('btnDownloadShowQr').onclick = () => {
      $('downloadModal').classList.add('hidden');
      $('btnOpenQr').click();
    };

    $('btnCopyId').onclick = async () => {
      try {
        await navigator.clipboard.writeText(state.myId);
        toast('DeskLink ID copied!', 'success', 2000);
      } catch {
        toast(`Your ID: ${formatId(state.myId)}`, 'info');
      }
    };

    $('btnShareLink').onclick = async () => {
      const origin = isAndroidApp ? 'https://anydesk-five.vercel.app' : location.origin;
      const shareUrl = `${origin}/?connect=${state.myId}`;
      if (navigator.share) {
        try {
          await navigator.share({
            title: 'Connect to my DeskLink Screen',
            text: `Open this link or enter DeskLink ID ${formatId(state.myId)} to connect:`,
            url: shareUrl
          });
          return;
        } catch {}
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast('1-Tap Connect link copied! Send it via WhatsApp or SMS.', 'success', 3200);
      } catch {
        toast(shareUrl, 'info', 4000);
      }
    };

    const btnAuto = $('btnToggleAutoAccept');
    if (btnAuto) {
      const renderAutoBtn = () => {
        btnAuto.textContent = state.autoAccept ? 'Auto: ON' : 'Auto: OFF';
        btnAuto.classList.toggle('active-pill', state.autoAccept);
      };
      renderAutoBtn();
      btnAuto.onclick = () => {
        state.autoAccept = !state.autoAccept;
        localStorage.setItem('desklink_auto_accept', state.autoAccept ? '1' : '0');
        renderAutoBtn();
        toast(state.autoAccept ? 'Auto-Accept enabled (1-tap connect)' : 'Manual Accept prompt enabled', 'info', 2200);
      };
    }

    $('remoteIdInput').addEventListener('input', (e) => {
      e.target.value = formatId(e.target.value);
    });

    $('btnTogglePassword').onclick = () => {
      $('connectPasswordRow').classList.toggle('hidden');
    };

    $('connectForm').onsubmit = (e) => {
      e.preventDefault();
      initiateConnection($('remoteIdInput').value);
    };

    const btnRefresh = $('btnRefreshStatus');
    if (btnRefresh) {
      btnRefresh.onclick = () => {
        renderRecents();
        toast('Recent list refreshed', 'info', 1400);
      };
    }

    // Incoming modal actions
    $('btnAcceptIncoming').onclick = async () => {
      const req = state.pendingIncoming;
      if (!req) return;
      $('incomingModal').classList.add('hidden');
      state.pendingIncoming = null;

      const chosenMode = $('incomingShareMode').value;
      const permissions = {
        control: $('permControl').checked,
        fileTransfer: $('permFiles').checked,
        chat: $('permFiles').checked,
        audio: true
      };

      await SignalingClient.sendTo(req.fromId, {
        type: 'connect-accepted',
        sessionId: req.sessionId,
        targetName: state.deviceName,
        targetDeviceType: state.deviceType,
        isNativeAndroid: isAndroidApp,
        controlEnabled: isAndroidApp ? Boolean(window.AndroidBridge?.isAccessibilityEnabled?.()) : true,
        permissions
      });

      saveRecent(req.fromId, req.fromName, req.fromDeviceType);
      await startHostSession(req.fromId, req.fromName, req.sessionId, chosenMode, permissions);
    };

    $('btnRejectIncoming').onclick = () => {
      const req = state.pendingIncoming;
      $('incomingModal').classList.add('hidden');
      state.pendingIncoming = null;
      if (req) {
        SignalingClient.sendTo(req.fromId, {
          type: 'connect-rejected',
          sessionId: req.sessionId,
          reason: 'Connection declined by user.'
        });
      }
    };

    $('btnCancelPending').onclick = () => {
      $('pendingModal').classList.add('hidden');
      if (state.pendingOutgoing) {
        clearTimeout(state.pendingOutgoing.timer);
        SignalingClient.sendTo(state.pendingOutgoing.targetId, {
          type: 'connect-cancelled',
          sessionId: state.pendingOutgoing.sessionId
        });
        state.pendingOutgoing = null;
        SignalingClient.isFastPolling = false;
      }
    };

    // Remote Android Navigation & App Launcher Buttons
    $('btnRemoteBack').onclick = () => dcSend({ type: 'remote-action', action: 'back' });
    $('btnRemoteHome').onclick = () => dcSend({ type: 'remote-action', action: 'home' });
    $('btnRemoteRecents').onclick = () => dcSend({ type: 'remote-action', action: 'recents' });
    const btnQuick = $('btnRemoteQuickSettings');
    if (btnQuick) {
      btnQuick.onclick = () => dcSend({ type: 'remote-action', action: 'quick_settings' });
    }
    const btnApps = $('btnRemoteApps');
    if (btnApps) {
      btnApps.onclick = () => {
        if (!state.peerIsNativeAndroid) {
          return toast('Target phone must use DeskLink Android APK to open installed apps.', 'info', 3500);
        }
        $('remoteAppsSearch').value = '';
        $('remoteAppsList').innerHTML = '<div class="empty-state">Loading installed apps from remote phone...</div>';
        $('remoteAppsModal').classList.remove('hidden');
        dcSend({ type: 'list-apps' });
      };
    }
    if ($('btnCloseRemoteApps')) {
      $('btnCloseRemoteApps').onclick = () => $('remoteAppsModal').classList.add('hidden');
    }
    if ($('btnCloseViewerNotice')) {
      $('btnCloseViewerNotice').onclick = () => $('viewerBrowserNotice').classList.add('hidden');
    }
    if ($('btnCloseTouchNotice')) {
      $('btnCloseTouchNotice').onclick = () => $('viewerTouchNotice').classList.add('hidden');
    }
    if ($('remoteAppsSearch')) {
      $('remoteAppsSearch').oninput = (e) => renderRemoteAppsList(e.target.value);
    }

    // Session toolbar controls
    $('toolPointer').onclick = () => {
      state.activeTool = 'pointer';
      $('toolPointer').classList.add('active');
      $('toolDraw').classList.remove('active');
    };
    $('toolDraw').onclick = () => {
      state.activeTool = 'draw';
      $('toolDraw').classList.add('active');
      $('toolPointer').classList.remove('active');
    };
    $('btnClearDraw').onclick = () => {
      clearOverlayCanvas();
      dcSend({ type: 'draw-clear' });
    };
    $('btnEndSession').onclick = () => cleanupSession(true);
    $('btnSwitchSource').onclick = switchHostSource;
    $('btnTapToPlay').onclick = () => {
      const v = $('remoteVideo');
      v.muted = true;
      v.play().then(() => {
        $('stageOverlay').classList.add('hidden');
        $('btnTapToPlay').classList.add('hidden');
      }).catch(() => {});
    };

    $('btnToggleAudio').onclick = () => {
      state.audioEnabled = !state.audioEnabled;
      $('remoteVideo').muted = !state.audioEnabled;
      $('audioIcon').innerHTML = state.audioEnabled ? SVG.audioOn : SVG.audioOff;
    };

    $('btnFullscreen').onclick = () => {
      const el = $('sessionView');
      if (!document.fullscreenElement) {
        el.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    };

    $('btnScreenshot').onclick = () => {
      const video = $('remoteVideo');
      const img = $('remoteFallbackImg');
      const useImg = img && !img.classList.contains('hidden') && img.naturalWidth > 0;
      const srcEl = useImg ? img : (video.videoWidth ? video : null);
      if (!srcEl) return toast('No video frame yet.', 'error');
      const snap = document.createElement('canvas');
      snap.width = useImg ? img.naturalWidth : video.videoWidth;
      snap.height = useImg ? img.naturalHeight : video.videoHeight;
      const ctx = snap.getContext('2d');
      ctx.drawImage(srcEl, 0, 0, snap.width, snap.height);
      const a = document.createElement('a');
      a.download = `desklink-snap-${Date.now()}.png`;
      a.href = snap.toDataURL('image/png');
      a.click();
      toast('Screenshot saved!', 'success', 2000);
    };

    $('boardPhotoInput').onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const img = new Image();
      img.onload = () => {
        const c = $('boardSourceCanvas');
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, c.width, c.height);
        const scale = Math.min(c.width / img.width, c.height / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
        URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(file);
      e.target.value = '';
    };

    $('btnBoardClear').onclick = () => initBoardCanvas();

    $('btnOpenChat').onclick = () => {
      $('chatDrawer').classList.remove('hidden');
      state.unreadChats = 0;
      updateUnreadBadge();
    };
    $('btnCloseChat').onclick = () => $('chatDrawer').classList.add('hidden');

    $('chatForm').onsubmit = (e) => {
      e.preventDefault();
      const text = $('chatInput').value.trim();
      if (!text) return;
      dcSend({ type: 'chat', text });
      addChatBubble(text, 'me');
      $('chatInput').value = '';
    };

    $('fileTransferInput').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (file) await sendFileOverDataChannel(file);
      e.target.value = '';
    };

    $('btnSendText').onclick = () => {
      $('remoteTextInput').value = '';
      $('textModal').classList.remove('hidden');
    };
    $('btnCloseTextModal').onclick = () => $('textModal').classList.add('hidden');
    $('btnConfirmSendText').onclick = () => {
      const text = $('remoteTextInput').value.trim();
      if (!text) return;
      dcSend({ type: 'type-text', text, submit: false });
      dcSend({ type: 'clipboard-text', text });
      addChatBubble(`Typed/Sent:\n${text}`, 'me');
      $('textModal').classList.add('hidden');
      toast('Typed into remote app & copied!', 'success', 2200);
    };
    if ($('btnTypeAndSearch')) {
      $('btnTypeAndSearch').onclick = () => {
        const text = $('remoteTextInput').value.trim();
        if (!text) return;
        dcSend({ type: 'type-text', text, submit: true });
        addChatBubble(`Typed & Searched:\n${text}`, 'me');
        $('textModal').classList.add('hidden');
        toast('Typed & submitted on remote phone!', 'success', 2200);
      };
    }
    if ($('btnOpenSearchUrl')) {
      $('btnOpenSearchUrl').onclick = () => {
        const query = $('remoteTextInput').value.trim();
        if (!query) return;
        dcSend({ type: 'open-search', query });
        addChatBubble(`Opened search/link:\n${query}`, 'me');
        $('textModal').classList.add('hidden');
        toast('Opening on remote phone...', 'success', 2200);
      };
    }

    $('btnOpenQr').onclick = async () => {
      $('qrModal').classList.remove('hidden');
      const origin = isAndroidApp ? 'https://anydesk-five.vercel.app' : location.origin;
      const fallbackUrl = `${origin}/?connect=${state.myId}`;
      try {
        if (isAndroidApp) throw new Error('apk');
        const res = await fetch('/api/info');
        if (!res.ok) throw new Error('static');
        const info = await res.json();
        const url = `${info.mobileUrl}/?connect=${state.myId}`;
        $('mobileUrlText').textContent = url;
        $('qrImage').src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(url)}`;
      } catch {
        $('mobileUrlText').textContent = fallbackUrl;
        $('qrImage').src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(fallbackUrl)}`;
      }
    };
    $('btnCloseQr').onclick = () => $('qrModal').classList.add('hidden');
    $('btnCopyMobileUrl').onclick = async () => {
      const url = $('mobileUrlText').textContent;
      try {
        await navigator.clipboard.writeText(url);
        toast('Mobile URL copied!', 'success', 2000);
      } catch {}
    };

    $('btnOpenSettings').onclick = () => {
      $('settingsDeviceName').value = state.deviceName;
      $('settingsQuality').value = state.quality;
      $('settingsUnattended').checked = state.unattendedEnabled;
      $('settingsPassBox').classList.toggle('hidden', !state.unattendedEnabled);
      $('settingsPassword').value = '';
      $('settingsModal').classList.remove('hidden');
    };
    $('btnCloseSettings').onclick = () => $('settingsModal').classList.add('hidden');
    $('settingsUnattended').onchange = (e) => {
      $('settingsPassBox').classList.toggle('hidden', !e.target.checked);
    };
    $('btnSaveSettings').onclick = async () => {
      const newName = $('settingsDeviceName').value.trim() || deviceInfo.name;
      const newQuality = $('settingsQuality').value;
      const unattended = $('settingsUnattended').checked;
      const rawPwd = $('settingsPassword').value.trim();

      state.deviceName = newName;
      state.quality = newQuality;
      state.unattendedEnabled = unattended;
      if (unattended && rawPwd) {
        state.unattendedHash = await sha256(rawPwd);
        localStorage.setItem('desklink_unattended_hash', state.unattendedHash);
      } else if (!unattended) {
        state.unattendedHash = null;
        localStorage.removeItem('desklink_unattended_hash');
      }

      localStorage.setItem('desklink_name', state.deviceName);
      localStorage.setItem('desklink_quality', state.quality);
      localStorage.setItem('desklink_unattended', unattended ? '1' : '0');
      $('myDeviceNameChip').textContent = state.deviceName;

      $('settingsModal').classList.add('hidden');
      toast('Settings saved!', 'success', 2000);
    };

    const params = new URLSearchParams(location.search);
    const autoConnect = sanitizeId(params.get('connect'));
    if (autoConnect.length >= 9 && autoConnect.length <= 10) {
      $('remoteIdInput').value = formatId(autoConnect);
      state.pendingAutoConnectId = autoConnect;
    }

    // Close active session cleanly if user closes tab / swipes app away
    window.addEventListener('pagehide', () => {
      if (state.inSession) cleanupSession(true);
    });

    // Android Back button closes open drawer/modals/session cleanly before exiting
    window.onAndroidBackPressed = () => {
      if (!$('chatDrawer').classList.contains('hidden')) {
        $('chatDrawer').classList.add('hidden');
        return true;
      }
      for (const id of ['remoteAppsModal', 'downloadModal', 'qrModal', 'settingsModal', 'textModal', 'incomingModal', 'pendingModal']) {
        const el = $(id);
        if (el && !el.classList.contains('hidden')) {
          el.classList.add('hidden');
          return true;
        }
      }
      if (state.inSession) {
        cleanupSession(true);
        return true;
      }
      return false;
    };
  }

  // ===== Authentication Gate (Sign In / Logout) =====
  function setupAuth() {
    const getAccounts = () => {
      try { return JSON.parse(localStorage.getItem('desklink_accounts') || '{}'); } catch { return {}; }
    };
    const saveAccounts = (acc) => localStorage.setItem('desklink_accounts', JSON.stringify(acc));
    const getCurrentUser = () => {
      try { return JSON.parse(localStorage.getItem('desklink_auth_user') || 'null'); } catch { return null; }
    };

    const showAuthError = (msg) => {
      const box = $('authError');
      if (!msg) { box.classList.add('hidden'); box.textContent = ''; return; }
      box.textContent = msg;
      box.classList.remove('hidden');
    };

    const enterApp = (user) => {
      $('authGate').classList.add('hidden');
      $('mainTopbar').classList.remove('hidden');
      $('homeView').classList.remove('hidden');
      if (!state.pendingAutoConnectId) {
        $('remoteIdInput').value = '';
      }
      if (user?.name) {
        state.deviceName = `${user.name} (${deviceInfo.name})`.slice(0, 40);
        localStorage.setItem('desklink_name', state.deviceName);
        $('myDeviceNameChip').textContent = state.deviceName;
      }
      if (state.pendingAutoConnectId) {
        toast(`Logged in! Auto-connecting to ${formatId(state.pendingAutoConnectId)}...`, 'info', 3000);
      }
      SignalingClient.start();
    };

    const showLogin = () => {
      SignalingClient.stop();
      $('sessionView').classList.add('hidden');
      $('mainTopbar').classList.add('hidden');
      $('homeView').classList.add('hidden');
      $('authGate').classList.remove('hidden');
      showAuthError('');
    };

    $('btnAuthDownload').onclick = () => $('downloadModal').classList.remove('hidden');

    $('btnLogout').onclick = () => {
      if (state.inSession) cleanupSession(true);
      localStorage.removeItem('desklink_auth_user');
      showLogin();
      toast('Signed out successfully', 'info', 2000);
    };

    $('authForm').onsubmit = async (e) => {
      e.preventDefault();
      showAuthError('');
      const email = $('authEmailInput').value.trim().toLowerCase();
      const pwd = $('authPasswordInput').value;

      if (email.length < 3) return showAuthError('Please enter a valid email or phone number.');
      if (pwd.length < 4) return showAuthError('Password must be at least 4 characters.');

      const pwdHash = await sha256(pwd);
      const accounts = getAccounts();
      if (!accounts['admin@desklink.app']) {
        accounts['admin@desklink.app'] = {
          name: 'Admin',
          email: 'admin@desklink.app',
          pwdHash: await sha256('123456')
        };
        saveAccounts(accounts);
      }

      const existing = accounts[email];
      if (!existing) {
        return showAuthError('Invalid email or password.');
      }
      if (existing.pwdHash !== pwdHash) {
        return showAuthError('Invalid email or password.');
      }
      const sessionUser = { name: existing.name, email: existing.email };
      localStorage.setItem('desklink_auth_user', JSON.stringify(sessionUser));
      enterApp(sessionUser);
      toast(`Welcome, ${existing.name}!`, 'success', 2200);
    };

    const current = getCurrentUser();
    if (current && current.email) {
      enterApp(current);
    } else {
      showLogin();
    }
  }

  // ===== Boot =====
  SignalingClient.onMessage(handleSignalingMessage);
  bindEvents();
  renderRecents();
  setupAuth();
})();
