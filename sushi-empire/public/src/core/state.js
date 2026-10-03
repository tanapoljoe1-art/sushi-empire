// ── Game state & persistence ──────────────────────────────────────────────────
import { UPGRADES, MENUS, BRANCHES } from '../data.js';
import { updateUI } from '../ui/render.js';
import { isTitleVisible } from './dom.js';

/**
 * Economy curve: generous early → soft mid → hard soft-cap late.
 * Income mult grows with level but flattens hard after 30/50 so prestige
 * stays the real late-game lever (not infinite level grind).
 */
export const BAL = {
  incomeLvMult: (lv) => {
    const L = Math.max(1, lv || 1);
    // Lv1–10: +10%/lv → 1.90 at 10
    if (L <= 10) return 1 + (L - 1) * 0.10;
    // Lv11–15: +7%/lv → ~2.25 at 15
    if (L <= 15) return 1 + 9 * 0.10 + (L - 10) * 0.07;
    // Lv16–30: +4%/lv → ~2.85 at 30
    if (L <= 30) return 1 + 9 * 0.10 + 5 * 0.07 + (L - 15) * 0.04;
    // Lv31–50: +1.5%/lv → ~3.15 at 50
    if (L <= 50) return 1 + 9 * 0.10 + 5 * 0.07 + 15 * 0.04 + (L - 30) * 0.015;
    // 50+: tiny drip (+0.3%/lv) capped at ~3.6
    return Math.min(3.6, 1 + 9 * 0.10 + 5 * 0.07 + 15 * 0.04 + 20 * 0.015 + (L - 50) * 0.003);
  },
  // Upgrade costs: soft early, steeper mid, hard after level 5 of a node
  upgradeCost: (base, lvl) => {
    if (lvl <= 0) return Math.round(base);
    let growth = 1.55;
    if (lvl >= 3) growth = 1.72;
    if (lvl >= 5) growth = 1.95;
    if (lvl >= 7) growth = 2.15; // soft-cap deep stacks
    return Math.round(base * Math.pow(growth, lvl));
  },
  ratingGain: (streak) => streak >= 15 ? 4 : streak >= 10 ? 3 : streak >= 5 ? 2 : 1,
  // Miss less punishing at low level; story flags can soften/harden
  missRatingLoss: (g) => {
    let loss = (g.level || 1) < 5 ? -3 : -5;
    if (g.storyFlags?.criticFriend) loss += 2; // -1 or -3
    if (g.storyFlags?.rivalHate) loss -= 1;
    if (g.staffCriticProof) loss = Math.min(-1, Math.ceil(loss / 2));
    return Math.min(-1, loss);
  },
  /** Rough rating points still needed to hit target level (for ETA UI). */
  ratingToLevel: (fromLv, toLv) => {
    const a = Math.max(1, fromLv || 1);
    const b = Math.max(a, toLv || a);
    // Each level-up after full bar (100 rating) — approximate remaining in current bar
    return Math.max(0, (b - a) * 100);
  },
  // Soft caps after all upgrade fx are applied (prevent infinite queue / speed stack)
  maxQSize: 6,
  maxSpeedMult: 3.0,
  maxStorageMult: 3.0,
  maxPatMult: 3.0,
  // Staff / deco income soft caps (additive bonuses before ×earn)
  maxStaffIncome: 0.85,  // +85%
  maxStaffSpeed: 0.70,
  maxStaffPat: 0.90,
  maxDecoIncome: 0.50,   // +50% from décor (staff deco mult already clamps to 0.55)
  // Situational multipliers (applied after base stack)
  sit: {
    omakase: 1.35,       // was 1.5
    premium: 1.22,       // was 1.3
    viral: 1.15,         // was 1.2
    vip: 1.40,           // was 1.5
    vipStaff: 1.70,      // was 2.0 with VIP skill
    orderMatch: 1.20,    // was 1.25
    orderMiss: 0.70,     // was 0.65 (slightly less punishing)
    perfect: 1.30,       // was 1.35
    eventEarnCap: 2.25,  // cap any single event earnMult
    fusionRushCap: 1.25, // was up to 1.4
    fusionEarnCap: 1.20, // was up to 1.3
    productCap: 3.5,     // max product of all situational mults after base
  },
};

export function defaultState() {
  return {
    saveVersion: 6,
    money: 150, rating: 0, level: 1,
    menu: 'salmon', cooking: false, plateReady: false,
    streak: 0, served: 0, vipServed: 0, rushCleared: 0, mgWins: 0,
    // Achievement counters (persist across prestige where listed in doPrestige keep)
    perfectCount: 0,
    orderMatchCount: 0,
    orderMatchStreak: 0,
    maxOrderMatchStreak: 0,
    festivalHosted: 0,
    rivalWins: 0,
    secretServed: 0,
    fusionServed: 0,
    queue: [],
    up: { kitchen:0, waiter:0, marketing:0, patience:0, storage:0, autoChef:0, golden:0, mastery:0, franchise:0, express:0, taste:0, outpost:0 },
    speedMult: 1, autoServe: false, qSize: 1, patMult: 1, storageMult: 1, autoChef: false,
    goldenBonus: 1, xpMult: 1, idleMult: 1, perfectPad: 0, branchIdleBonus: 0,
    speedBurstCooks: 0, // remaining cooks at 2× speed (from staffSpeedBurst)
    // Events scheduler
    eventCooldowns: {}, // { eventId: timestamp when available again }
    nextEventAt: 0,     // timestamp of next event attempt
    // Feature unlock toasts already shown
    featureUnlockToast: {},
    // Temporary boosts (influencer etc.)
    tempQSizeBonus: 0,
    tempQSizeUntil: 0,
    tempMarketingNerf: 0,
    tempMarketingUntil: 0,
    // Daily special: { dayKey, menuId, mult }
    dailySpecial: { dayKey: '', menuId: null, mult: 1.75 },
    // Quest counters beyond defaults
    qDailyExtra: { specialServed: 0 },
    ing: { rice:10, salmon:5, tuna:3, shrimp:3, uni:2, nori:5 },
    lastSave: Date.now(),
    ach: {},
    branches: [
      {id:'main',owned:true},{id:'mall',owned:false},
      {id:'beach',owned:false},{id:'airport',owned:false},{id:'tokyo',owned:false},
    ],
    activeBranch: 'main',
    // branchId → hired staff id (manager for idle bonus)
    branchManagers: {},
    activeEvent: null, eventTimeLeft: 0,
    prestigeLevel: 0, prestigeIncomeMult: 1, prestigeSpeedBonus: 0,
    prestigeStars: 0,
    prestShop: {},
    shopIncomeBonus: 0, shopSpeedBonus: 0, shopStartBonus: 0,
    shopPatBonus: 0, shopVipTipBonus: 0, shopEventCdMult: 1,
    // Staff
    staff: {},
    staffSpeedBonus:0, staffPatBonus:0, staffIncomeBonus:0,
    staffStreakGuard:false, staffOmakaseBonus:false, staffDecoBonus:false,
    staffRiceDiscount:false, staffSpeedBurst:false, staffVipBonus:false,
    staffPremiumBonus:false, staffCriticProof:false, staffLeaderBonus:false,
    staffEventBonus:false, staffTrainerBonus:false, staffPhotoBonus:false,
    staffViralBonus:false, staffSecretMenu:false, staffExtraRating:false,
    staffDecoMult: 1,
    // Decorations — multi-slot (wall / counter / light / floor)
    deco: { owned:[], equipped:null, slots:{ wall:null, counter:null, light:null, floor:null } },
    decoRatingBonus:0, decoIncomeBonus:0, decoVipBonus:false,
    decoPatienceBonus:0, decoStreakMult:1, decoRushBonus:false, decoIdleBonus:false,
    decoSetBonus:0,
    // Quests
    quests: { daily:{}, weekly:{}, lastDailyReset:0, lastWeeklyReset:0, activeDailyIds:[], activeWeeklyIds:[] },
    qDaily:  { served:0, streak:0, moneyEarned:0, servedNomiss:0, mgWinsToday:0, perfects:0, maxStreakToday:0 },
    qWeekly: { servedWeek:0, upgradesWeek:0, eventsWeek:0, mgWinsWeek:0, perfectsWeek:0 },
    missToday: 0, totalScore: 0,
    // Fusion
    fusion: { discovered:[], newDisc:[] },
    // Mini-games
    mgHighScores: { rhythm:null, fish:null, memory:null },
    // Story + rival
    storyData: { seenChapters:{}, pendingChapters:[] },
    storyFlags: {},
    rivalWeekly: { weekKey:'', playerEarn:0, rivalTarget:0, claimed:false },
    fishMarket: { dayKey:'', prices:{}, spoilTick:0 },
    coachSeen: {},
    battlePass: { season:'', xp:0, claimed:{}, premiumClaimed:{}, premium:false, lastDay:'' },
    eventLog: [],
    festivalCdUntil: 0,
    upgTreeFilter: 'all',
    // Player
    playerName: '',
  };
}

export let G = defaultState();

/** Bump when save shape needs a migration. Written on every save. */
export const SAVE_VERSION = 6;
export const SAVE_KEY = 'SE5';
export const DECO_SLOTS = ['wall', 'counter', 'light', 'floor'];

/** Fresh multi-slot deco map (wall/counter/light/floor). */
export function defaultDecoSlots() {
  return { wall: null, counter: null, light: null, floor: null };
}

/**
 * Ensure `deco.slots` is a plain object with every DECO_SLOTS key.
 * Guards against corrupted/tampered saves where slots is a truthy non-object
 * (e.g. a string) which would throw on `s in deco.slots`.
 * Mutates and returns `deco`.
 */
export function ensureDecoSlots(deco) {
  if (!deco || typeof deco !== 'object') return deco;
  if (!deco.slots || typeof deco.slots !== 'object') {
    deco.slots = defaultDecoSlots();
  }
  DECO_SLOTS.forEach(s => {
    if (!(s in deco.slots)) deco.slots[s] = null;
  });
  return deco;
}

// Reassigning the exported `G` binding (as opposed to mutating its fields) can
// only happen inside this module — an importer holds a live *view* of G, not a
// settable reference. doPrestige() needs a full replace-with-kept-fields reset,
// so it goes through this function instead of doing `G = {...}` itself.
export function resetForPrestige(keep) {
  G = { ...defaultState(), ...keep };
  return G;
}

/** UTC calendar day key for daily leaderboard / daily special alignment */
export function dayKeyUTC(d = new Date()) {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}

// ── Migrations ────────────────────────────────────────────────────────────────
function migrateSave(data) {
  let v = Number(data.saveVersion) || 1;
  // v1 → v2: ensure prestige shop + daily special shells
  if (v < 2) {
    if (!data.prestShop || typeof data.prestShop !== 'object') data.prestShop = {};
    if (!data.dailySpecial || typeof data.dailySpecial !== 'object') {
      data.dailySpecial = { dayKey: '', menuId: null, mult: 1.75 };
    }
    if (data.prestigeStars == null) data.prestigeStars = data.prestigeLevel || 0;
    if (!data.branchManagers || typeof data.branchManagers !== 'object') data.branchManagers = {};
    if (!data.eventCooldowns || typeof data.eventCooldowns !== 'object') data.eventCooldowns = {};
    if (!data.featureUnlockToast || typeof data.featureUnlockToast !== 'object') data.featureUnlockToast = {};
    v = 2;
  }
  // v2 → v3: deco multi-slot + story flags + rival weekly
  if (v < 3) {
    if (!data.storyFlags || typeof data.storyFlags !== 'object') data.storyFlags = {};
    if (!data.rivalWeekly || typeof data.rivalWeekly !== 'object') {
      data.rivalWeekly = { weekKey: '', playerEarn: 0, rivalTarget: 0, claimed: false };
    }
    if (!data.deco || typeof data.deco !== 'object') {
      data.deco = { owned: [], equipped: null, slots: defaultDecoSlots() };
    }
    ensureDecoSlots(data.deco);
    // Migrate single equipped → slot (default counter)
    if (data.deco.equipped && !Object.values(data.deco.slots).some(Boolean)) {
      data.deco.slots.counter = data.deco.equipped;
    }
    v = 3;
  }
  // v3 → v4: fish market + coach
  if (v < 4) {
    if (!data.fishMarket || typeof data.fishMarket !== 'object') {
      data.fishMarket = { dayKey: '', prices: {}, spoilTick: 0 };
    }
    if (!data.coachSeen || typeof data.coachSeen !== 'object') data.coachSeen = {};
    v = 4;
  }
  if (v < 5) {
    if (!data.battlePass) data.battlePass = { season:'', xp:0, claimed:{}, lastDay:'' };
    if (!data.upgTreeFilter) data.upgTreeFilter = 'all';
    if (!data.up) data.up = {};
    ['express','taste','outpost'].forEach(k => { if (data.up[k] == null) data.up[k] = 0; });
    v = 5;
  }
  if (v < 6) {
    if (!Array.isArray(data.eventLog)) data.eventLog = [];
    if (data.festivalCdUntil == null) data.festivalCdUntil = 0;
    if (data.battlePass) {
      if (!data.battlePass.premiumClaimed) data.battlePass.premiumClaimed = {};
      if (data.battlePass.premium == null) data.battlePass.premium = false;
    }
    v = 6;
  }
  data.saveVersion = SAVE_VERSION;
  return data;
}

function normalizeLoadedState(parsed) {
  const migrated = migrateSave({ ...parsed });
  G = { ...defaultState(), ...migrated };

  // Reset runtime-only state
  G.queue    = [];
  G.cooking  = false;
  G.plateReady = false;
  G.saveVersion = SAVE_VERSION;

  // Guard nested objects that might be missing in old saves
  if (!G.deco || typeof G.deco !== 'object') {
    G.deco = { owned: [], equipped: null, slots: defaultDecoSlots() };
  }
  ensureDecoSlots(G.deco);
  if (!G.storyFlags) G.storyFlags = {};
  if (!G.rivalWeekly) G.rivalWeekly = { weekKey:'', playerEarn:0, rivalTarget:0, claimed:false };
  if (!G.fishMarket) G.fishMarket = { dayKey:'', prices:{}, spoilTick:0 };
  if (!G.coachSeen) G.coachSeen = {};
  if (!Array.isArray(G.eventLog)) G.eventLog = [];
  if (G.festivalCdUntil == null) G.festivalCdUntil = 0;
  if (!G.battlePass) G.battlePass = { season:'', xp:0, claimed:{}, lastDay:'' };
  if (!G.upgTreeFilter) G.upgTreeFilter = 'all';
  G.perfectPad = G.perfectPad || 0;
  G.branchIdleBonus = G.branchIdleBonus || 0;
  if (!G.fusion || typeof G.fusion !== 'object') G.fusion = { discovered:[], newDisc:[] };
  if (!Array.isArray(G.fusion.discovered)) G.fusion.discovered = [];
  if (!Array.isArray(G.fusion.newDisc)) G.fusion.newDisc = [];
  if (!G.storyData) G.storyData = { seenChapters:{}, pendingChapters:[] };
  if (!G.mgHighScores) G.mgHighScores = { rhythm:null, fish:null, memory:null };
  if (!G.quests || typeof G.quests !== 'object') G.quests = defaultState().quests;
  if (!G.quests.daily || typeof G.quests.daily !== 'object') G.quests.daily = {};
  if (!G.quests.weekly || typeof G.quests.weekly !== 'object') G.quests.weekly = {};
  if (!Array.isArray(G.quests.activeDailyIds)) G.quests.activeDailyIds = [];
  if (!Array.isArray(G.quests.activeWeeklyIds)) G.quests.activeWeeklyIds = [];
  if (!G.qDaily) G.qDaily = defaultState().qDaily;
  else G.qDaily = { ...defaultState().qDaily, ...G.qDaily };
  if (!G.qWeekly) G.qWeekly = defaultState().qWeekly;
  else G.qWeekly = { ...defaultState().qWeekly, ...G.qWeekly };
  if (!G.qDailyExtra) G.qDailyExtra = { specialServed: 0 };
  if (!G.dailySpecial) G.dailySpecial = defaultState().dailySpecial;
  if (!G.prestShop) G.prestShop = {};
  if (!G.branchManagers) G.branchManagers = {};
  if (!G.eventCooldowns) G.eventCooldowns = {};
  if (!G.featureUnlockToast) G.featureUnlockToast = {};
  if (!G.staff || typeof G.staff !== 'object') G.staff = {};
  if (!G.ach || typeof G.ach !== 'object') G.ach = {};
  // Hidden-achievement counters (old saves missing these)
  for (const k of [
    'perfectCount', 'orderMatchCount', 'orderMatchStreak', 'maxOrderMatchStreak',
    'festivalHosted', 'rivalWins', 'secretServed', 'fusionServed',
  ]) {
    if (!Number.isFinite(G[k]) || G[k] < 0) G[k] = 0;
  }

  // Merge any upgrade keys added after the save was created
  G.up = { ...defaultState().up, ...G.up };

  // Merge any branches added after the save was created
  if (!Array.isArray(G.branches)) G.branches = [];
  defaultState().branches.forEach(def => {
    if (!G.branches.find(b => b.id === def.id)) G.branches.push({ ...def });
  });

  // Clamp obvious corrupt numbers
  if (!Number.isFinite(G.money) || G.money < 0) G.money = 0;
  if (!Number.isFinite(G.level) || G.level < 1) G.level = 1;
  if (!Number.isFinite(G.served) || G.served < 0) G.served = 0;

  return G;
}

// ── Save / Load ───────────────────────────────────────────────────────────────
// Set right before a reload that replaces the save (new game, delete, import).
// Without it, the autosave timer or the pagehide save writes the old in-memory
// state back over the replacement.
let _savesLocked = false;
export function lockSaves() { _savesLocked = true; }

export function save() {
  // Nothing is played on the title screen; boot-time init (daily special,
  // market…) calling save() there wrote a save before the player's first game.
  if (_savesLocked || isTitleVisible()) return;
  G.lastSave = Date.now();
  G.saveVersion = SAVE_VERSION;
  localStorage.setItem(SAVE_KEY, JSON.stringify(G));
}

/**
 * Reset derived upgrade fields, run every upgrade fx, then hard soft-caps.
 * Shared by load() and game.reapplyUpgradeFx() so AFK idle and live play match.
 */
export function applyUpgradeFxWithCaps() {
  G.speedMult = 1; G.autoServe = false; G.qSize = 1; G.patMult = 1; G.storageMult = 1;
  G.autoChef = false; G.goldenBonus = 1; G.xpMult = 1; G.idleMult = 1;
  G.perfectPad = 0; G.branchIdleBonus = 0;
  UPGRADES.forEach(u => u.fx(G));
  G.qSize = Math.min(BAL.maxQSize ?? 6, Math.max(1, G.qSize || 1));
  G.speedMult = Math.min(BAL.maxSpeedMult ?? 3, Math.max(1, G.speedMult || 1));
  G.storageMult = Math.min(BAL.maxStorageMult ?? 3, Math.max(1, G.storageMult || 1));
  G.patMult = Math.min(BAL.maxPatMult ?? 3, Math.max(1, G.patMult || 1));
}

export function load() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    const prevVer = Number(parsed.saveVersion) || 1;
    normalizeLoadedState(parsed);

    // Re-apply upgrade effects THEN soft-caps before idle math (idle used to
    // run on uncapped stacks if caps were only applied later in main.js)
    applyUpgradeFxWithCaps();

    // Persist migrations immediately so next load sees current SAVE_VERSION
    if (prevVer < SAVE_VERSION) {
      localStorage.setItem(SAVE_KEY, JSON.stringify(G));
    }

    // Idle earnings while away (after caps so AFK pay matches live balance)
    // One welcome-back modal for both sources — branch pay used to land silently.
    const elapsed = (Date.now() - G.lastSave) / 1000;
    const chefEarn   = elapsed > 30 && G.autoChef ? _applyIdleEarnings(elapsed) : 0;
    const branchEarn = elapsed > 60 ? _applyBranchIdleEarnings(elapsed) : 0;
    if (chefEarn + branchEarn > 0) _showIdleModal(elapsed, chefEarn, branchEarn);
  } catch (e) {
    console.error('Save load error:', e);
  }
}

/** Export payload: wrapper with checksum for paste safety */
export function buildExportPayload() {
  G.saveVersion = SAVE_VERSION;
  G.lastSave = Date.now();
  const data = JSON.parse(JSON.stringify(G));
  // Strip runtime noise
  data.queue = [];
  data.cooking = false;
  data.plateReady = false;
  const body = JSON.stringify(data);
  const checksum = simpleChecksum(body);
  return {
    magic: 'SUSHI_EMPIRE_SAVE',
    v: SAVE_VERSION,
    exportedAt: new Date().toISOString(),
    checksum,
    data,
  };
}

function simpleChecksum(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function exportSaveDownload() {
  const payload = buildExportPayload();
  localStorage.setItem(SAVE_KEY, JSON.stringify(payload.data));
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sushi-empire-${dayKeyUTC()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return payload;
}

export async function exportSaveClipboard() {
  const payload = buildExportPayload();
  localStorage.setItem(SAVE_KEY, JSON.stringify(payload.data));
  const text = JSON.stringify(payload);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: 'clipboard' };
    }
  } catch (_) {}
  // Fallback: prompt select
  return { ok: true, method: 'text', text };
}

/**
 * Parse import text (raw SE5 JSON or wrapped payload).
 * Returns { ok, error?, data? }
 */
export function parseImportText(text) {
  if (!text || typeof text !== 'string') return { ok: false, error: 'ไม่มีข้อมูล' };
  let raw = text.trim();
  // Strip accidental markdown fences
  if (raw.startsWith('```')) {
    raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'JSON ไม่ถูกต้อง' };
  }
  let data = parsed;
  if (parsed && parsed.magic === 'SUSHI_EMPIRE_SAVE' && parsed.data) {
    if (parsed.checksum) {
      const body = JSON.stringify(parsed.data);
      if (simpleChecksum(body) !== parsed.checksum) {
        return { ok: false, error: 'Checksum ไม่ตรง — ไฟล์อาจเสีย' };
      }
    }
    data = parsed.data;
  }
  if (!data || typeof data !== 'object') return { ok: false, error: 'รูปแบบเซฟไม่รู้จัก' };
  // Sanity: must look like a game save
  if (data.money == null && data.level == null && !data.up) {
    return { ok: false, error: 'ไม่ใช่เซฟ Sushi Empire' };
  }
  return { ok: true, data };
}

/** Apply import and persist. Caller should reload for clean re-init. */
export function applyImportData(data) {
  const cleaned = migrateSave({ ...data });
  cleaned.queue = [];
  cleaned.cooking = false;
  cleaned.plateReady = false;
  cleaned.saveVersion = SAVE_VERSION;
  cleaned.lastSave = Date.now();
  localStorage.setItem(SAVE_KEY, JSON.stringify(cleaned));
  lockSaves();
  return cleaned;
}

function _idleIncomeMult() {
  let mult = (G.idleMult || 1) * (G.goldenBonus || 1);
  if (G.decoIdleBonus) mult *= 2;
  return mult;
}

function _applyIdleEarnings(elapsed) {
  const m  = MENUS.find(x => x.id === G.menu);
  if (!m) return 0;
  const br = BRANCHES.find(b => b.id === G.activeBranch);
  const spd = G.speedMult + G.prestigeSpeedBonus + (G.staffSpeedBonus || 0);
  const cycles = Math.floor(elapsed / (m.time / 1000 / spd));
  if (cycles <= 0) return 0;

  // Effective ingredient cost (Rice Master skill)
  const need = { ...m.ing };
  if (G.staffRiceDiscount && need.rice) need.rice = Math.max(0, need.rice - 1);

  const keys = Object.keys(need).filter(k => need[k] > 0);
  const maxCycles = keys.length
    ? Math.min(cycles, ...keys.map(k => Math.floor((G.ing[k] || 0) / need[k])))
    : cycles;
  if (maxCycles <= 0) return 0;

  let earn = Math.round(
    maxCycles * m.price * G.level * (br ? br.mult : 1)
    * G.prestigeIncomeMult
    * (1 + (G.staffIncomeBonus || 0))
    * (1 + (G.decoIncomeBonus  || 0))
    * BAL.incomeLvMult(G.level)
    * _idleIncomeMult()
  );
  // Fusion Idle+ tag
  if (m.isFusion && (m.tags || []).some(t => /Idle/i.test(t))) earn = Math.round(earn * 1.25);

  G.money += earn;
  keys.forEach(k => G.ing[k] = Math.max(0, (G.ing[k] || 0) - need[k] * maxCycles));
  return earn;
}

function _showIdleModal(elapsed, chefEarn, branchEarn) {
  const src = [];
  if (chefEarn > 0)   src.push(`เชฟ AI +${chefEarn.toLocaleString()} ฿`);
  if (branchEarn > 0) src.push(`สาขาอื่น +${branchEarn.toLocaleString()} ฿`);
  const mins = Math.floor(elapsed / 60);
  document.getElementById('idleAmt').innerText  = `+${(chefEarn + branchEarn).toLocaleString()} ฿`;
  document.getElementById('idleSrc').innerText  = src.join(' · ');
  document.getElementById('idleTime').innerText = mins >= 60
    ? `ไม่อยู่ ${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`
    : `ไม่อยู่ ${mins} นาที`;
  document.getElementById('idleModal').classList.add('vis');
}

function _applyBranchIdleEarnings(elapsed) {
  const idleM = _idleIncomeMult();
  let total = 0;
  G.branches.forEach(b => {
    if (!b.owned || b.id === G.activeBranch) return;
    const bd = BRANCHES.find(x => x.id === b.id);
    if (!bd) return;
    let m = idleM;
    const mid = G.branchManagers && G.branchManagers[b.id];
    if (mid && G.staff && G.staff[mid]?.hired) {
      const lv = G.staff[mid].level || 1;
      const mood = (G.staff[mid].mood ?? 100) / 100;
      m *= 1.2 + lv * 0.08 * (0.5 + 0.5 * mood);
    }
    // same formula as the live 1 s branch tick in main.js (incl. Outpost bonus)
    const earn = Math.round(bd.idleRate * (elapsed / 60) * m * (1 + (G.branchIdleBonus || 0)));
    G.money += earn;
    total += earn;
  });
  return total;
}

export function closeIdle() {
  document.getElementById('idleModal').classList.remove('vis');
  updateUI();
  save();
}
