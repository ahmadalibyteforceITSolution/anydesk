# anydesk

**DeskLink** — A mobile-first **AnyDesk-style Remote Screen Sharing Web App (PWA)** built with Node.js, Express, WebSockets, and WebRTC.

## Features

- **Installable Mobile Web App (PWA)** — Open on Android/iOS and tap **Install / Add to Home Screen** for a fullscreen native-like experience.
- **9-Digit AnyDesk-Style Address ID** — Persistent ID per device with 1-tap **Copy** and **Share Connect Link**.
- **Mobile-to-Mobile Sharing Modes**:
  - **Screen Share** (`getDisplayMedia`)
  - **Rear & Front Camera** (live switch mid-session)
  - **Photo / Live Interactive Board** (share screenshots/photos and annotate live from either phone)
- **Live Remote Touch Pointer & Drawing Annotations** — Tap ripples, glowing cursor, and real-time freehand drawing over the shared screen.
- **Encrypted P2P Chat, Clipboard Sync & File Transfer** — Send messages, text/OTPs, photos, and files directly peer-to-peer over WebRTC DataChannels.
- **Accept / Decline Security Prompt & Unattended Access Password** — Full permission control before any session starts.
- **Built-in QR Code & Local HTTPS** — Scan the QR code on the same Wi-Fi to open on any mobile phone immediately.

## Quick Start (Local / Wi-Fi Mobile Testing)

```bash
npm install
npm start
```

- **PC Browser**: `http://localhost:3000` (or `https://localhost:3443`)
- **Mobile Phones (same Wi-Fi)**: Tap the **QR icon** in the top-right bar and scan with your phone camera (opens `https://<your-pc-ip>:3443`).
  - *Note*: On first open over local Wi-Fi HTTPS, tap **Advanced → Proceed** once for the local self-signed certificate so WebRTC & PWA Install work properly.

## Deploy Online (Access Over Mobile Data / 4G / 5G)

Deploy this repo directly on **Render**, **Railway**, or **Fly.io** as a Node.js web service:
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- The server automatically uses `process.env.PORT` with the host's HTTPS certificate.
