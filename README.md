# DeskLink (AnyDesk Clone — Web + Android APK)

**DeskLink** is a mobile-first **AnyDesk-style Remote Screen Sharing & Control** application with:
1. **Live Web App (PWA)** — instant browser & home-screen installation on Android, iPhone, Windows, and Mac.
2. **Native Android App (`DeskLink-Android.apk`)** — full OS-level screen sharing across all apps (`MediaProjection`) plus real remote touch taps, swipes, and Back/Home/Recents control (`AccessibilityService`).

---

## Download on Mobile

- **Android Phone (Full Screen Control APK)**:
  Download directly from GitHub Releases:
  `https://github.com/ahmadalibyteforceITSolution/anydesk/releases/latest/download/DeskLink-Android.apk`
  *(Or tap **Download** in the top bar of the DeskLink web app!)*
- **Android / Desktop Instant Web App (PWA)**:
  Open your Vercel URL in Chrome/Edge and tap **Download → Install Web App Now**.
- **iPhone / iPad (iOS Safari)**:
  Open your Vercel URL in **Safari**, tap **Share (↑)**, then tap **Add to Home Screen**.

---

## How Signaling Works (Zero-Config on Vercel + Local)

DeskLink uses native browser **WebRTC (`RTCPeerConnection` + `RTCDataChannel`)** with automatic multi-transport signaling:
1. **Local / LAN Wi-Fi (`node server.js`)**: Automatically uses the built-in WebSocket server (`ws://` / `wss://`).
2. **Vercel / Android APK (Global 4G/5G/Wi-Fi)**: Automatically connects via **MQTT-over-WSS** (`broker.emqx.io` / `broker.hivemq.com`) with an automatic **HTTPS `/api/signal`** serverless fallback on port 443.

---

## Run Locally (PC + Mobile on Same Wi-Fi)

```bash
npm install
npm start
```

- **PC Browser**: `http://localhost:3000`
- **Mobile Phones (same Wi-Fi)**: Tap the **QR icon** in the top-right bar and scan with your phone camera (opens `https://<your-pc-ip>:3443`).

---

## Deploy on Vercel

1. Import this repository at https://vercel.com/new.
2. Click **Deploy** — [vercel.json](vercel.json) serves `public/` statically over HTTPS and mounts `api/signal.js` at `/api/signal`.
3. Every push to `main` also triggers `.github/workflows/build-apk.yml` to build and publish the latest `DeskLink-Android.apk` automatically.
