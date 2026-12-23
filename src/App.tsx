import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { CardData } from './types/card';
import { CANONICAL_CARDS } from './data/canonicalCards';
import { TopBar, AppView } from './components/TopBar';
import { CardCatalog } from './components/CardCatalog';
import { CardGenerator } from './components/CardGenerator';
import { DeckBuilder } from './components/DeckBuilder';
import { DuelArena } from './components/DuelArena';
import { AbilityAnalyzerView } from './components/AbilityAnalyzerView';
import { OnlineLobbyView } from './components/OnlineLobbyView';
import { OnlineDuelArena } from './components/OnlineDuelArena';
import { AuthScreen } from './components/AuthScreen';
import { BoosterShopView } from './components/BoosterShopView';
import { CampaignsView } from './components/CampaignsView';
import { useMultiplayerClient } from './services/multiplayerClient';
import { CardModal } from './components/CardModal';
import { DarRulesModal } from './components/DarRulesModal';
import { soundFx } from './utils/soundFx';
import { PublicUserProfile, StoredUserDeck } from './server/userStore';
import {
  CAMPAIGNS,
  CampaignStage,
  buildCampaignRivalDeck,
} from './utils/campaigns';
import {
  fetchCurrentSessionApi,
  logoutAccount,
  saveUserDecksApi,
  startSoloMatchApi,
  finishSoloMatchApi,
} from './services/userApi';
import {
  PACK_COST_POINTS,
  WIN_REWARD_POINTS,
  LOSS_REWARD_POINTS,
} from './utils/progression';
import {
  loadAllCardImages,
  saveBatchCardImages,
  loadStoredCustomCards,
  saveStoredCustomCards,
} from './utils/cardImageStorage';
import {
  SavedDeck,
  getActiveCpuDeck,
  setActiveCpuDeck,
  cleanupStorageQuota,
} from './utils/deckStorage';

const STORAGE_CUSTOM_KEY = 'mylo_custom_cards_v1';
const STORAGE_IMAGES_KEY = 'mylo_card_images_v1';
const STORAGE_DISPLAY_MODE_KEY = 'mylo_display_mode_v1';

export default function App() {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);

  const [currentView, setCurrentView] = useState<AppView>('catalog');
  const [allCards, setAllCards] = useState<CardData[]>(CANONICAL_CARDS);
  const [playerDeck, setPlayerDeck] = useState<CardData[]>([]);
  const [playerDeckName, setPlayerDeckName] = useState<string>('Mazo Inicial');
  const [cpuDeck, setCpuDeck] = useState<CardData[]>([]);
  const [cpuDeckName, setCpuDeckName] = useState<string>('Dragones Sagrados');
  const [inspectedCard, setInspectedCard] = useState<CardData | null>(null);
  const [editingCard, setEditingCard] = useState<CardData | undefined>(undefined);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [displayMode, setDisplayMode] = useState<'full-art' | 'frame'>('full-art');
  const [customImageMap, setCustomImageMap] = useState<Record<number, string>>({});
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);
  const [analyzingCardNumber, setAnalyzingCardNumber] = useState<number>(1);
  const [activeCampaignStage, setActiveCampaignStage] = useState<CampaignStage | null>(null);
  const [campaignRivalDeck, setCampaignRivalDeck] = useState<CardData[]>([]);
  const [campaignsInitialTab, setCampaignsInitialTab] = useState<'campaigns' | 'achievements'>('campaigns');

  // Real-time Online Multiplayer hook (passes session authToken)
  const multiplayer = useMultiplayerClient(authToken);

  const isDuelActive =
    currentView === 'duel' ||
    (currentView === 'multiplayer' &&
      Boolean(multiplayer.gameState && multiplayer.myRole && multiplayer.currentRoom));

  const [isTopMenuCollapsed, setIsTopMenuCollapsed] = useState<boolean>(false);

  useEffect(() => {
    setIsTopMenuCollapsed(isDuelActive);
  }, [isDuelActive]);

  // Restore active user session from HttpOnly cookie across app closes / restarts
  useEffect(() => {
    let active = true;
    fetchCurrentSessionApi()
      .then((res) => {
        if (!active) return;
        if (res.success && res.token && res.user) {
          setAuthToken(res.token);
          setUser(res.user);
        }
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // If a ?room=CODE parameter is passed in the URL, switch to multiplayer view once logged in
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setCurrentView('multiplayer');
    }
  }, []);

  // Display multiplayer notifications as toasts
  useEffect(() => {
    if (multiplayer.lastNotification) {
      setToastMessage(multiplayer.lastNotification);
      multiplayer.clearNotification();
    }
  }, [multiplayer.lastNotification, multiplayer]);

  // Sync user profile when server emits PROFILE_UPDATED after an online duel or wager
  useEffect(() => {
    if (multiplayer.latestProfileUpdate) {
      setUser(multiplayer.latestProfileUpdate);
      multiplayer.clearProfileUpdate();
    }
  }, [multiplayer.latestProfileUpdate, multiplayer]);

  // Load custom images and CPU rival default deck from storage
  useEffect(() => {
    async function initStorage() {
      cleanupStorageQuota();

      let imgMap: Record<number, string> = {};
      try {
        const idbImages = await loadAllCardImages();
        imgMap = { ...idbImages };
      } catch (err) {
        console.warn('IDB load images error:', err);
      }

      try {
        const storedImages = localStorage.getItem(STORAGE_IMAGES_KEY);
        if (storedImages) {
          const parsed = JSON.parse(storedImages);
          imgMap = { ...parsed, ...imgMap };
          localStorage.removeItem(STORAGE_IMAGES_KEY);
        }
      } catch {}

      setCustomImageMap(imgMap);

      const storedMode = localStorage.getItem(STORAGE_DISPLAY_MODE_KEY);
      if (storedMode === 'full-art' || storedMode === 'frame') {
        setDisplayMode(storedMode);
      }

      let customCards: CardData[] = [];
      try {
        const idbCards = await loadStoredCustomCards();
        if (idbCards && idbCards.length > 0) {
          customCards = idbCards;
        }
      } catch {}

      if (customCards.length === 0) {
        try {
          const storedCustom = localStorage.getItem(STORAGE_CUSTOM_KEY);
          if (storedCustom) {
            customCards = JSON.parse(storedCustom);
          }
        } catch {}
      }

      const initialList: CardData[] = CANONICAL_CARDS.map((c) => {
        const customMatch = customCards.find((custom) => custom.number === c.number || custom.name === c.name);
        const resolvedImage = imgMap[c.number] || customMatch?.imageUrl || c.imageUrl;
        if (customMatch) {
          return {
            ...c,
            ...customMatch,
            imageUrl: resolvedImage,
          };
        }
        return {
          ...c,
          imageUrl: resolvedImage,
        };
      });

      setAllCards(initialList);

      try {
        const activeCpu = getActiveCpuDeck();
        if (activeCpu && activeCpu.cards.length > 0) {
          const cpuWithImages = activeCpu.cards.map((c) => {
            const matchInList = initialList.find((item) => item.number === c.number || item.name === c.name);
            return {
              ...c,
              imageUrl: imgMap[c.number] || matchInList?.imageUrl || c.imageUrl,
            };
          });
          setCpuDeck(cpuWithImages);
          setCpuDeckName(activeCpu.name);
        }
      } catch (err) {
        console.warn('Error loading CPU deck:', err);
      }
    }

    initStorage();
  }, []);

  const hydrateCardNumbers = useCallback(
    (cardNumbers: number[], deckId: string): CardData[] => {
      return cardNumbers
        .map((num, idx): CardData | null => {
          const base = allCards.find((c) => c.number === num) || CANONICAL_CARDS.find((c) => c.number === num);
          if (!base) return null;
          return {
            ...base,
            id: `${base.id}-${deckId}-${idx}`,
            imageUrl: customImageMap[base.number] || base.imageUrl,
          };
        })
        .filter((c): c is CardData => c !== null);
    },
    [allCards, customImageMap]
  );

  // Hydrate SavedDeck[] list for the authenticated user
  const userSavedDecks: SavedDeck[] = useMemo(() => {
    if (!user) return [];
    return user.decks.map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      cards: hydrateCardNumbers(d.cardNumbers, d.id),
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      archetype: user.starterRace,
    }));
  }, [user, hydrateCardNumbers]);

  // Keep playerDeck & playerDeckName synchronized with the user's active deck
  useEffect(() => {
    if (!user || userSavedDecks.length === 0) return;
    const active = userSavedDecks.find((d) => d.id === user.activeDeckId) || userSavedDecks[0];
    setPlayerDeck(active.cards);
    setPlayerDeckName(active.name);
  }, [user, userSavedDecks]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  }, []);

  const handleAuthenticated = (token: string, loggedUser: PublicUserProfile) => {
    setAuthToken(token);
    setUser(loggedUser);
    const packNote =
      loggedUser.freePacksAvailable > 0
        ? ` Tienes ${loggedUser.freePacksAvailable} sobres gratis en "Sobres".`
        : '';
    showToast(`¡Bienvenido, ${loggedUser.username}! Mazo Básico ${loggedUser.starterRace} listo.${packNote}`);
  };

  const handleLogout = async () => {
    if (multiplayer.currentRoom) {
      multiplayer.leaveRoom();
    }
    await logoutAccount(authToken);
    setAuthToken(null);
    setUser(null);
    setPlayerDeck([]);
    setCurrentView('catalog');
  };

  const persistUserDecks = async (nextDecks: StoredUserDeck[], nextActiveId: string) => {
    if (!authToken || !user) return;
    const res = await saveUserDecksApi(authToken, nextDecks, nextActiveId);
    if (res.success && res.user) {
      setUser(res.user);
    } else if (res.error) {
      showToast(`⚠️ ${res.error}`);
    }
  };

  const handleImagesLoaded = async (
    newImages: Record<number, string>,
    synthesizedCards?: CardData[]
  ) => {
    const merged = { ...customImageMap, ...newImages };
    setCustomImageMap(merged);
    await saveBatchCardImages(newImages);

    setAllCards((prevCards) => {
      const updatedList = prevCards.map((card) => {
        if (newImages[card.number] || merged[card.number]) {
          return {
            ...card,
            imageUrl: newImages[card.number] || merged[card.number],
          };
        }
        return card;
      });
      if (synthesizedCards && synthesizedCards.length > 0) {
        const allCustoms = updatedList.filter((c) => c.isCustom);
        saveStoredCustomCards(allCustoms);
      }
      return updatedList;
    });

    showToast(`¡${Object.keys(newImages).length} imagen(es) asignadas y guardadas permanentemente!`);
  };

  const handleToggleDisplayMode = (mode: 'full-art' | 'frame') => {
    setDisplayMode(mode);
    try {
      localStorage.setItem(STORAGE_DISPLAY_MODE_KEY, mode);
    } catch {}
  };

  const handleSaveCard = (card: CardData) => {
    const existingIdx = allCards.findIndex((c) => c.id === card.id);
    const nextList =
      existingIdx !== -1
        ? allCards.map((c, idx) => (idx === existingIdx ? card : c))
        : [card, ...allCards];
    setAllCards(nextList);

    if (card.number && card.imageUrl) {
      saveBatchCardImages({ [card.number]: card.imageUrl });
      setCustomImageMap((prev) => ({ ...prev, [card.number]: card.imageUrl! }));
    }
    showToast(`Carta "${card.name}" guardada.`);
  };

  const handleCardsRecognized = (newCards: CardData[]) => {
    const imagesToSave: Record<number, string> = {};
    newCards.forEach((c) => {
      if (c.number && c.imageUrl) {
        imagesToSave[c.number] = c.imageUrl;
      }
    });
    if (Object.keys(imagesToSave).length > 0) {
      saveBatchCardImages(imagesToSave);
      setCustomImageMap((prev) => ({ ...prev, ...imagesToSave }));
    }
    soundFx.playVictory();
    showToast(`¡${newCards.length} imagen(es) vinculadas al catálogo oficial!`);
  };

  const handleUpdateDeck = (newDeck: CardData[], newName?: string, deckId?: string) => {
    if (!user) return;
    const targetId = deckId || user.activeDeckId;
    const targetName = newName || playerDeckName;

    setPlayerDeck(newDeck);
    if (newName) setPlayerDeckName(newName);

    const nextDecks: StoredUserDeck[] = user.decks.map((d) =>
      d.id === targetId
        ? {
            ...d,
            name: targetName,
            cardNumbers: newDeck.map((c) => c.number),
            updatedAt: Date.now(),
          }
        : d
    );

    if (!nextDecks.some((d) => d.id === targetId)) {
      nextDecks.push({
        id: targetId,
        name: targetName,
        cardNumbers: newDeck.map((c) => c.number),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    }

    persistUserDecks(nextDecks, targetId);
  };

  const handleSelectUserDeck = (deck: SavedDeck) => {
    if (!user) return;
    persistUserDecks(user.decks, deck.id);
  };

  const handleSaveAsNewUserDeck = (name: string, cards: CardData[]) => {
    if (!user) return;
    const now = Date.now();
    const newId = `deck_${now}`;
    const newStored: StoredUserDeck = {
      id: newId,
      name,
      cardNumbers: cards.map((c) => c.number),
      createdAt: now,
      updatedAt: now,
    };
    persistUserDecks([...user.decks, newStored], newId);
  };

  const handleDeleteUserDeck = (deckId: string) => {
    if (!user || user.decks.length <= 1) return;
    const remaining = user.decks.filter((d) => d.id !== deckId);
    const nextActive = user.activeDeckId === deckId ? remaining[0].id : user.activeDeckId;
    persistUserDecks(remaining, nextActive);
  };

  const handleAssignCpuDeck = (deck: SavedDeck) => {
    setCpuDeck(deck.cards);
    setCpuDeckName(deck.name);
    setActiveCpuDeck(deck);
    showToast(`Mazo "${deck.name}" asignado al Bot Rival (CPU)`);
  };

  const handleAddToDeck = (card: CardData) => {
    if (!user) return;
    const owned = user.collection[card.number] || 0;
    if (owned <= 0) {
      showToast(`"${card.name}" está bloqueada. Desbloquéala comprando sobres.`);
      return;
    }

    const currentCount = playerDeck.filter((c) => c.number === card.number).length;
    const max = Math.min(owned, card.uniqueCard ? 1 : 3);

    if (currentCount >= max) {
      showToast(`Límite alcanzado: tienes ${currentCount}/${max} copia(s) permitidas de "${card.name}".`);
      return;
    }
    if (playerDeck.length >= 50) {
      showToast('El mazo ya alcanzó el máximo reglamentario de 50 cartas.');
      return;
    }

    soundFx.playCardFlick();
    const updated = [...playerDeck, { ...card, id: `${card.id}-${Date.now()}` }];
    handleUpdateDeck(updated, playerDeckName, user.activeDeckId);
    showToast(`"${card.name}" añadida al Mazo (${updated.length}/50 cartas).`);
  };

  const handleSoloDuelStart = useCallback(
    async (campaignStageId?: string): Promise<string | null> => {
      if (!authToken) return null;
      try {
        const res = await startSoloMatchApi(authToken, campaignStageId);
        return res.success && res.matchTicket ? res.matchTicket : null;
      } catch {
        return null;
      }
    },
    [authToken]
  );

  const handleSoloDuelFinished = useCallback(
    async (
      outcome: 'win' | 'loss',
      matchTicket?: string | null
    ): Promise<{
      pointsEarned: number;
      totalPoints: number;
      campaignBonusEarned?: number;
    } | null> => {
      if (!authToken || !matchTicket) {
        showToast('⚠️ No se pudo verificar el ticket del duelo para guardar el progreso.');
        return null;
      }
      try {
        const res = await finishSoloMatchApi(authToken, matchTicket, outcome);
        if (res.success && res.user && typeof res.pointsEarned === 'number') {
          setUser(res.user);
          showToast(
            `+${res.pointsEarned} Puntos obtenidos (${res.user.points} Pts totales).`
          );
          return {
            pointsEarned: res.pointsEarned,
            totalPoints: res.user.points,
            campaignBonusEarned: res.campaignBonusEarned,
          };
        }
        if (res.error) {
          showToast(`⚠️ ${res.error}`);
        }
      } catch {
        showToast('⚠️ Error de conexión al guardar el resultado del duelo.');
      }
      return null;
    },
    [authToken, showToast]
  );

  const handleStartCampaignStage = useCallback(
    (stage: CampaignStage) => {
      const built = buildCampaignRivalDeck(stage);
      const hydrated = built.cards.map((c) => ({
        ...c,
        imageUrl: customImageMap[c.number] || c.imageUrl,
      }));
      setActiveCampaignStage(stage);
      setCampaignRivalDeck(hydrated);
      setCurrentView('duel');
    },
    [customImageMap]
  );

  const nextCampaignStage = useMemo(() => {
    if (!activeCampaignStage) return null;
    const camp = CAMPAIGNS.find((c) => c.id === activeCampaignStage.campaignId);
    if (!camp) return null;
    return camp.stages.find((s) => s.stageNumber === activeCampaignStage.stageNumber + 1) || null;
  }, [activeCampaignStage]);

  // Show clean loading state while checking existing session cookie
  if (authChecking) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-100 flex items-center justify-center px-4">
        <div className="text-center space-y-2">
          <p className="text-sm font-cinzel font-bold text-amber-200 tracking-wider uppercase">
            Mitos y Leyendas
          </p>
          <p className="text-xs text-neutral-400">Cargando tu colección y progreso...</p>
        </div>
      </div>
    );
  }

  // Gate entire application behind active user session
  if (!user || !authToken) {
    return (
      <AuthScreen
        onAuthenticated={handleAuthenticated}
        customImageMap={customImageMap}
      />
    );
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col justify-between selection:bg-amber-600 selection:text-white">
      <TopBar
        currentView={currentView}
        onNavigate={(view) => {
          if (view !== 'generator') {
            setEditingCard(undefined);
          }
          if (view === 'duel') {
            setActiveCampaignStage(null);
          }
          if (view === 'campaigns') {
            setCampaignsInitialTab('campaigns');
          }
          setCurrentView(view);
          if (view === 'duel') {
            setIsTopMenuCollapsed(true);
          }
        }}
        cardsCount={allCards.length}
        onOpenRules={() => setShowRulesModal(true)}
        user={user}
        onLogout={handleLogout}
        isCollapsed={isTopMenuCollapsed}
        onToggleCollapse={() => setIsTopMenuCollapsed((prev) => !prev)}
        overlayMode={isDuelActive}
      />

      <main className="flex-1">
        {currentView === 'catalog' && (
          <CardCatalog
            cards={allCards}
            onSelectCard={(c) => setInspectedCard(c)}
            onEditCard={(c) => {
              setEditingCard(c);
              setCurrentView('generator');
            }}
            onAddToDeck={handleAddToDeck}
            onAnalyzeCard={(c) => {
              setAnalyzingCardNumber(c.number);
              setCurrentView('abilities');
            }}
            onGoToGenerator={() => {
              setEditingCard(undefined);
              setCurrentView('generator');
            }}
            onGoToShop={() => setCurrentView('shop')}
            onImagesLoaded={handleImagesLoaded}
            onCardsRecognized={handleCardsRecognized}
            displayMode={displayMode}
            onToggleDisplayMode={handleToggleDisplayMode}
            customImagesCount={Object.keys(customImageMap).length}
            userCollection={user.collection}
            playerDeck={playerDeck}
          />
        )}

        {currentView === 'shop' && (
          <BoosterShopView
            authToken={authToken}
            user={user}
            customImageMap={customImageMap}
            onUserUpdated={(updatedUser) => setUser(updatedUser)}
            onGoToDeckBuilder={() => setCurrentView('deck')}
            onGoToDuel={() => {
              setActiveCampaignStage(null);
              setCurrentView('duel');
            }}
            onGoToCampaigns={() => {
              setCampaignsInitialTab('achievements');
              setCurrentView('campaigns');
            }}
            onSelectCard={(c) => setInspectedCard(c)}
          />
        )}

        {currentView === 'campaigns' && (
          <CampaignsView
            authToken={authToken}
            user={user}
            customImageMap={customImageMap}
            initialTab={campaignsInitialTab}
            onStartCampaignStage={handleStartCampaignStage}
            onUserUpdated={(updatedUser) => setUser(updatedUser)}
            onGoToShop={() => setCurrentView('shop')}
            onNotify={showToast}
          />
        )}

        {currentView === 'generator' && (
          <CardGenerator
            initialCard={editingCard}
            onSaveCard={handleSaveCard}
            onGoToCatalog={() => setCurrentView('catalog')}
          />
        )}

        {currentView === 'deck' && (
          <DeckBuilder
            deck={playerDeck}
            deckName={playerDeckName}
            onUpdateDeck={handleUpdateDeck}
            availableCards={allCards}
            onStartDuel={() => {
              setActiveCampaignStage(null);
              setCurrentView('duel');
            }}
            cpuDeckName={cpuDeckName}
            onAssignCpuDeck={handleAssignCpuDeck}
            userCollection={user.collection}
            userDecks={userSavedDecks}
            activeUserDeckId={user.activeDeckId}
            onSelectUserDeck={handleSelectUserDeck}
            onSaveAsNewUserDeck={handleSaveAsNewUserDeck}
            onDeleteUserDeck={handleDeleteUserDeck}
            onGoToShop={() => setCurrentView('shop')}
          />
        )}

        {currentView === 'duel' && (
          <DuelArena
            playerDeck={playerDeck}
            playerDeckName={playerDeckName}
            cpuDeck={activeCampaignStage ? campaignRivalDeck : cpuDeck}
            cpuDeckName={
              activeCampaignStage
                ? `${activeCampaignStage.title} · ${activeCampaignStage.enemyName}`
                : cpuDeckName
            }
            campaignStage={activeCampaignStage}
            nextCampaignStage={nextCampaignStage}
            cpuDifficulty={activeCampaignStage ? activeCampaignStage.difficulty : 2}
            playerPlaymatId={user.equippedPlaymatId}
            playerCardBackId={user.equippedCardBackId}
            playerInitialGoldId={user.equippedInitialGoldId}
            onExitDuel={() => setCurrentView(activeCampaignStage ? 'campaigns' : 'catalog')}
            onGoToDeckBuilder={() => setCurrentView('deck')}
            onChangeCpuDeck={handleAssignCpuDeck}
            onGoToMultiplayer={() => setCurrentView('multiplayer')}
            onGoToShop={() => setCurrentView('shop')}
            onGoToCampaigns={() => {
              setCampaignsInitialTab('campaigns');
              setCurrentView('campaigns');
            }}
            onStartNextCampaignStage={handleStartCampaignStage}
            onDuelStart={handleSoloDuelStart}
            onDuelFinished={handleSoloDuelFinished}
          />
        )}

        {currentView === 'multiplayer' && (
          multiplayer.gameState && multiplayer.myRole && multiplayer.currentRoom ? (
            <OnlineDuelArena
              room={multiplayer.currentRoom}
              gameState={multiplayer.gameState}
              myRole={multiplayer.myRole}
              chatMessages={multiplayer.chatMessages}
              lastNotification={multiplayer.lastNotification}
              lastSound={multiplayer.lastSound}
              onSendGameAction={multiplayer.sendGameAction}
              onSendChat={multiplayer.sendChat}
              onLeaveRoom={multiplayer.leaveRoom}
              onSurrender={multiplayer.surrender}
              onRematch={multiplayer.rematch}
              onGoToShop={() => setCurrentView('shop')}
              onClearNotification={multiplayer.clearNotification}
              onClearSound={multiplayer.clearSound}
            />
          ) : (
            <OnlineLobbyView
              currentRoom={multiplayer.currentRoom}
              availableRooms={multiplayer.availableRooms}
              myRole={multiplayer.myRole}
              chatMessages={multiplayer.chatMessages}
              playerDeck={playerDeck}
              playerDeckName={playerDeckName}
              connectionStatus={multiplayer.status}
              user={user}
              userDecks={userSavedDecks}
              customImageMap={customImageMap}
              onCreateRoom={multiplayer.createRoom}
              onJoinRoom={multiplayer.joinRoom}
              onLeaveRoom={multiplayer.leaveRoom}
              onSetReady={multiplayer.setReady}
              onToggleWager={multiplayer.toggleWager}
              onSetWagerCard={multiplayer.setWagerCard}
              onSendChat={multiplayer.sendChat}
              onRefreshRooms={multiplayer.listRooms}
            />
          )
        )}

        {currentView === 'abilities' && (
          <AbilityAnalyzerView
            cards={allCards}
            initialCardNumber={analyzingCardNumber}
            onAddToDeck={handleAddToDeck}
            onGoToDuel={() => setCurrentView('duel')}
            onGoToDeckBuilder={() => setCurrentView('deck')}
            userCollection={user.collection}
            playerDeck={playerDeck}
          />
        )}
      </main>

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-amber-600 text-white font-medium text-xs shadow-2xl animate-in slide-in-from-bottom-2 flex items-center gap-2">
          <span>✨</span> {toastMessage}
        </div>
      )}

      {inspectedCard && (
        <CardModal
          card={inspectedCard}
          onClose={() => setInspectedCard(null)}
          onAddToDeck={handleAddToDeck}
          ownedCount={user.collection[inspectedCard.number] || 0}
          inDeckCount={playerDeck.filter((c) => c.number === inspectedCard.number).length}
          onAnalyzeAbility={(c) => {
            setInspectedCard(null);
            setAnalyzingCardNumber(c.number);
            setCurrentView('abilities');
          }}
        />
      )}

      <DarRulesModal isOpen={showRulesModal} onClose={() => setShowRulesModal(false)} />

      {!isDuelActive && (
        <footer className="w-full border-t border-neutral-900 bg-neutral-950 py-6 text-center text-xs text-neutral-400">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="font-cinzel text-neutral-300">
              Mitos y Leyendas · Espada Sagrada (Primera Edición)
            </span>
            <div className="flex items-center gap-3 text-neutral-400 text-[11px]">
              <span>236 Cartas Oficiales</span>
              <span>·</span>
              <span>Sobres {PACK_COST_POINTS} Pts (+{WIN_REWARD_POINTS} Victoria / +{LOSS_REWARD_POINTS} Derrota)</span>
              <span>·</span>
              <span>Motor D.A.R. 1.0</span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
