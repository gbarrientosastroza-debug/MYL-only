import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

dotenv.config();

type UserStoreModule = typeof import('./src/server/userStore');
type MultiplayerModule = typeof import('./src/server/multiplayerServer');

let userStoreModulePromise: Promise<UserStoreModule> | null = null;
function getUserStore(): Promise<UserStoreModule> {
  if (!userStoreModulePromise) {
    userStoreModulePromise = import('./src/server/userStore');
  }
  return userStoreModulePromise;
}

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);

const app = express();
app.set('trust proxy', 1);
const PORT =
  process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const SESSION_COOKIE_NAME = 'myl_session';
const SESSION_COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (fwdProto.includes('https')) return true;
  const origin = String(req.headers.origin || '').toLowerCase();
  return origin.startsWith('https://');
}

function setSessionCookie(req: express.Request, res: express.Response, token: string) {
  const encoded = encodeURIComponent(token);
  const attrs = isHttpsRequest(req)
    ? `HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE_SEC}`
    : `HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE_SEC}`;
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=${encoded}; ${attrs}`);
}

function clearSessionCookie(req: express.Request, res: express.Response) {
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0'
    : 'HttpOnly; SameSite=Lax; Path=/; Max-Age=0';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${attrs}`);
}

function extractRequestToken(req: express.Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && /^Bearer\s+.+/i.test(authHeader)) {
    return { token: authHeader.replace(/^Bearer\s+/i, '').trim(), viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function isCookieCsrfSafe(req: express.Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const xrw = String(req.headers['x-requested-with'] || '');
  if (xrw === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  if (origin && expectedHost) {
    try {
      const parsed = new URL(origin);
      return parsed.host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}

const DATA_DIR = process.env.MYL_DATA_DIR || path.join(currentDir, 'data');
const IMAGES_FILE = path.join(DATA_DIR, 'vault-images.json');
const CARDS_FILE = path.join(DATA_DIR, 'custom-cards.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getStoredImages(): Record<string, string> {
  try {
    ensureDataDir();
    if (fs.existsSync(IMAGES_FILE)) {
      const content = fs.readFileSync(IMAGES_FILE, 'utf8');
      return JSON.parse(content) || {};
    }
  } catch (e) {
    console.warn('Error reading stored images:', e);
  }
  return {};
}

function saveStoredImages(images: Record<string, string>) {
  try {
    ensureDataDir();
    fs.writeFileSync(IMAGES_FILE, JSON.stringify(images), 'utf8');
    (globalThis as any).__mylPersist?.(path.basename(IMAGES_FILE), JSON.stringify(images));
  } catch (e) {
    console.warn('Error writing stored images:', e);
  }
}

function getStoredCards(): any[] {
  try {
    ensureDataDir();
    if (fs.existsSync(CARDS_FILE)) {
      const content = fs.readFileSync(CARDS_FILE, 'utf8');
      return JSON.parse(content) || [];
    }
  } catch (e) {
    console.warn('Error reading stored cards:', e);
  }
  return [];
}

function saveStoredCards(cards: any[]) {
  try {
    ensureDataDir();
    fs.writeFileSync(CARDS_FILE, JSON.stringify(cards), 'utf8');
    (globalThis as any).__mylPersist?.(path.basename(CARDS_FILE), JSON.stringify(cards));
  } catch (e) {
    console.warn('Error writing stored cards:', e);
  }
}

// Endpoint to scan a card image and recognize full attributes (ability, strength, cost, race, type, etc.)
app.post('/api/scan-card', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({ error: 'GEMINI_API_KEY no configurada en el servidor.' });
    }
    const { GoogleGenAI, Type } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    const { imageBase64, mimeType = 'image/png', fileName = '' } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'imageBase64 es requerido' });
    }

    // Clean base64 string
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'image/png',
                data: cleanBase64,
              },
            },
            {
              text: `Eres un juez oficial y archivista experto del juego de cartas coleccionables Mitos y Leyendas (TCG de Salo / Fénix, formato Primer Bloque y Espada Sagrada).
Analiza esta imagen de carta de Mitos y Leyendas con máxima fidelidad.
Lee y extrae con total precisión:
1. Nombre exacto de la carta (en el costado izquierdo o cabecera).
2. Coste de Oro (número en la moneda dorada superior derecha).
3. Tipo de carta: Aliado, Talismán, Arma, Tótem u Oro.
4. Raza (si es Aliado, escrita bajo el escudo de fuerza; ej: Caballero, Dragón, Faerie, Olímpico, Héroe, Sombra, Eterno, Bestia, Sacerdote; si no tiene raza usa "Sin Raza").
5. Fuerza impresa (número dentro del escudo rojo en la esquina superior izquierda. Si no es un Aliado, es 0).
6. Caja de texto: Lee textualmente toda la habilidad de la carta sin omitir nada.
7. Texto épico (flavor text / cita histórica o mítica en cursiva dentro de la ilustración).
8. Ilustrador de la carta.
9. Edición (ej: "Espada Sagrada" o "Primera Edición").
10. Número de carta y total de edición (ej: si dice 001/236, el número es 1 y el total es 236). Si el archivo se llama "${fileName}", úsalo como pista numérica si aplica.
11. Rareza: Vasallo (común con ícono verde/azul), Cortesano (infrecuente con ícono rojo), Real (rara con ícono dorado), Ultra Real o Promocional.
12. uniqueCard: true si dice "Única" o "Solo puedes tener una copia en juego".`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            type: {
              type: Type.STRING,
              enum: ['Aliado', 'Talismán', 'Arma', 'Tótem', 'Oro'],
            },
            race: {
              type: Type.STRING,
              enum: [
                'Caballero',
                'Dragón',
                'Faerie',
                'Olímpico',
                'Héroe',
                'Sombra',
                'Eterno',
                'Bestia',
                'Sacerdote',
                'Sin Raza',
              ],
            },
            cost: { type: Type.INTEGER },
            strength: { type: Type.INTEGER },
            ability: { type: Type.STRING },
            flavorText: { type: Type.STRING },
            edition: { type: Type.STRING },
            number: { type: Type.INTEGER },
            totalInSet: { type: Type.INTEGER },
            illustrator: { type: Type.STRING },
            rarity: {
              type: Type.STRING,
              enum: ['Vasallo', 'Cortesano', 'Real', 'Ultra Real', 'Promocional'],
            },
            uniqueCard: { type: Type.BOOLEAN },
          },
          required: ['name', 'type', 'race', 'cost', 'strength', 'ability'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json({ success: true, card: parsed });
  } catch (err: any) {
    console.error('Error scanning card:', err);
    return res.status(500).json({ error: err.message || 'Error procesando la imagen de la carta' });
  }
});

// Endpoints to store and retrieve card background images & custom cards permanently on server disk
app.get('/api/card-images', (req, res) => {
  const images = getStoredImages();
  res.json({ success: true, images });
});

app.post('/api/card-images', (req, res) => {
  try {
    const { images } = req.body;
    if (!images || typeof images !== 'object') {
      return res.status(400).json({ error: 'images object es requerido' });
    }
    const current = getStoredImages();
    const updated = { ...current, ...images };
    saveStoredImages(updated);
    res.json({ success: true, count: Object.keys(updated).length });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/card-images/:key', (req, res) => {
  try {
    const { key } = req.params;
    const current = getStoredImages();
    if (key === 'all') {
      saveStoredImages({});
    } else {
      delete current[key];
      saveStoredImages(current);
    }
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/custom-cards', (req, res) => {
  const cards = getStoredCards();
  res.json({ success: true, cards });
});

app.post('/api/custom-cards', (req, res) => {
  try {
    const { cards } = req.body;
    if (!Array.isArray(cards)) {
      return res.status(400).json({ error: 'cards array es requerido' });
    }
    saveStoredCards(cards);
    res.json({ success: true, count: cards.length });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Middleware for authenticated user endpoints (Bearer token in memory or HttpOnly cookie)
async function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  try {
    const { verifySessionToken } = await getUserStore();
    const { token, viaCookie } = extractRequestToken(req);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Sesión inválida o expirada.' });
    }
    if (viaCookie && !isCookieCsrfSafe(req)) {
      return res.status(403).json({ success: false, error: 'Solicitud rechazada por validación de origen.' });
    }
    const user = verifySessionToken(token);
    if (!user) {
      return res.status(401).json({ success: false, error: 'Sesión inválida o expirada.' });
    }
    (req as any).authUser = user;
    (req as any).authToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

// Auth & Session Endpoints
app.get('/api/auth/has-accounts', async (req, res, next) => {
  try {
    const { hasAnyAccounts } = await getUserStore();
    return res.json({ success: true, hasAccounts: hasAnyAccounts() });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const { registerUser } = await getUserStore();
    const { username, password, starterRace } = req.body || {};
    const result = registerUser({ username, password, starterRace });
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    setSessionCookie(req, res, result.token);
    return res.json({ success: true, token: result.token, user: result.user });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { loginUser } = await getUserStore();
    const { username, password } = req.body || {};
    const result = loginUser({ username, password });
    if (!result.ok) {
      return res.status(401).json({ success: false, error: result.error });
    }
    setSessionCookie(req, res, result.token);
    return res.json({ success: true, token: result.token, user: result.user });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', async (req, res, next) => {
  try {
    const { revokeSessionToken } = await getUserStore();
    const { token, viaCookie } = extractRequestToken(req);
    if (viaCookie && !isCookieCsrfSafe(req)) {
      return res.status(403).json({ success: false, error: 'Solicitud rechazada por validación de origen.' });
    }
    if (token) {
      revokeSessionToken(token);
    }
    clearSessionCookie(req, res);
    return res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/auth/me', requireAuth, async (req, res, next) => {
  try {
    const { toPublicProfile } = await getUserStore();
    const user = (req as any).authUser;
    const token = (req as any).authToken;
    return res.json({ success: true, token, user: toPublicProfile(user) });
  } catch (err) {
    next(err);
  }
});

// Deck Persistence (strictly validated against user.collection on server)
app.put('/api/user/decks', requireAuth, async (req, res, next) => {
  try {
    const { saveUserDecks } = await getUserStore();
    const user = (req as any).authUser;
    const { decks, activeDeckId } = req.body || {};
    const result = saveUserDecks(user.id, decks, activeDeckId);
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({ success: true, user: result.user });
  } catch (err) {
    next(err);
  }
});

// 5-Card Booster Pack Shop (100 Puntos)
app.post('/api/packs/buy', requireAuth, async (req, res, next) => {
  try {
    const { openBoosterPack } = await getUserStore();
    const user = (req as any).authUser;
    const result = openBoosterPack(user.id, 'points');
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      user: result.user,
      pulledCards: result.pulledCards,
      newCardNumbers: result.newCardNumbers,
    });
  } catch (err) {
    next(err);
  }
});

// Starter Welcome Free Packs (2 free packs on first account creation)
app.post('/api/packs/claim-free', requireAuth, async (req, res, next) => {
  try {
    const { openBoosterPack } = await getUserStore();
    const user = (req as any).authUser;
    const result = openBoosterPack(user.id, 'free');
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      user: result.user,
      pulledCards: result.pulledCards,
      newCardNumbers: result.newCardNumbers,
    });
  } catch (err) {
    next(err);
  }
});

// 1 Free Non-Stackable Pack Every 2 Days (48 hours)
app.post('/api/packs/claim-periodic', requireAuth, async (req, res, next) => {
  try {
    const { openBoosterPack } = await getUserStore();
    const user = (req as any).authUser;
    const result = openBoosterPack(user.id, 'periodic');
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      user: result.user,
      pulledCards: result.pulledCards,
      newCardNumbers: result.newCardNumbers,
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/cosmetics/buy', requireAuth, async (req, res, next) => {
  try {
    const { purchaseCosmetic } = await getUserStore();
    const user = (req as any).authUser;
    const { kind, itemId } = req.body || {};
    if (
      (kind !== 'playmat' && kind !== 'cardBack' && kind !== 'initialGold') ||
      typeof itemId !== 'string' ||
      !itemId.trim()
    ) {
      return res.status(400).json({ success: false, error: 'Artículo cosmético inválido.' });
    }
    const result = purchaseCosmetic(user.id, kind, itemId.trim());
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      user: result.user,
      itemName: result.itemName,
      pricePoints: result.pricePoints,
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/cosmetics/equip', requireAuth, async (req, res, next) => {
  try {
    const { equipCosmetic } = await getUserStore();
    const user = (req as any).authUser;
    const { kind, itemId } = req.body || {};
    if (
      (kind !== 'playmat' && kind !== 'cardBack' && kind !== 'initialGold') ||
      typeof itemId !== 'string' ||
      !itemId.trim()
    ) {
      return res.status(400).json({ success: false, error: 'Artículo cosmético inválido.' });
    }
    const result = equipCosmetic(user.id, kind, itemId.trim());
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      user: result.user,
      itemName: result.itemName,
    });
  } catch (err) {
    next(err);
  }
});

// Claim Extra Achievement Points
app.post('/api/achievements/claim', requireAuth, async (req, res, next) => {
  try {
    const { claimAchievementReward } = await getUserStore();
    const user = (req as any).authUser;
    const { achievementId } = req.body || {};
    if (!achievementId || typeof achievementId !== 'string') {
      return res.status(400).json({ success: false, error: 'ID de logro inválido.' });
    }
    const result = claimAchievementReward(user.id, achievementId);
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      user: result.user,
      pointsEarned: result.pointsEarned,
      achievementTitle: result.achievementTitle,
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/achievements/claim-all', requireAuth, async (req, res, next) => {
  try {
    const { claimAllAchievementRewards } = await getUserStore();
    const user = (req as any).authUser;
    const result = claimAllAchievementRewards(user.id);
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      user: result.user,
      pointsEarned: result.pointsEarned,
      claimedCount: result.claimedCount,
    });
  } catch (err) {
    next(err);
  }
});

// Solo vs IA & Campaign Match Reward Tickets (+20 Win / +10 Loss + First-Clear Campaign Bonus)
app.post('/api/duel/solo/start', requireAuth, async (req, res, next) => {
  try {
    const { createSoloMatchTicket } = await getUserStore();
    const user = (req as any).authUser;
    const { campaignStageId } = req.body || {};
    const ticketRes = createSoloMatchTicket(
      user.id,
      typeof campaignStageId === 'string' && campaignStageId.trim() ? campaignStageId.trim() : undefined
    );
    if (!ticketRes.ok) {
      return res.status(400).json({ success: false, error: ticketRes.error });
    }
    return res.json({ success: true, matchTicket: ticketRes.matchTicket });
  } catch (err) {
    next(err);
  }
});

app.post('/api/duel/solo/finish', requireAuth, async (req, res, next) => {
  try {
    const { redeemSoloMatchResult } = await getUserStore();
    const user = (req as any).authUser;
    const { matchTicket, outcome } = req.body || {};
    if (!matchTicket || (outcome !== 'win' && outcome !== 'loss')) {
      return res.status(400).json({ success: false, error: 'Resultado o ticket de duelo inválido.' });
    }
    const result = redeemSoloMatchResult(user.id, String(matchTicket), outcome);
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      user: result.user,
      pointsEarned: result.pointsEarned,
      campaignBonusEarned: result.campaignBonusEarned,
      completedStageId: result.completedStageId,
    });
  } catch (err) {
    next(err);
  }
});

// Vite middleware in dev or static files in production
function startServer() {
  const server = http.createServer(app);
  const multiplayerRouter = express.Router();

  const multiplayerReady = import('./src/server/multiplayerServer')
    .then((mod: MultiplayerModule) => {
      mod.setupMultiplayer(server, multiplayerRouter as any);
      return mod;
    })
    .catch((err) => {
      console.error('Error initializing multiplayer server:', err);
      throw err;
    });

  // Pre-warm userStore concurrently once listening begins
  getUserStore().catch((err) => {
    console.error('Error initializing userStore:', err);
  });

  app.use('/api/rooms', async (req, res, next) => {
    try {
      await multiplayerReady;
      next();
    } catch (err) {
      next(err);
    }
  });
  app.use(multiplayerRouter);

  let resolvedVite: any = null;

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(currentDir, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(currentDir, 'dist', 'index.html'));
    });
  } else {
    // Ensure Vite respects DISABLE_HMR=true in vite.config.ts so port 24678 is never bound
    if (process.env.DISABLE_HMR !== 'false') {
      process.env.DISABLE_HMR = 'true';
    }

    const vitePackage = 'vite'; // nombre en variable: Netlify no lo empaqueta
    const viteReady = import(vitePackage)
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            watch: null,
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        resolvedVite = vite;
        return vite;
      });

    app.use(async (req, res, next) => {
      try {
        const vite = resolvedVite || (await viteReady);
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }

  server.on('error', (err) => {
    console.error('Server listen error:', err);
    process.exit(1);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Mitos & Leyendas server with real-time multiplayer running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    Promise.resolve()
      .then(() => (resolvedVite ? resolvedVite.close() : undefined))
      .catch(() => {})
      .finally(() => {
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 500).unref();
      });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer();
