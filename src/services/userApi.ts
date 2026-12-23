import { CardData } from '../types/card';
import { PublicUserProfile, StoredUserDeck } from '../server/userStore';
import { StarterRace } from '../utils/progression';
import { CosmeticKind } from '../utils/cosmetics';

export interface AuthResponse {
  success: boolean;
  token?: string;
  user?: PublicUserProfile;
  error?: string;
}

export interface BuyPackResponse {
  success: boolean;
  user?: PublicUserProfile;
  pulledCards?: CardData[];
  newCardNumbers?: number[];
  error?: string;
}

export interface SoloFinishResponse {
  success: boolean;
  user?: PublicUserProfile;
  pointsEarned?: number;
  campaignBonusEarned?: number;
  completedStageId?: string;
  error?: string;
}

export interface ClaimAchievementResponse {
  success: boolean;
  user?: PublicUserProfile;
  pointsEarned?: number;
  achievementTitle?: string;
  claimedCount?: number;
  error?: string;
}

export interface CosmeticActionResponse {
  success: boolean;
  user?: PublicUserProfile;
  itemName?: string;
  pricePoints?: number;
  error?: string;
}

function authHeaders(token: string | null): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function checkHasAccountsApi(): Promise<{ success: boolean; hasAccounts?: boolean }> {
  try {
    const res = await fetch('/api/auth/has-accounts', {
      credentials: 'include',
    });
    return res.json();
  } catch {
    return { success: false };
  }
}

export async function fetchCurrentSessionApi(): Promise<AuthResponse> {
  try {
    const res = await fetch('/api/auth/me', {
      credentials: 'include',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    if (!res.ok) {
      return { success: false };
    }
    return res.json();
  } catch {
    return { success: false };
  }
}

export async function registerAccount(params: {
  username: string;
  password: string;
  starterRace: StarterRace;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function loginAccount(params: {
  username: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function logoutAccount(token: string | null): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(token),
    });
  } catch {
    // Ignore network errors during logout
  }
}

export async function saveUserDecksApi(
  token: string,
  decks: StoredUserDeck[],
  activeDeckId?: string
): Promise<AuthResponse> {
  const res = await fetch('/api/user/decks', {
    method: 'PUT',
    credentials: 'include',
    headers: authHeaders(token),
    body: JSON.stringify({ decks, activeDeckId }),
  });
  return res.json();
}

export async function buyBoosterPackApi(token: string): Promise<BuyPackResponse> {
  const res = await fetch('/api/packs/buy', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
  });
  return res.json();
}

export async function claimFreeStarterPackApi(token: string): Promise<BuyPackResponse> {
  const res = await fetch('/api/packs/claim-free', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
  });
  return res.json();
}

export async function claimPeriodicPackApi(token: string): Promise<BuyPackResponse> {
  const res = await fetch('/api/packs/claim-periodic', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
  });
  return res.json();
}

export async function claimAchievementApi(
  token: string,
  achievementId: string
): Promise<ClaimAchievementResponse> {
  const res = await fetch('/api/achievements/claim', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
    body: JSON.stringify({ achievementId }),
  });
  return res.json();
}

export async function claimAllAchievementsApi(token: string): Promise<ClaimAchievementResponse> {
  const res = await fetch('/api/achievements/claim-all', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
  });
  return res.json();
}

export async function startSoloMatchApi(
  token: string,
  campaignStageId?: string
): Promise<{ success: boolean; matchTicket?: string; error?: string }> {
  const res = await fetch('/api/duel/solo/start', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
    body: JSON.stringify({ campaignStageId }),
  });
  return res.json();
}

export async function finishSoloMatchApi(
  token: string,
  matchTicket: string,
  outcome: 'win' | 'loss'
): Promise<SoloFinishResponse> {
  const res = await fetch('/api/duel/solo/finish', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
    body: JSON.stringify({ matchTicket, outcome }),
  });
  return res.json();
}

export async function buyCosmeticApi(
  token: string,
  kind: CosmeticKind,
  itemId: string
): Promise<CosmeticActionResponse> {
  const res = await fetch('/api/cosmetics/buy', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
    body: JSON.stringify({ kind, itemId }),
  });
  return res.json();
}

export async function equipCosmeticApi(
  token: string,
  kind: CosmeticKind,
  itemId: string
): Promise<CosmeticActionResponse> {
  const res = await fetch('/api/cosmetics/equip', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(token),
    body: JSON.stringify({ kind, itemId }),
  });
  return res.json();
}
