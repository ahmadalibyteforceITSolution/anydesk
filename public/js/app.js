(() => {
  'use strict';

  // ===== Utilities =====
  const $ = (id) => document.getElementById(id);
  const PEER_PREFIX = 'desklink-v1-';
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
    if (/Android/i.test(ua)) name = 'Android Phone';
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
    deviceName: localStorage.getItem('desklink_name') || deviceInfo.name,
    deviceType: deviceInfo.isMobile ? 'mobile' : 'desktop',
    quality: localStorage.getItem('desklink_quality') || 'auto',
    unattendedEnabled: localStorage.getItem('desklink_unattended') === '1',
    unattendedHash: localStorage.getItem('desklink_unattended_hash') || null,
    shareMode: localStorage.getItem('desklink_share_mode') || (navigator.mediaDevices?.getDisplayMedia ? 'screen' : 'camera-rear'),
    recents: JSON.parse(localStorage.getItem('desklink_recents') || '[]'),

    peer: null,
    peerReady: false,

    // Active session
    inSession: false,
    role: null, // 'host' | 'viewer'
    peerId: null,
    peerName: '',
    permissions: { control: true, audio: true, fileTransfer: true, chat: true },
    dataConn: null,
    mediaCall: null,
    localStream: null,
    currentSourceMode: 'screen',
    statsTimer: null,
    pendingIncoming: null, // { conn, fromId, fromName, fromDeviceType }
    pendingOutgoingConn: null,

    // UI tools
    activeTool: 'pointer', // 'pointer' | 'draw'
    isDrawing: false,
    lastNormPt: null,
    unreadChats: 0,
    audioEnabled: false,

    // File receive buffer
    rxFile: null,

    // PWA install prompt
    deferredInstallPrompt: null
  };

  const PEER_CONFIG = {
    debug: 1,
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' }
      ]
    }
  };

  // ===== PWA Install & Service Worker =====
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    $('installBanner').classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    $('installBanner').classList.add('hidden');
    toast('DeskLink installed on your phone!', 'success');
  });

  async function triggerInstall() {
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      $('installBanner').classList.add('hidden');
    } else if (/iPhone|iPad/i.test(navigator.userAgent)) {
      toast('On iPhone/iPad: tap Share (↑) in Safari, then "Add to Home Screen".', 'info', 5500);
    } else {
      toast('Open browser menu (⋮) and tap "Install app" or "Add to Home screen".', 'info', 4500);
    }
  }

  // ===== PeerJS Global P2P Signaling (Works on Vercel & Local!) =====
  function setServerStatus(online, text) {
    state.peerReady = online;
    const dot = $('serverStatus').querySelector('.dot');
    dot.className = 'dot ' + (online ? 'online' : 'offline');
    $('serverStatusText').textContent = text;
  }

  function initPeer() {
    if (typeof Peer === 'undefined') {
      setServerStatus(false, 'PeerJS failed to load');
      toast('Check your internet connection and reload.', 'error');
      return;
    }

    if (state.peer) {
      try { state.peer.destroy(); } catch {}
    }

    setServerStatus(false, 'Connecting...');
    const peer = new Peer(PEER_PREFIX + state.myId, PEER_CONFIG);
    state.peer = peer;

    peer.on('open', () => {
      $('myAddressId').textContent = formatId(state.myId);
      setServerStatus(true, 'Ready · Global P2P');
    });

    peer.on('disconnected', () => {
      setServerStatus(false, 'Reconnecting...');
      setTimeout(() => {
        if (state.peer && !state.peer.destroyed) {
          try { state.peer.reconnect(); } catch {}
        }
      }, 2000);
    });

    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        // ID already open in another tab — allocate a fresh 10-digit ID
        state.myId = generate10DigitId();
        localStorage.setItem('desklink_id', state.myId);
        initPeer();
        return;
      }
      if (err.type === 'peer-unavailable') {
        $('pendingModal').classList.add('hidden');
        state.pendingOutgoingConn = null;
        toast('Remote device is offline or ID not found.', 'error');
        return;
      }
      if (err.type === 'network' || err.type === 'server-error') {
        setServerStatus(false, 'Offline · Retrying...');
      }
    });

    // Incoming DataConnection from another device requesting to view our screen
    peer.on('connection', (conn) => {
      conn.on('data', (data) => {
        if (data && data.type === 'connect-request') {
          handleIncomingRequest(conn, data);
        } else if (state.dataConn === conn) {
          handleDataMessage(data);
        }
      });

      conn.on('close', () => {
        if (state.pendingIncoming && state.pendingIncoming.conn === conn) {
          $('incomingModal').classList.add('hidden');
          state.pendingIncoming = null;
          toast('Caller cancelled the request.', 'info');
        }
        if (state.inSession && state.dataConn === conn) {
          toast('Remote device disconnected.', 'info');
          cleanupSession(false);
        }
      });
    });

    // Incoming Media Call (when WE are the Viewer and Host sends us their screen stream)
    peer.on('call', (call) => {
      if (!state.inSession || state.role !== 'viewer') {
        call.close();
        return;
      }
      state.mediaCall = call;
      call.answer(); // Viewer doesn't need to send camera/screen back

      call.on('stream', (remoteStream) => {
        const video = $('remoteVideo');
        video.srcObject = remoteStream;
        video.muted = !state.audioEnabled;
        video.play().catch(() => {});
        $('stageOverlay').classList.add('hidden');
        resizeOverlayCanvas();
        toast('Encrypted P2P screen stream live!', 'success', 2200);
        startStatsPolling();
      });

      call.on('close', () => {
        if (state.inSession) {
          toast('Screen share ended by remote device.', 'info');
          cleanupSession(false);
        }
      });
    });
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
    if (!state.recents.length) {
      container.innerHTML = `<div class="empty-state">No recent connections yet. Enter a 9-digit Remote ID above or scan the QR code on another phone to start.</div>`;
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
    if (!state.peerReady || !state.peer) {
      toast('Still connecting to P2P network. Please wait a second...', 'error');
      return;
    }

    const pwd = $('connectPasswordInput').value.trim();
    const passwordHash = pwd ? await sha256(pwd) : null;

    $('pendingTargetText').textContent = `Ringing ${formatId(targetId)}...`;
    $('pendingModal').classList.remove('hidden');

    const conn = state.peer.connect(PEER_PREFIX + targetId, { reliable: true });
    state.pendingOutgoingConn = conn;

    // Timeout if peer is unreachable
    const timeout = setTimeout(() => {
      if (state.pendingOutgoingConn === conn && !state.inSession) {
        $('pendingModal').classList.add('hidden');
        try { conn.close(); } catch {}
        state.pendingOutgoingConn = null;
        toast('No response. Make sure the other phone has DeskLink open.', 'error', 4000);
      }
    }, 25000);

    conn.on('open', () => {
      conn.send({
        type: 'connect-request',
        fromId: state.myId,
        fromName: state.deviceName,
        fromDeviceType: state.deviceType,
        passwordHash
      });
    });

    conn.on('data', (data) => {
      if (!data) return;
      if (data.type === 'connect-accepted') {
        clearTimeout(timeout);
        $('pendingModal').classList.add('hidden');
        state.pendingOutgoingConn = null;
        saveRecent(targetId, data.targetName, data.targetDeviceType);
        startViewerSession(conn, targetId, data.targetName, data.permissions);
        return;
      }
      if (data.type === 'connect-rejected') {
        clearTimeout(timeout);
        $('pendingModal').classList.add('hidden');
        state.pendingOutgoingConn = null;
        try { conn.close(); } catch {}
        toast(data.reason || 'Connection declined by remote device.', 'error');
        return;
      }
      if (state.inSession && state.dataConn === conn) {
        handleDataMessage(data);
      }
    });

    conn.on('close', () => {
      clearTimeout(timeout);
      if (state.pendingOutgoingConn === conn) {
        $('pendingModal').classList.add('hidden');
        state.pendingOutgoingConn = null;
      }
      if (state.inSession && state.dataConn === conn) {
        toast('Remote device ended the session.', 'info');
        cleanupSession(false);
      }
    });

    conn.on('error', () => {
      clearTimeout(timeout);
      $('pendingModal').classList.add('hidden');
      state.pendingOutgoingConn = null;
      toast('Could not connect to remote device.', 'error');
    });
  }

  // ===== Incoming Request Handling (Host) =====
  async function handleIncomingRequest(conn, req) {
    if (state.inSession) {
      conn.send({ type: 'connect-rejected', reason: 'Remote device is busy in another session.' });
      setTimeout(() => { try { conn.close(); } catch {} }, 300);
      return;
    }

    // Check unattended password auto-accept
    if (state.unattendedEnabled && state.unattendedHash && req.passwordHash) {
      if (req.passwordHash === state.unattendedHash) {
        const permissions = { control: true, audio: true, fileTransfer: true, chat: true };
        conn.send({
          type: 'connect-accepted',
          targetName: state.deviceName,
          targetDeviceType: state.deviceType,
          permissions
        });
        saveRecent(req.fromId, req.fromName, req.fromDeviceType);
        toast(`Unattended session started by ${req.fromName}`, 'info');
        await startHostSession(conn, req.fromId, req.fromName, state.shareMode, permissions);
        return;
      } else {
        conn.send({ type: 'connect-rejected', reason: 'Incorrect unattended access password.' });
        setTimeout(() => { try { conn.close(); } catch {} }, 300);
        return;
      }
    }

    // Show Accept / Decline Modal
    state.pendingIncoming = { conn, ...req };
    $('incomingName').textContent = req.fromName || 'Remote Device';
    $('incomingId').textContent = formatId(req.fromId);
    $('incomingShareMode').value = state.shareMode;
    $('incomingModal').classList.remove('hidden');
    if (navigator.vibrate) navigator.vibrate([180, 100, 180]);
  }

  // ===== Media Capture (Screen / Camera / Interactive Board) =====
  function getVideoConstraints() {
    if (state.quality === 'hd') return { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
    if (state.quality === 'mobile') return { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 20 } };
    return { width: { ideal: 1080 }, height: { ideal: 720 }, frameRate: { ideal: 24 } };
  }

  function initBoardCanvas() {
    const canvas = $('boardSourceCanvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#121622';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#EF443B';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DeskLink Live Board', canvas.width / 2, canvas.height / 2 - 40);
    ctx.fillStyle = '#98A2B3';
    ctx.font = '22px sans-serif';
    ctx.fillText('Tap "Pick Photo / Screenshot" below', canvas.width / 2, canvas.height / 2 + 12);
    ctx.fillText('or draw live from either phone!', canvas.width / 2, canvas.height / 2 + 48);
    return canvas.captureStream(25);
  }

  async function acquireMediaStream(mode) {
    const vc = getVideoConstraints();
    if (mode === 'screen') {
      if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
        try {
          const stream = await navigator.mediaDevices.getDisplayMedia({
            video: { ...vc, cursor: 'always' },
            audio: true
          });
          return { stream, actualMode: 'screen' };
        } catch {
          toast('Screen share cancelled or unsupported — switching to Live Board.', 'info', 4000);
          return { stream: initBoardCanvas(), actualMode: 'board' };
        }
      } else {
        toast('This mobile browser restricts OS screen capture. Using Rear Camera / Live Board!', 'info', 4500);
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { ...vc, facingMode: { ideal: 'environment' } },
            audio: false
          });
          return { stream, actualMode: 'camera-rear' };
        } catch {
          return { stream: initBoardCanvas(), actualMode: 'board' };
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
        toast('Camera permission denied — switching to Live Board.', 'error');
        return { stream: initBoardCanvas(), actualMode: 'board' };
      }
    }

    return { stream: initBoardCanvas(), actualMode: 'board' };
  }

  function sourceModeLabel(mode) {
    if (mode === 'screen') return 'Screen';
    if (mode === 'camera-rear') return 'Rear Camera';
    if (mode === 'camera-front') return 'Front Camera';
    return 'Photo / Board';
  }

  // ===== Session Lifecycle =====
  function dcSend(obj) {
    if (state.dataConn && state.dataConn.open) {
      state.dataConn.send(obj);
    }
  }

  async function startHostSession(conn, callerId, callerName, chosenMode, permissions) {
    state.inSession = true;
    state.role = 'host';
    state.peerId = callerId;
    state.peerName = callerName;
    state.dataConn = conn;
    state.permissions = permissions;

    enterSessionUI('SHARING', callerName);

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

    // Call the Viewer with our media stream
    const call = state.peer.call(conn.peer, stream);
    state.mediaCall = call;
    call.on('close', () => {
      if (state.inSession) {
        cleanupSession(false);
      }
    });

    startStatsPolling();
  }

  function startViewerSession(conn, targetId, targetName, permissions) {
    state.inSession = true;
    state.role = 'viewer';
    state.peerId = targetId;
    state.peerName = targetName;
    state.dataConn = conn;
    state.permissions = permissions || { control: true, audio: true, fileTransfer: true, chat: true };

    enterSessionUI('VIEWING', targetName);
    $('hostBanner').classList.add('hidden');
    $('hostBoardBar').classList.add('hidden');
  }

  async function switchHostSource() {
    if (state.role !== 'host' || !state.mediaCall) return;
    const order = ['screen', 'camera-rear', 'camera-front', 'board'];
    const nextMode = order[(order.indexOf(state.currentSourceMode) + 1) % order.length];

    const { stream, actualMode } = await acquireMediaStream(nextMode);
    const newVideoTrack = stream.getVideoTracks()[0];
    const pc = state.mediaCall.peerConnection;
    if (pc && newVideoTrack) {
      const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (sender) await sender.replaceTrack(newVideoTrack);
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
    if (notifyPeer && state.dataConn && state.dataConn.open) {
      try { state.dataConn.send({ type: 'session-ended' }); } catch {}
    }
    clearInterval(state.statsTimer);
    state.statsTimer = null;

    if (state.mediaCall) {
      try { state.mediaCall.close(); } catch {}
      state.mediaCall = null;
    }
    if (state.dataConn) {
      try { state.dataConn.close(); } catch {}
      state.dataConn = null;
    }
    if (state.localStream) {
      state.localStream.getTracks().forEach((t) => t.stop());
      state.localStream = null;
    }

    $('remoteVideo').srcObject = null;
    clearOverlayCanvas();
    $('remotePointer').classList.add('hidden');
    $('chatDrawer').classList.add('hidden');
    $('sessionView').classList.add('hidden');
    $('mainTopbar').classList.remove('hidden');
    $('homeView').classList.remove('hidden');

    state.inSession = false;
    state.role = null;
    state.peerId = null;
    state.rxFile = null;
  }

  // ===== Live WebRTC Stats =====
  function startStatsPolling() {
    clearInterval(state.statsTimer);
    state.statsTimer = setInterval(async () => {
      const pc = state.mediaCall?.peerConnection;
      if (!pc) return;
      try {
        const stats = await pc.getStats();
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
        parts.push('P2P Encrypted');
        $('sessionStats').textContent = parts.join(' · ');
      } catch {}
    }, 2000);
  }

  // ===== Interactive Overlay (Remote Pointer, Ripples, Drawing) =====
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
    const stage = $('stageContainer').getBoundingClientRect();
    const vw = video.videoWidth || stage.width;
    const vh = video.videoHeight || stage.height;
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

  overlayCanvas.addEventListener('pointerup', () => {
    state.isDrawing = false;
    state.lastNormPt = null;
  });

  // ===== DataChannel Messages (Pointer, Draw, Chat, Clipboard, File Transfer) =====
  function handleDataMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'session-ended':
        toast('Remote device ended the session.', 'info');
        cleanupSession(false);
        break;
      case 'pointer-move':
        showRemotePointer(msg.x, msg.y);
        break;
      case 'pointer-tap':
        showRemotePointer(msg.x, msg.y);
        spawnTapRipple(msg.x, msg.y);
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
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(msg.text).catch(() => {});
        }
        addChatBubble(`Clipboard received:\n${msg.text}`, 'them');
        toast('Text received (copied to clipboard & Chat)!', 'success', 3500);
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
      case 'file-chunk':
        if (state.rxFile && msg.data) {
          const u8 = new Uint8Array(msg.data);
          state.rxFile.chunks.push(u8);
          state.rxFile.received += u8.byteLength;
          const pct = state.rxFile.size ? Math.min(100, Math.round((state.rxFile.received / state.rxFile.size) * 100)) : 100;
          showFileProgress(`Receiving ${state.rxFile.name} (${pct}%)`, pct);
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

  async function sendFileOverDataChannel(file) {
    if (!state.dataConn || !state.dataConn.open) {
      toast('Wait for P2P connection before sending files.', 'error');
      return;
    }
    const CHUNK_SIZE = 32768;
    dcSend({ type: 'file-meta', name: file.name, size: file.size, mime: file.type });
    showFileProgress(`Sending ${file.name} (0%)`, 0);

    const buffer = await file.arrayBuffer();
    let offset = 0;
    while (offset < buffer.byteLength) {
      const slice = buffer.slice(offset, offset + CHUNK_SIZE);
      dcSend({ type: 'file-chunk', data: slice });
      offset += slice.byteLength;
      const pct = Math.min(100, Math.round((offset / buffer.byteLength) * 100));
      showFileProgress(`Sending ${file.name} (${pct}%)`, pct);
      await new Promise((r) => setTimeout(r, 12));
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

    const canScreen = Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
    $('screenSupportBadge').textContent = canScreen ? 'Screen + Cam Ready' : 'Mobile Cam + Board Ready';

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

    $('btnInstallApp').onclick = triggerInstall;
    $('btnBannerInstall').onclick = triggerInstall;

    $('btnCopyId').onclick = async () => {
      try {
        await navigator.clipboard.writeText(state.myId);
        toast('DeskLink ID copied!', 'success', 2000);
      } catch {
        toast(`Your ID: ${formatId(state.myId)}`, 'info');
      }
    };

    $('btnShareLink').onclick = async () => {
      const shareUrl = `${location.origin}/?connect=${state.myId}`;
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

    $('btnRefreshStatus').onclick = () => {
      renderRecents();
      toast('Recent list refreshed', 'info', 1400);
    };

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

      req.conn.send({
        type: 'connect-accepted',
        targetName: state.deviceName,
        targetDeviceType: state.deviceType,
        permissions
      });

      saveRecent(req.fromId, req.fromName, req.fromDeviceType);
      await startHostSession(req.conn, req.fromId, req.fromName, chosenMode, permissions);
    };

    $('btnRejectIncoming').onclick = () => {
      const req = state.pendingIncoming;
      $('incomingModal').classList.add('hidden');
      state.pendingIncoming = null;
      if (req) {
        req.conn.send({ type: 'connect-rejected', reason: 'Connection declined by user.' });
        setTimeout(() => { try { req.conn.close(); } catch {} }, 300);
      }
    };

    $('btnCancelPending').onclick = () => {
      $('pendingModal').classList.add('hidden');
      if (state.pendingOutgoingConn) {
        try { state.pendingOutgoingConn.close(); } catch {}
        state.pendingOutgoingConn = null;
      }
    };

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
      if (!video.videoWidth) return toast('No video frame yet.', 'error');
      const snap = document.createElement('canvas');
      snap.width = video.videoWidth;
      snap.height = video.videoHeight;
      const ctx = snap.getContext('2d');
      ctx.drawImage(video, 0, 0, snap.width, snap.height);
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
      dcSend({ type: 'clipboard-text', text });
      addChatBubble(`Sent text:\n${text}`, 'me');
      $('textModal').classList.add('hidden');
      toast('Text sent to remote device!', 'success', 2000);
    };

    // Mobile QR Modal (uses /api/info locally, or direct URL QR on Vercel)
    $('btnOpenQr').onclick = async () => {
      $('qrModal').classList.remove('hidden');
      const fallbackUrl = `${location.origin}/?connect=${state.myId}`;
      try {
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

    // Settings Modal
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
      toast(`Ready to connect to ${formatId(autoConnect)} — tap Connect!`, 'info', 4000);
    }
  }

  // ===== Boot =====
  bindEvents();
  renderRecents();
  initPeer();
})();
