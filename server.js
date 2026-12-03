const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const selfsigned = require('selfsigned');

const app = express();
const IS_CLOUD = Boolean(process.env.PORT);
const HTTP_PORT = parseInt(process.env.PORT || '3000', 10);
const HTTPS_PORT = parseInt(process.env.HTTPS_PORT || '3443', 10);

const signalHandler = require('./api/signal');

app.use(express.json());
app.all('/api/signal', signalHandler);
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

// Discover LAN IPv4 addresses for easy mobile access on same Wi-Fi
function getLanAddresses() {
  const nets = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push({ name, address: net.address });
      }
    }
  }
  return addresses;
}

// API endpoint for mobile QR code & server info
app.get('/api/info', async (req, res) => {
  const lanAddresses = getLanAddresses();
  const primaryIp = lanAddresses[0]?.address || 'localhost';
  const hostHeader = req.get('host');
  const proto = req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http');

  // Prefer HTTPS URL on LAN so mobile browsers allow WebRTC + PWA install
  let mobileUrl;
  if (IS_CLOUD) {
    mobileUrl = `${proto}://${hostHeader}`;
  } else {
    mobileUrl = `https://${primaryIp}:${HTTPS_PORT}`;
  }

  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(mobileUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' }
    });
  } catch (err) {
    console.error('QR generation error:', err.message);
  }

  res.json({
    onlineCount: peers.size,
    wsEnabled: true,
    isCloud: IS_CLOUD,
    httpPort: HTTP_PORT,
    httpsPort: IS_CLOUD ? null : HTTPS_PORT,
    lanAddresses,
    mobileUrl,
    httpLanUrl: IS_CLOUD ? null : `http://${primaryIp}:${HTTP_PORT}`,
    qrDataUrl
  });
});

// Connected peers map: peerId (9-10 digits) -> { ws, id, deviceName, deviceType, unattendedEnabled, unattendedHash, activePeerId }
const peers = new Map();

function generateUniqueId() {
  for (let i = 0; i < 100; i++) {
    const id = '1' + String(Math.floor(100000000 + Math.random() * 900000000));
    if (!peers.has(id)) return id;
  }
  return '1' + String(Date.now()).slice(-9);
}

function sendJson(ws, data) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(data));
  }
}

function sanitizeId(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 10);
}

function attachWebSocketServer(server) {
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.peerId = null;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      switch (msg.type) {
        case 'register': {
          let requestedId = sanitizeId(msg.id);
          if (requestedId.length < 9 || requestedId.length > 10) {
            requestedId = generateUniqueId();
          } else if (peers.has(requestedId) && peers.get(requestedId).ws !== ws) {
            // Reconnect takeover if same device token, else allocate new ID
            const existing = peers.get(requestedId);
            if (msg.deviceToken && existing.deviceToken === msg.deviceToken) {
              try { existing.ws.close(); } catch {}
              peers.delete(requestedId);
            } else {
              requestedId = generateUniqueId();
            }
          }

          if (ws.peerId && ws.peerId !== requestedId) {
            peers.delete(ws.peerId);
          }

          ws.peerId = requestedId;
          peers.set(requestedId, {
            ws,
            id: requestedId,
            deviceToken: msg.deviceToken || null,
            deviceName: String(msg.deviceName || 'Mobile Device').slice(0, 40),
            deviceType: msg.deviceType === 'desktop' ? 'desktop' : 'mobile',
            unattendedEnabled: Boolean(msg.unattendedEnabled),
            unattendedHash: msg.unattendedHash || null,
            activePeerId: null
          });

          sendJson(ws, {
            type: 'registered',
            id: requestedId,
            onlineCount: peers.size
          });
          break;
        }

        case 'update-settings': {
          const me = peers.get(ws.peerId);
          if (!me) return;
          if (msg.deviceName) me.deviceName = String(msg.deviceName).slice(0, 40);
          if (typeof msg.unattendedEnabled === 'boolean') {
            me.unattendedEnabled = msg.unattendedEnabled;
          }
          if (typeof msg.unattendedHash === 'string' || msg.unattendedHash === null) {
            me.unattendedHash = msg.unattendedHash;
          }
          sendJson(ws, { type: 'settings-updated', ok: true });
          break;
        }

        case 'check-status': {
          const ids = Array.isArray(msg.ids) ? msg.ids.slice(0, 30) : [];
          const statuses = {};
          for (const rawId of ids) {
            const clean = sanitizeId(rawId);
            const target = peers.get(clean);
            statuses[clean] = target
              ? { online: true, deviceName: target.deviceName, deviceType: target.deviceType }
              : { online: false };
          }
          sendJson(ws, { type: 'status-result', statuses });
          break;
        }

        case 'connect-request': {
          const me = peers.get(ws.peerId);
          if (!me) return;

          const targetId = sanitizeId(msg.targetId);
          if (!targetId || targetId.length < 9 || targetId.length > 10) {
            sendJson(ws, { type: 'connect-error', message: 'Please enter a valid 9 or 10-digit DeskLink ID.' });
            return;
          }
          if (targetId === me.id) {
            sendJson(ws, { type: 'connect-error', message: 'You cannot connect to your own device ID.' });
            return;
          }

          const target = peers.get(targetId);
          if (!target) {
            sendJson(ws, { type: 'connect-error', message: `Device ${targetId} is offline or not open.` });
            return;
          }

          const sessionId = crypto.randomBytes(8).toString('hex');

          // Check unattended access password if provided
          if (target.unattendedEnabled && target.unattendedHash && msg.passwordHash) {
            if (msg.passwordHash === target.unattendedHash) {
              me.activePeerId = target.id;
              target.activePeerId = me.id;
              sendJson(target.ws, {
                type: 'unattended-session-start',
                sessionId,
                fromId: me.id,
                fromName: me.deviceName,
                fromDeviceType: me.deviceType
              });
              sendJson(ws, {
                type: 'connect-accepted',
                sessionId,
                targetId: target.id,
                targetName: target.deviceName,
                targetDeviceType: target.deviceType,
                unattended: true,
                permissions: { control: true, audio: true, fileTransfer: true, chat: true }
              });
              return;
            } else {
              sendJson(ws, { type: 'connect-error', message: 'Incorrect unattended access password.' });
              return;
            }
          }

          // Standard manual approval flow
          sendJson(target.ws, {
            type: 'incoming-request',
            sessionId,
            fromId: me.id,
            fromName: me.deviceName,
            fromDeviceType: me.deviceType,
            hasUnattended: Boolean(target.unattendedEnabled)
          });

          sendJson(ws, {
            type: 'connect-pending',
            sessionId,
            targetId: target.id,
            targetName: target.deviceName,
            targetDeviceType: target.deviceType,
            supportsUnattended: Boolean(target.unattendedEnabled)
          });
          break;
        }

        case 'connect-response': {
          const me = peers.get(ws.peerId);
          if (!me) return;
          const callerId = sanitizeId(msg.toId);
          const caller = peers.get(callerId);
          if (!caller) return;

          if (msg.accepted) {
            me.activePeerId = caller.id;
            caller.activePeerId = me.id;
            sendJson(caller.ws, {
              type: 'connect-accepted',
              sessionId: msg.sessionId,
              targetId: me.id,
              targetName: me.deviceName,
              targetDeviceType: me.deviceType,
              permissions: msg.permissions || { control: true, audio: true, fileTransfer: true, chat: true }
            });
          } else {
            sendJson(caller.ws, {
              type: 'connect-rejected',
              sessionId: msg.sessionId,
              targetId: me.id,
              reason: msg.reason || 'Connection declined by remote device.'
            });
          }
          break;
        }

        case 'signal': {
          const targetId = sanitizeId(msg.toId);
          const target = peers.get(targetId);
          if (!target) return;
          sendJson(target.ws, {
            type: 'signal',
            fromId: ws.peerId,
            sessionId: msg.sessionId,
            signalType: msg.signalType,
            payload: msg.payload
          });
          break;
        }

        case 'end-session': {
          const me = peers.get(ws.peerId);
          const targetId = sanitizeId(msg.toId || me?.activePeerId);
          if (me) me.activePeerId = null;
          if (targetId && peers.has(targetId)) {
            const target = peers.get(targetId);
            if (target.activePeerId === ws.peerId) {
              target.activePeerId = null;
            }
            sendJson(target.ws, {
              type: 'session-ended',
              fromId: ws.peerId,
              reason: msg.reason || 'Remote device ended the session.'
            });
          }
          break;
        }

        case 'relay': {
          const targetId = sanitizeId(msg.toId);
          const target = peers.get(targetId);
          if (!target) {
            sendJson(ws, {
              type: 'relay-error',
              toId: targetId,
              message: `Device ${targetId} is offline or not open in DeskLink.`
            });
            return;
          }
          sendJson(target.ws, {
            type: 'relay',
            fromId: ws.peerId,
            payload: msg.payload
          });
          break;
        }

        case 'ping': {
          sendJson(ws, { type: 'pong', ts: msg.ts });
          break;
        }
      }
    });

    ws.on('close', () => {
      if (!ws.peerId) return;
      const me = peers.get(ws.peerId);
      if (me && me.ws === ws) {
        if (me.activePeerId && peers.has(me.activePeerId)) {
          const other = peers.get(me.activePeerId);
          if (other.activePeerId === ws.peerId) {
            other.activePeerId = null;
          }
          sendJson(other.ws, {
            type: 'session-ended',
            fromId: ws.peerId,
            reason: 'Remote device disconnected.'
          });
        }
        peers.delete(ws.peerId);
      }
    });
  });

  // Heartbeat cleanup
  const interval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 25000);

  wss.on('close', () => clearInterval(interval));
  return wss;
}

// Generate or load local self-signed HTTPS cert for LAN mobile testing
function getOrCreateCert() {
  const certDir = path.join(__dirname, '.certs');
  const keyPath = path.join(certDir, 'key.pem');
  const certPath = path.join(certDir, 'cert.pem');

  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return {
      key: fs.readFileSync(keyPath, 'utf8'),
      cert: fs.readFileSync(certPath, 'utf8')
    };
  }

  const lanIps = getLanAddresses().map((a) => a.address);
  const altNames = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' },
    ...lanIps.map((ip) => ({ type: 7, ip }))
  ];

  const attrs = [{ name: 'commonName', value: 'DeskLink Local' }];
  const pems = selfsigned.generate(attrs, {
    days: 365,
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [
      { name: 'basicConstraints', cA: true },
      { name: 'subjectAltName', altNames }
    ]
  });

  fs.mkdirSync(certDir, { recursive: true });
  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  return { key: pems.private, cert: pems.cert };
}

// Start HTTP server
const httpServer = http.createServer(app);
attachWebSocketServer(httpServer);

httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
  const lans = getLanAddresses();
  console.log('\n=================================================');
  console.log('  DeskLink (AnyDesk Web Clone) Server Running!');
  console.log('=================================================');
  console.log(`  Local HTTP:   http://localhost:${HTTP_PORT}`);
  if (!IS_CLOUD && lans.length) {
    console.log(`  LAN HTTP:     http://${lans[0].address}:${HTTP_PORT}`);
  }
});

// Start HTTPS server when running locally so mobile browsers allow WebRTC + PWA
if (!IS_CLOUD) {
  try {
    const creds = getOrCreateCert();
    const httpsServer = https.createServer(creds, app);
    attachWebSocketServer(httpsServer);
    httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
      const lans = getLanAddresses();
      console.log(`  Local HTTPS:  https://localhost:${HTTPS_PORT}`);
      if (lans.length) {
        console.log(`  Mobile HTTPS: https://${lans[0].address}:${HTTPS_PORT}  <-- Open this on your phone!`);
      }
      console.log('=================================================\n');
    });
  } catch (err) {
    console.warn('Could not start local HTTPS server:', err.message);
  }
}
