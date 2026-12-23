import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { CardData, CardRarity } from '../types/card';
import { CANONICAL_CARDS } from '../data/canonicalCards';
import {
  StarterRace,
  PACK_COST_POINTS,
  WIN_REWARD_POINTS,
  LOSS_REWARD_POINTS,
  CARDS_PER_PACK,
  STARTER_FREE_PACKS,
  PERIODIC_PACK_INTERVAL_MS,
  buildStarterRaceDeck,
  buildCollectionFromCards,
  validateDeckAgainstCollection,
  trimDeckToCollection,
} from '../utils/progression';
import {
  ACHIEVEMENTS,
  evaluateAchievements,
  findCampaignStageById,
  isCampaignStageUnlocked,
} from '../utils/campaigns';
import {
  CosmeticKind,
  PLAYMAT_CATALOG,
  CARD_BACK_CATALOG,
  INITIAL_GOLD_CATALOG,
  isValidPlaymatId,
  isValidCardBackId,
  isValidInitialGoldId,
} from '../utils/cosmetics';

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);
const DATA_DIR = process.env.MYL_DATA_DIR || path.resolve(currentDir, '..', '..', 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const SOLO_TICKETS_FILE = path.join(DATA_DIR, 'solo-tickets.json');

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SOLO_TICKET_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface StoredUserDeck {
  id: string;
  name: string;
  description?: string;
  cardNumbers: number[];
  createdAt: number;
  updatedAt: number;
}

export interface LastPackPullSummary {
  cardNumbers: number[];
  newCardNumbers: number[];
  sourceLabel: string;
  openedAt: number;
}

export interface UserAccount {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  starterRace: StarterRace;
  points: number;
  wins: number;
  losses: number;
  onlineWins: number;
  packsOpened: number;
  freePacksAvailable: number;
  lastPeriodicPackClaimAt: number;
  completedCampaignStages: string[];
  claimedAchievements: string[];
  collection: Record<number, number>;
  decks: StoredUserDeck[];
  activeDeckId: string;
  ownedPlaymats: string[];
  ownedCardBacks: string[];
  ownedInitialGolds: string[];
  equippedPlaymatId: string;
  equippedCardBackId: string;
  equippedInitialGoldId: string;
  lastPackPull?: LastPackPullSummary | null;
  createdAt: number;
}

export interface PublicUserProfile {
  id: string;
  username: string;
  starterRace: StarterRace;
  points: number;
  wins: number;
  losses: number;
  onlineWins: number;
  packsOpened: number;
  freePacksAvailable: number;
  lastPeriodicPackClaimAt: number;
  completedCampaignStages: string[];
  claimedAchievements: string[];
  collection: Record<number, number>;
  decks: StoredUserDeck[];
  activeDeckId: string;
  ownedPlaymats: string[];
  ownedCardBacks: string[];
  ownedInitialGolds: string[];
  equippedPlaymatId: string;
  equippedCardBackId: string;
  equippedInitialGoldId: string;
  lastPackPull?: LastPackPullSummary | null;
  createdAt: number;
}

interface SessionRecord {
  userId: string;
  createdAt: number;
}

interface SoloMatchTicket {
  userId: string;
  createdAt: number;
  campaignStageId?: string;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeJsonAtomic(filePath: string, data: unknown) {
  ensureDataDir();
  const serialized = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    fs.writeFileSync(filePath, serialized, 'utf8');
  }
  // En Netlify, copia cada cambio a almacenamiento permanente
  (globalThis as any).__mylPersist?.(path.basename(filePath), serialized);
}

function loadRecordMap<T extends { createdAt: number }>(
  filePath: string,
  ttlMs: number
): Map<string, T> {
  const map = new Map<string, T>();
  try {
    ensureDataDir();
    if (!fs.existsSync(filePath)) return map;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    const now = Date.now();
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        const rec = v as T;
        if (rec && typeof rec.createdAt === 'number' && now - rec.createdAt <= ttlMs) {
          map.set(k, rec);
        }
      }
    }
  } catch (e) {
    console.warn(`Error loading ${path.basename(filePath)}:`, e);
  }
  return map;
}

function saveRecordMap<T>(filePath: string, map: Map<string, T>) {
  try {
    const obj: Record<string, T> = {};
    for (const [k, v] of map.entries()) {
      obj[k] = v;
    }
    writeJsonAtomic(filePath, obj);
  } catch (e) {
    console.warn(`Error saving ${path.basename(filePath)}:`, e);
  }
}

// Persistent session and solo match ticket stores (backed by disk JSON)
const sessions = loadRecordMap<SessionRecord>(SESSIONS_FILE, SESSION_TTL_MS);
const soloMatchTickets = loadRecordMap<SoloMatchTicket>(SOLO_TICKETS_FILE, SOLO_TICKET_TTL_MS);

function normalizeUserAccount(u: any): UserAccount {
  const createdAt = typeof u.createdAt === 'number' ? u.createdAt : Date.now();
  const normalizedCollection: Record<number, number> = {};
  if (u.collection && typeof u.collection === 'object') {
    for (const [k, v] of Object.entries(u.collection)) {
      const num = Number(k);
      const count = Number(v);
      if (Number.isFinite(num) && Number.isFinite(count) && count > 0) {
        normalizedCollection[num] = count;
      }
    }
  }
  const rawOwnedPlaymats = Array.isArray(u.ownedPlaymats)
    ? u.ownedPlaymats.filter((id: unknown): id is string => typeof id === 'string' && isValidPlaymatId(id))
    : [];
  const ownedPlaymats = Array.from(new Set(['classic', ...rawOwnedPlaymats]));

  const rawOwnedCardBacks = Array.isArray(u.ownedCardBacks)
    ? u.ownedCardBacks.filter((id: unknown): id is string => typeof id === 'string' && isValidCardBackId(id))
    : [];
  const ownedCardBacks = Array.from(new Set(['classic', ...rawOwnedCardBacks]));

  const rawOwnedInitialGolds = Array.isArray(u.ownedInitialGolds)
    ? u.ownedInitialGolds.filter((id: unknown): id is string => typeof id === 'string' && isValidInitialGoldId(id))
    : [];
  const ownedInitialGolds = Array.from(new Set(['oro_inicial', ...rawOwnedInitialGolds]));

  const equippedPlaymatId =
    typeof u.equippedPlaymatId === 'string' && ownedPlaymats.includes(u.equippedPlaymatId)
      ? u.equippedPlaymatId
      : 'classic';
  const equippedCardBackId =
    typeof u.equippedCardBackId === 'string' && ownedCardBacks.includes(u.equippedCardBackId)
      ? u.equippedCardBackId
      : 'classic';
  const equippedInitialGoldId =
    typeof u.equippedInitialGoldId === 'string' && ownedInitialGolds.includes(u.equippedInitialGoldId)
      ? u.equippedInitialGoldId
      : 'oro_inicial';

  return {
    ...u,
    onlineWins: typeof u.onlineWins === 'number' ? u.onlineWins : 0,
    freePacksAvailable: typeof u.freePacksAvailable === 'number' ? u.freePacksAvailable : 0,
    lastPeriodicPackClaimAt:
      typeof u.lastPeriodicPackClaimAt === 'number' ? u.lastPeriodicPackClaimAt : createdAt,
    completedCampaignStages: Array.isArray(u.completedCampaignStages)
      ? u.completedCampaignStages
      : [],
    claimedAchievements: Array.isArray(u.claimedAchievements) ? u.claimedAchievements : [],
    collection: normalizedCollection,
    decks: Array.isArray(u.decks) ? u.decks : [],
    ownedPlaymats,
    ownedCardBacks,
    ownedInitialGolds,
    equippedPlaymatId,
    equippedCardBackId,
    equippedInitialGoldId,
    lastPackPull:
      u.lastPackPull && Array.isArray(u.lastPackPull.cardNumbers)
        ? u.lastPackPull
        : null,
  };
}

function loadUsers(): UserAccount[] {
  try {
    ensureDataDir();
    if (fs.existsSync(USERS_FILE)) {
      const raw = fs.readFileSync(USERS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(normalizeUserAccount) : [];
    }
  } catch (e) {
    console.warn('Error loading users store:', e);
  }
  return [];
}

function saveUsers(users: UserAccount[]) {
  try {
    writeJsonAtomic(USERS_FILE, users);
  } catch (e) {
    console.warn('Error saving users store:', e);
  }
}

export function hasAnyAccounts(): boolean {
  return loadUsers().length > 0;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function toPublicProfile(user: UserAccount): PublicUserProfile {
  return {
    id: user.id,
    username: user.username,
    starterRace: user.starterRace,
    points: user.points,
    wins: user.wins,
    losses: user.losses,
    onlineWins: user.onlineWins || 0,
    packsOpened: user.packsOpened,
    freePacksAvailable: user.freePacksAvailable || 0,
    lastPeriodicPackClaimAt: user.lastPeriodicPackClaimAt || user.createdAt,
    completedCampaignStages: [...(user.completedCampaignStages || [])],
    claimedAchievements: [...(user.claimedAchievements || [])],
    collection: { ...user.collection },
    decks: user.decks.map((d) => ({ ...d, cardNumbers: [...d.cardNumbers] })),
    activeDeckId: user.activeDeckId,
    ownedPlaymats: [...(user.ownedPlaymats || ['classic'])],
    ownedCardBacks: [...(user.ownedCardBacks || ['classic'])],
    ownedInitialGolds: [...(user.ownedInitialGolds || ['oro_inicial'])],
    equippedPlaymatId: user.equippedPlaymatId || 'classic',
    equippedCardBackId: user.equippedCardBackId || 'classic',
    equippedInitialGoldId: user.equippedInitialGoldId || 'oro_inicial',
    lastPackPull: user.lastPackPull
      ? {
          ...user.lastPackPull,
          cardNumbers: [...user.lastPackPull.cardNumbers],
          newCardNumbers: [...user.lastPackPull.newCardNumbers],
        }
      : null,
    createdAt: user.createdAt,
  };
}

export function createSessionForUser(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  for (const [k, v] of sessions.entries()) {
    if (now - v.createdAt > SESSION_TTL_MS) {
      sessions.delete(k);
    }
  }
  sessions.set(token, { userId, createdAt: now });
  saveRecordMap(SESSIONS_FILE, sessions);
  return token;
}

export function verifySessionToken(token: string | undefined | null): UserAccount | null {
  if (!token || typeof token !== 'string') return null;
  const clean = token.replace(/^Bearer\s+/i, '').trim();
  if (!clean) return null;
  const record = sessions.get(clean);
  if (!record) return null;
  if (Date.now() - record.createdAt > SESSION_TTL_MS) {
    sessions.delete(clean);
    saveRecordMap(SESSIONS_FILE, sessions);
    return null;
  }
  const users = loadUsers();
  return users.find((u) => u.id === record.userId) || null;
}

export function revokeSessionToken(token: string | undefined | null) {
  if (!token || typeof token !== 'string') return;
  const clean = token.replace(/^Bearer\s+/i, '').trim();
  if (sessions.delete(clean)) {
    saveRecordMap(SESSIONS_FILE, sessions);
  }
}

export function getUserById(userId: string): UserAccount | null {
  const users = loadUsers();
  return users.find((u) => u.id === userId) || null;
}

export function registerUser(input: {
  username: string;
  password: string;
  starterRace: StarterRace;
}): { ok: true; token: string; user: PublicUserProfile } | { ok: false; error: string } {
  const rawName = String(input.username || '').trim();
  const password = String(input.password || '');
  const starterRace = input.starterRace;

  if (rawName.length < 3 || rawName.length > 24) {
    return { ok: false, error: 'El nombre de usuario debe tener entre 3 y 24 caracteres.' };
  }
  if (!/^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_\- ]+$/.test(rawName)) {
    return { ok: false, error: 'El nombre de usuario contiene caracteres no permitidos.' };
  }
  if (password.length < 4 || password.length > 64) {
    return { ok: false, error: 'La contraseña debe tener entre 4 y 64 caracteres.' };
  }
  if (starterRace !== 'Caballero' && starterRace !== 'Dragón' && starterRace !== 'Faerie') {
    return { ok: false, error: 'Debes elegir una raza de aliado válida (Caballero, Dragón o Faerie).' };
  }

  const users = loadUsers();
  const lower = rawName.toLowerCase();
  if (users.some((u) => u.usernameLower === lower)) {
    return { ok: false, error: 'Ese nombre de usuario ya existe. Inicia sesión o elige otro.' };
  }

  const starterCards = buildStarterRaceDeck(starterRace);
  const collection = buildCollectionFromCards(starterCards);
  const now = Date.now();
  const starterDeckId = `starter-${starterRace.toLowerCase()}-${now}`;
  const starterDeck: StoredUserDeck = {
    id: starterDeckId,
    name: `Mazo Básico: ${starterRace}`,
    description: `Mazo inicial de 50 cartas de raza ${starterRace}.`,
    cardNumbers: starterCards.map((c) => c.number),
    createdAt: now,
    updatedAt: now,
  };

  const newUser: UserAccount = {
    id: `usr_${now}_${crypto.randomBytes(4).toString('hex')}`,
    username: rawName,
    usernameLower: lower,
    passwordHash: hashPassword(password),
    starterRace,
    points: 0,
    wins: 0,
    losses: 0,
    onlineWins: 0,
    packsOpened: 0,
    freePacksAvailable: STARTER_FREE_PACKS,
    lastPeriodicPackClaimAt: now,
    completedCampaignStages: [],
    claimedAchievements: [],
    collection,
    decks: [starterDeck],
    activeDeckId: starterDeckId,
    ownedPlaymats: ['classic'],
    ownedCardBacks: ['classic'],
    ownedInitialGolds: ['oro_inicial'],
    equippedPlaymatId: 'classic',
    equippedCardBackId: 'classic',
    equippedInitialGoldId: 'oro_inicial',
    createdAt: now,
  };

  users.push(newUser);
  saveUsers(users);

  const token = createSessionForUser(newUser.id);
  return { ok: true, token, user: toPublicProfile(newUser) };
}

export function loginUser(input: {
  username: string;
  password: string;
}): { ok: true; token: string; user: PublicUserProfile } | { ok: false; error: string } {
  const lower = String(input.username || '').trim().toLowerCase();
  const password = String(input.password || '');

  const users = loadUsers();
  const user = users.find((u) => u.usernameLower === lower);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return { ok: false, error: 'Usuario o contraseña incorrectos.' };
  }

  const token = createSessionForUser(user.id);
  return { ok: true, token, user: toPublicProfile(user) };
}

export function saveUserDecks(
  userId: string,
  decks: StoredUserDeck[],
  activeDeckId?: string
): { ok: true; user: PublicUserProfile } | { ok: false; error: string } {
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return { ok: false, error: 'Usuario no encontrado.' };

  const user = users[idx];
  if (!Array.isArray(decks) || decks.length === 0) {
    return { ok: false, error: 'Debes mantener al menos un mazo.' };
  }

  const sanitizedDecks: StoredUserDeck[] = [];
  for (const d of decks.slice(0, 20)) {
    const nums = Array.isArray(d.cardNumbers) ? d.cardNumbers.map(Number) : [];
    const hydrated: CardData[] = [];
    for (const num of nums) {
      const c = CANONICAL_CARDS.find((item) => item.number === num);
      if (!c) {
        return { ok: false, error: `Carta #${num} no reconocida en el catálogo oficial.` };
      }
      hydrated.push(c);
    }

    const validation = validateDeckAgainstCollection(hydrated, user.collection, false);
    if (!validation.valid) {
      return { ok: false, error: validation.reason || 'El mazo contiene cartas que no posees.' };
    }

    sanitizedDecks.push({
      id: String(d.id || `deck_${Date.now()}`).slice(0, 64),
      name: String(d.name || 'Mazo Personalizado').trim().slice(0, 60) || 'Mazo Personalizado',
      description: d.description ? String(d.description).slice(0, 160) : undefined,
      cardNumbers: nums,
      createdAt: Number(d.createdAt) || Date.now(),
      updatedAt: Date.now(),
    });
  }

  user.decks = sanitizedDecks;
  if (activeDeckId && sanitizedDecks.some((d) => d.id === activeDeckId)) {
    user.activeDeckId = activeDeckId;
  } else if (!sanitizedDecks.some((d) => d.id === user.activeDeckId)) {
    user.activeDeckId = sanitizedDecks[0].id;
  }

  users[idx] = user;
  saveUsers(users);
  return { ok: true, user: toPublicProfile(user) };
}

/**
 * Rolls a rarity tier based on slot index (0..4):
 * - Slots 0..2 (cards 1..3): Vasallo 75%, Cortesano 25% (never Real or Ultra Real)
 * - Slot 3     (card 4):     Vasallo 37%, Cortesano 55%, Real 8% (never Ultra Real)
 * - Slot 4     (card 5):     Vasallo 55.8%, Cortesano 32.8%, Real 8.9%, Ultra Real 2.5%
 */
function rollRarityForSlot(slotIndex: number): CardRarity {
  const r = Math.random();
  if (slotIndex <= 2) {
    return r < 0.75 ? 'Vasallo' : 'Cortesano';
  }
  if (slotIndex === 3) {
    if (r < 0.37) return 'Vasallo';
    if (r < 0.92) return 'Cortesano';
    return 'Real';
  }
  // Slot 4 (5th / last card of the pack)
  if (r < 0.558) return 'Vasallo';
  if (r < 0.886) return 'Cortesano';
  if (r < 0.975) return 'Real';
  return 'Ultra Real';
}

export type PackOpenMode = 'points' | 'free' | 'periodic';

export function openBoosterPack(
  userId: string,
  mode: PackOpenMode = 'points'
):
  | {
      ok: true;
      user: PublicUserProfile;
      pulledCards: CardData[];
      newCardNumbers: number[];
    }
  | { ok: false; error: string } {
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return { ok: false, error: 'Usuario no encontrado.' };

  const user = users[idx];
  const now = Date.now();

  if (mode === 'points') {
    if (user.points < PACK_COST_POINTS) {
      return {
        ok: false,
        error: `Puntos insuficientes. Necesitas ${PACK_COST_POINTS} puntos para comprar un sobre (tienes ${user.points}).`,
      };
    }
  } else if (mode === 'free') {
    if ((user.freePacksAvailable || 0) < 1) {
      return {
        ok: false,
        error: 'No tienes sobres gratuitos de bienvenida pendientes por abrir.',
      };
    }
  } else if (mode === 'periodic') {
    const elapsed = now - (user.lastPeriodicPackClaimAt || user.createdAt);
    if (elapsed < PERIODIC_PACK_INTERVAL_MS) {
      const remainingMs = PERIODIC_PACK_INTERVAL_MS - elapsed;
      const hoursLeft = Math.ceil(remainingMs / (60 * 60 * 1000));
      return {
        ok: false,
        error: `Tu próximo sobre gratis cada 2 días estará disponible en aprox. ${hoursLeft} hora(s).`,
      };
    }
  }

  const pulledCards: CardData[] = [];
  const usedNumbers = new Set<number>();
  const usedTypes = new Set<string>();
  let goldCount = 0;

  for (let slot = 0; slot < CARDS_PER_PACK; slot++) {
    const targetRarity = rollRarityForSlot(slot);

    // Filter pool by rarity, avoiding duplicates within the same pack and capping Oros at 1
    let pool = CANONICAL_CARDS.filter(
      (c) =>
        c.rarity === targetRarity &&
        !usedNumbers.has(c.number) &&
        !(c.type === 'Oro' && goldCount >= 1)
    );

    // Prefer a card type not yet pulled in this pack for maximum variety
    const diversePool = pool.filter((c) => !usedTypes.has(c.type));
    if (diversePool.length > 0 && Math.random() < 0.85) {
      pool = diversePool;
    }

    if (pool.length === 0) {
      pool = CANONICAL_CARDS.filter((c) => {
        if (usedNumbers.has(c.number)) return false;
        if (slot <= 2) return c.rarity === 'Vasallo' || c.rarity === 'Cortesano';
        if (slot === 3) return c.rarity === 'Vasallo' || c.rarity === 'Cortesano' || c.rarity === 'Real';
        return true;
      });
    }

    const pick = pool[Math.floor(Math.random() * pool.length)];
    usedNumbers.add(pick.number);
    usedTypes.add(pick.type);
    if (pick.type === 'Oro') goldCount += 1;
    pulledCards.push(pick);
  }

  const newCardNumbers: number[] = [];
  if (mode === 'points') {
    user.points -= PACK_COST_POINTS;
  } else if (mode === 'free') {
    user.freePacksAvailable = Math.max(0, (user.freePacksAvailable || 0) - 1);
  } else if (mode === 'periodic') {
    // Strictly non-stackable: resets 48h cooldown to now upon claim regardless of extra elapsed days
    user.lastPeriodicPackClaimAt = now;
  }
  user.packsOpened += 1;

  for (const card of pulledCards) {
    const prevOwned = user.collection[card.number] || 0;
    if (prevOwned === 0) {
      newCardNumbers.push(card.number);
    }
    user.collection[card.number] = prevOwned + 1;
  }

  user.lastPackPull = {
    cardNumbers: pulledCards.map((c) => c.number),
    newCardNumbers: [...newCardNumbers],
    sourceLabel:
      mode === 'free'
        ? 'Sobre Gratis de Bienvenida'
        : mode === 'periodic'
        ? 'Sobre Gratis Cada 2 Días'
        : `Sobre Comprado (${PACK_COST_POINTS} Puntos)`,
    openedAt: now,
  };

  users[idx] = user;
  saveUsers(users);

  return {
    ok: true,
    user: toPublicProfile(user),
    pulledCards,
    newCardNumbers,
  };
}

export function createSoloMatchTicket(
  userId: string,
  campaignStageId?: string
): { ok: true; matchTicket: string } | { ok: false; error: string } {
  const now = Date.now();
  for (const [k, v] of soloMatchTickets.entries()) {
    if (now - v.createdAt > SOLO_TICKET_TTL_MS) {
      soloMatchTickets.delete(k);
    }
  }

  if (campaignStageId) {
    const found = findCampaignStageById(campaignStageId);
    if (!found) {
      return { ok: false, error: 'El combate de campaña solicitado no existe.' };
    }
    const user = getUserById(userId);
    if (!user) {
      return { ok: false, error: 'Usuario no encontrado.' };
    }
    if (!isCampaignStageUnlocked(found.stage, user.completedCampaignStages || [])) {
      return { ok: false, error: 'Debes completar el combate anterior de esta campaña para desbloquearlo.' };
    }
  }

  const ticket = `solo_${now}_${crypto.randomBytes(12).toString('hex')}`;
  soloMatchTickets.set(ticket, { userId, createdAt: now, campaignStageId });
  saveRecordMap(SOLO_TICKETS_FILE, soloMatchTickets);
  return { ok: true, matchTicket: ticket };
}

export function redeemSoloMatchResult(
  userId: string,
  matchTicket: string,
  outcome: 'win' | 'loss'
):
  | {
      ok: true;
      user: PublicUserProfile;
      pointsEarned: number;
      campaignBonusEarned: number;
      completedStageId?: string;
    }
  | { ok: false; error: string } {
  const ticket = soloMatchTickets.get(matchTicket);
  if (!ticket || ticket.userId !== userId) {
    return { ok: false, error: 'Ticket de duelo inválido o ya reclamado.' };
  }
  soloMatchTickets.delete(matchTicket);
  saveRecordMap(SOLO_TICKETS_FILE, soloMatchTickets);

  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return { ok: false, error: 'Usuario no encontrado.' };

  const user = users[idx];
  const basePoints = outcome === 'win' ? WIN_REWARD_POINTS : LOSS_REWARD_POINTS;
  let campaignBonusEarned = 0;
  let completedStageId: string | undefined;

  user.points += basePoints;
  if (outcome === 'win') {
    user.wins += 1;
    if (ticket.campaignStageId) {
      const found = findCampaignStageById(ticket.campaignStageId);
      if (found && !user.completedCampaignStages.includes(found.stage.id)) {
        user.completedCampaignStages.push(found.stage.id);
        campaignBonusEarned = found.stage.firstClearBonusPoints;
        user.points += campaignBonusEarned;
        completedStageId = found.stage.id;
      }
    }
  } else {
    user.losses += 1;
  }

  users[idx] = user;
  saveUsers(users);

  return {
    ok: true,
    user: toPublicProfile(user),
    pointsEarned: basePoints + campaignBonusEarned,
    campaignBonusEarned,
    completedStageId,
  };
}

export function claimAchievementReward(
  userId: string,
  achievementId: string
):
  | {
      ok: true;
      user: PublicUserProfile;
      pointsEarned: number;
      achievementTitle: string;
    }
  | { ok: false; error: string } {
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return { ok: false, error: 'Usuario no encontrado.' };

  const user = users[idx];
  const def = ACHIEVEMENTS.find((a) => a.id === achievementId);
  if (!def) return { ok: false, error: 'Logro no reconocido.' };

  if (user.claimedAchievements.includes(achievementId)) {
    return { ok: false, error: 'La recompensa de este logro ya fue reclamada.' };
  }

  const evaluated = evaluateAchievements({
    wins: user.wins,
    losses: user.losses,
    onlineWins: user.onlineWins || 0,
    packsOpened: user.packsOpened,
    decksCount: user.decks.length,
    uniqueCardsOwned: Object.keys(user.collection).length,
    completedCampaignStages: user.completedCampaignStages || [],
    claimedAchievements: user.claimedAchievements || [],
  });

  const item = evaluated.find((e) => e.definition.id === achievementId);
  if (!item || !item.unlocked) {
    return { ok: false, error: 'Aún no cumples los requisitos de este logro.' };
  }

  user.claimedAchievements.push(achievementId);
  user.points += def.rewardPoints;
  users[idx] = user;
  saveUsers(users);

  return {
    ok: true,
    user: toPublicProfile(user),
    pointsEarned: def.rewardPoints,
    achievementTitle: def.title,
  };
}

export function claimAllAchievementRewards(
  userId: string
):
  | {
      ok: true;
      user: PublicUserProfile;
      pointsEarned: number;
      claimedCount: number;
    }
  | { ok: false; error: string } {
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return { ok: false, error: 'Usuario no encontrado.' };

  const user = users[idx];
  const evaluated = evaluateAchievements({
    wins: user.wins,
    losses: user.losses,
    onlineWins: user.onlineWins || 0,
    packsOpened: user.packsOpened,
    decksCount: user.decks.length,
    uniqueCardsOwned: Object.keys(user.collection).length,
    completedCampaignStages: user.completedCampaignStages || [],
    claimedAchievements: user.claimedAchievements || [],
  });

  const claimable = evaluated.filter((item) => item.unlocked && !item.claimed);
  if (claimable.length === 0) {
    return { ok: false, error: 'No tienes logros completados pendientes por reclamar.' };
  }

  let pointsEarned = 0;
  for (const item of claimable) {
    user.claimedAchievements.push(item.definition.id);
    pointsEarned += item.definition.rewardPoints;
  }
  user.points += pointsEarned;
  users[idx] = user;
  saveUsers(users);

  return {
    ok: true,
    user: toPublicProfile(user),
    pointsEarned,
    claimedCount: claimable.length,
  };
}

export interface OnlineMatchSettlementResult {
  winnerProfile: PublicUserProfile | null;
  loserProfile: PublicUserProfile | null;
  winnerPointsEarned: number;
  loserPointsEarned: number;
  wagerTransferredCard: CardData | null;
  winnerKeptCard: CardData | null;
}

export function settleOnlineDuelResult(params: {
  winnerUserId?: string;
  loserUserId?: string;
  wagerEnabled: boolean;
  winnerWagerCardNumber?: number;
  loserWagerCardNumber?: number;
}): OnlineMatchSettlementResult {
  const users = loadUsers();
  const winnerIdx = params.winnerUserId
    ? users.findIndex((u) => u.id === params.winnerUserId)
    : -1;
  const loserIdx = params.loserUserId
    ? users.findIndex((u) => u.id === params.loserUserId)
    : -1;

  let wagerTransferredCard: CardData | null = null;
  let winnerKeptCard: CardData | null = null;

  if (winnerIdx !== -1) {
    users[winnerIdx].points += WIN_REWARD_POINTS;
    users[winnerIdx].wins += 1;
    users[winnerIdx].onlineWins = (users[winnerIdx].onlineWins || 0) + 1;
  }
  if (loserIdx !== -1) {
    users[loserIdx].points += LOSS_REWARD_POINTS;
    users[loserIdx].losses += 1;
  }

  if (
    params.wagerEnabled &&
    winnerIdx !== -1 &&
    loserIdx !== -1 &&
    params.winnerWagerCardNumber &&
    params.loserWagerCardNumber
  ) {
    const winner = users[winnerIdx];
    const loser = users[loserIdx];
    const loserOwned = loser.collection[params.loserWagerCardNumber] || 0;
    const winnerOwned = winner.collection[params.winnerWagerCardNumber] || 0;

    const lostCardData = CANONICAL_CARDS.find((c) => c.number === params.loserWagerCardNumber) || null;
    const keptCardData = CANONICAL_CARDS.find((c) => c.number === params.winnerWagerCardNumber) || null;

    if (loserOwned >= 1 && winnerOwned >= 1 && lostCardData) {
      // Remove 1 copy from loser's collection
      if (loserOwned <= 1) {
        delete loser.collection[params.loserWagerCardNumber];
      } else {
        loser.collection[params.loserWagerCardNumber] = loserOwned - 1;
      }

      // Ensure loser's saved decks remain strictly legal with updated collection
      loser.decks = loser.decks.map((d) => {
        const hydrated = d.cardNumbers
          .map((n) => CANONICAL_CARDS.find((c) => c.number === n))
          .filter((c): c is CardData => Boolean(c));
        const trimmed = trimDeckToCollection(hydrated, loser.collection);
        return {
          ...d,
          cardNumbers: trimmed.map((c) => c.number),
          updatedAt: Date.now(),
        };
      });

      // Winner keeps their own wagered card and gains loser's card
      winner.collection[params.loserWagerCardNumber] =
        (winner.collection[params.loserWagerCardNumber] || 0) + 1;

      wagerTransferredCard = lostCardData;
      winnerKeptCard = keptCardData;
    }
  }

  saveUsers(users);

  return {
    winnerProfile: winnerIdx !== -1 ? toPublicProfile(users[winnerIdx]) : null,
    loserProfile: loserIdx !== -1 ? toPublicProfile(users[loserIdx]) : null,
    winnerPointsEarned: WIN_REWARD_POINTS,
    loserPointsEarned: LOSS_REWARD_POINTS,
    wagerTransferredCard,
    winnerKeptCard,
  };
}

export function purchaseCosmetic(
  userId: string,
  kind: CosmeticKind,
  itemId: string
):
  | { ok: true; user: PublicUserProfile; itemName: string; pricePoints: number }
  | { ok: false; error: string } {
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return { ok: false, error: 'Usuario no encontrado.' };

  const user = users[idx];
  const item =
    kind === 'playmat'
      ? PLAYMAT_CATALOG.find((p) => p.id === itemId)
      : kind === 'cardBack'
      ? CARD_BACK_CATALOG.find((b) => b.id === itemId)
      : INITIAL_GOLD_CATALOG.find((g) => g.id === itemId);

  if (!item) {
    return { ok: false, error: 'El artículo seleccionado no existe.' };
  }

  const ownedList =
    kind === 'playmat'
      ? user.ownedPlaymats
      : kind === 'cardBack'
      ? user.ownedCardBacks
      : user.ownedInitialGolds;
  if (ownedList.includes(item.id) || item.pricePoints <= 0) {
    return { ok: false, error: 'Ya posees este artículo en tu colección.' };
  }

  if (user.points < item.pricePoints) {
    return {
      ok: false,
      error: `Puntos insuficientes. Necesitas ${item.pricePoints} puntos (tienes ${user.points}).`,
    };
  }

  user.points -= item.pricePoints;
  if (kind === 'playmat') {
    user.ownedPlaymats = Array.from(new Set([...user.ownedPlaymats, item.id]));
    user.equippedPlaymatId = item.id;
  } else if (kind === 'cardBack') {
    user.ownedCardBacks = Array.from(new Set([...user.ownedCardBacks, item.id]));
    user.equippedCardBackId = item.id;
  } else {
    user.ownedInitialGolds = Array.from(new Set([...(user.ownedInitialGolds || ['oro_inicial']), item.id]));
    user.equippedInitialGoldId = item.id;
  }

  users[idx] = user;
  saveUsers(users);

  return {
    ok: true,
    user: toPublicProfile(user),
    itemName: item.name,
    pricePoints: item.pricePoints,
  };
}

export function equipCosmetic(
  userId: string,
  kind: CosmeticKind,
  itemId: string
):
  | { ok: true; user: PublicUserProfile; itemName: string }
  | { ok: false; error: string } {
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return { ok: false, error: 'Usuario no encontrado.' };

  const user = users[idx];
  const item =
    kind === 'playmat'
      ? PLAYMAT_CATALOG.find((p) => p.id === itemId)
      : kind === 'cardBack'
      ? CARD_BACK_CATALOG.find((b) => b.id === itemId)
      : INITIAL_GOLD_CATALOG.find((g) => g.id === itemId);

  if (!item) {
    return { ok: false, error: 'El artículo seleccionado no existe.' };
  }

  const ownedList =
    kind === 'playmat'
      ? user.ownedPlaymats
      : kind === 'cardBack'
      ? user.ownedCardBacks
      : user.ownedInitialGolds;
  if (!ownedList.includes(item.id)) {
    return { ok: false, error: 'Debes adquirir este artículo antes de equiparlo.' };
  }

  if (kind === 'playmat') {
    user.equippedPlaymatId = item.id;
  } else if (kind === 'cardBack') {
    user.equippedCardBackId = item.id;
  } else {
    user.equippedInitialGoldId = item.id;
  }

  users[idx] = user;
  saveUsers(users);

  return {
    ok: true,
    user: toPublicProfile(user),
    itemName: item.name,
  };
}

