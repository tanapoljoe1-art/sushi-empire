# Handoff — Sushi Empire (2026-07-21, รอบ 20.1 bugfix audit)

## three.js 0.170 -> 0.187: on main and deployed 2026-12-13 (owner's go)
- `package.json` `"three": "^0.187.0"`; `kitchen-scene.js` swaps `Clock` for `Timer` (`update()` then `getElapsed()`).
- Checked: `npm run build` passes; the kitchen 3D panel renders the same as 0.170 (side by side), no new console error (one 404 was there before too).
- `npm run test:deep` could not run its browser part: playwright wants chromium headless shell 1228 (`npx playwright install`); its server checks passed.
- **Found while deploying:** the live site serves raw `public/` (`src="/src/main.js"`, no Vite build), so the browser cannot resolve the bare `import('three')` ("Failed to resolve module specifier 'three'"). The 3D kitchen panel never turns on live; the 2D emoji chef shows instead. `socket.io-client` fails the same way. Verified after the deploy: live files match `public/` byte for byte, the game runs, these two warnings were there before. The three version therefore changes nothing on live. Fix (not done, owner to decide): an import map in `public/index.html` pointing `three` at jsdelivr `three@0.187.0`, or have Render run `npm run build` and serve `dist/`.

## State
- **version:** `1.6.1` (bugfix after deep audit)
- Previous feature: 1.6.0 situational caps / fusion cookbook

### Bugs fixed in audit
1. **load idle used uncapped upgrades** — `applyUpgradeFxWithCaps()` now runs inside `load()` before AFK idle pay
2. **initQuests crash** on missing/null `activeDailyIds` / `daily:null` (corrupted save)
3. **hasUnclaimedQuests / renderQuests** null-safe
4. **showPrestModal** showed wrong flat +10%×lv text (now soft-cap curve)
5. **Spectate XSS** — host name in snapshot panel now `escapeHtml`
6. **Server chat/reaction** strip `<>` and cap emoji length
7. **updateUI** null-safe getEl (no throw if HUD node missing)

### Audit suite (Playwright) — 18/18 pass
load, version, soft-caps q/speed/idle/golden, staff 0.85, deco 0.50, corrupt quests, ach 35/secret 14, mobile overflow, settings stats, prestige ETA, fusion hints+clue, earn preview, no fatal errors

### Open
- Render Manual Deploy after push


---

# Handoff — Sushi Empire (2026-07-21, รอบ 20)

## Paths
- Working: `/Users/noblemonobluefin/projects/sushi-empire-review/` · `sushi-empire/`
- GitHub: `tanapoljoe1-art/sushi-empire` · `main`
- Live: `sushi-empire.onrender.com` · Root Directory = `sushi-empire`

## State
- **version:** `1.6.0`

### Done รอบ 20
1. **Situational mult soft-caps** (`BAL.sit`) — omakase/premium/viral/VIP/perfect/order/event + **product cap ×3.5**
2. Fusion tag mults ลดลงเล็กน้อย (earn/rush/streak)
3. **Failed fusion** — เสีย 1 ชิ้น/ชนิด + ใบ้ progressive; partial refund ส่วนที่เหลือ
4. **Cookbook hints** `#fusionHints` — เปิดทีละช่องตามจำนวนที่ค้นพบ
5. **Menu roles** UI (เร็ว / บาลานซ์ / พรีเมียม / Fusion / ลับ)
6. Haptic ตอน streak milestone

### Smoke
- Lv8 fusion: ใบ้ 0/13 · fail rice+gold → 💡 ใกล้แล้ว  
- menu roles บน main  
- build ผ่าน

### Open
- Render **Manual Deploy** หลัง push (auto-deploy ยังพัง)

## Next
1. Deploy มือ + เช็ค v1.6.0  
2. Active skill ปุ่ม / roster limit / content  
3. Bug bash ต่อ  

## Dev
```bash
cd /Users/noblemonobluefin/projects/sushi-empire-review/sushi-empire
node server.js && npx vite build
```

