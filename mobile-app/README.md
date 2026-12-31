# Orvix Mobile App (React Native + Expo)

React Native (JavaScript, Expo SDK 58) mobile client for the **Orvix** messaging backend.

## Included Features
- **Authentication:** Google OAuth 2.0 via backend HTTPS relay (`expo-web-browser` + one-time SHA-256 `/claim` polling for Expo Go/Android), secure JWT storage with `expo-secure-store`
- **Chats & Groups:** Real-time Socket.IO messaging, optimistic sending, typing indicators, presence dots, delivery/read ticks, filter chips (`All`, `Unread`, `Groups`, `Favorites`, `Archived`), search, new direct chat, create group, pin/mute/archive/favorite preferences, full **group admin management** (rename, description, icon, add/remove members, promote/demote admins)
- **Rich File Sharing & Chat Room:**
  - Attachment popover with **Photos & Videos**, **Document** (`expo-document-picker`, PDF/DOCX/ZIP/etc.), and **Camera**
  - Fullscreen **Attachment Preview Modal** with caption & **View-Once `(1)`** toggle (up to 50 MB)
  - Tappable **Document** and **Video** cards, **Image Lightbox**, **View-Once `(1)` viewer**
  - Reply quotes, **Forward**, **Copy**, quick emoji reactions, star/unstar, **Message Info** (delivered/read receipts), edit (15m window), delete for me / everyone, **Search inside chat**, load earlier messages
- **Voice & Video Calling (WebRTC):**
  - Full peer-to-peer 1-to-1 and mesh group calling (`react-native-webrtc`) wired to `backend/src/socket/callHandlers.js`
  - Opus FEC/DTX SDP tuning, STUN/TURN from `/api/calls/ice-servers`, adaptive network quality bars, mute, camera toggle/escalate, front/back flip, tap-to-swap PiP, minimized bar, add participant mid-call
  - **Voice** & **Video** buttons in chat header and call-back buttons in Calls tab
- **Status (24h Stories):** My status & others list, create text/photo status, viewer with progress bars, delete & viewer list
- **Profile & Settings:** Display name & about, upload/remove avatar, privacy controls, starred messages, Obsidian Dark / Violet Light theme toggle, logout

## Running in Expo Go (Messaging, File Sharing, Status, Settings)
```bash
cd mobile-app
npx expo start -c
```
> Expo Go runs everything **except live WebRTC media** (Expo Go does not ship the native `react-native-webrtc` library; the app loads WebRTC safely so Expo Go will not crash).

## Enabling Live Voice & Video Calling (Custom Dev Build APK)
Because `react-native-webrtc` requires native Android/iOS code, build your own internal dev APK using **EAS Build** (cloud build — no Android Studio required on Windows):

```bash
cd mobile-app
npx eas-cli login
npx eas-cli build --profile development --platform android
```
Install the generated APK on your Android phone, then start Metro with:
```bash
npx expo start --dev-client
```
Both **Video** and **Voice** calling will now work natively between mobile ↔ mobile and mobile ↔ web!
