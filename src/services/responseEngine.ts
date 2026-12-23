import { CardData, AllyInPlay, PlayerState, TurnPhase } from '../types/card';
import {
  getEligibleGoldCards,
  isProtectedByElPoeta,
  isCuatroFuertesVientosCard,
  isAtaqueDeAlientoCard,
  areTalismansBlockedThisTurn,
  areGoldAbilitiesDisabled,
  isSirGaweinCard,
  isCorneliusCard,
  isLasTresHermanasCard,
  isSantoGrialCard,
  isBarcoCard,
  isElJuezCard,
  isMagoMerlinCard,
  getMagoMerlinTargets,
  getMaxActivationsPerTurn,
  getCorneliusEligibleTargets,
  isSerIncorporeoCard,
  canPlayTalismanInGuerra,
  isTransmutacionCard,
  isTotemDeRunasElficasCard,
} from './abilityEngine';
import { ResponseActionOption, ResponseTriggerEvent } from '../components/ResponseWindowModal';

/**
 * Evaluates all legal actions (Talismans in hand + in-play reaction abilities)
 * that the player can take in response to a specific phase, step, or played card.
 */
export function getAvailableResponseActions(
  triggerEvent: ResponseTriggerEvent,
  playerState: PlayerState,
  cpuState: PlayerState,
  triggerSourceCard?: CardData,
  phase?: TurnPhase,
  abilitiesUsedThisTurn: Record<string, number> = {},
  lastDamageDealt?: number
): ResponseActionOption[] {
  const actions: ResponseActionOption[] = [];
  const talismansBlocked = areTalismansBlockedThisTurn(playerState, cpuState);

  // 1. Talismans in hand that player can legally cast
  if (!talismansBlocked) {
    playerState.mano
      .filter((c) => c.type === 'Talismán')
      .forEach((card) => {
      const eligibleGold = getEligibleGoldCards(playerState.oroCards, card);
      const canAfford = eligibleGold.length >= card.cost;
      const normText = (card.ability || '').toLowerCase();
      const cardName = card.name.toUpperCase();
      const isCuatroFuertes = isCuatroFuertesVientosCard(card);
      const isAtaqueAliento = isAtaqueDeAlientoCard(card);
      const isSerIncorporeo = isSerIncorporeoCard(card);
      const isSantoGrial = isSantoGrialCard(card);
      const isBarco = isBarcoCard(card);
      const isElJuez = isElJuezCard(card);
      const isTransmutacion = isTransmutacionCard(card);
      const hasAttackInProgress =
        (playerState.lineaAtaque?.length || 0) > 0 || (cpuState.lineaAtaque?.length || 0) > 0;

      let relevant = true;

      if (isBarco || isElJuez || isTransmutacion) {
        // Barco, El Juez y Transmutación son exclusivamente para Fase de Vigilia
        relevant = false;
      } else if (isSantoGrial) {
        // Santo Grial solo se juega en respuesta a que una carta bajo tu control en juego sea destruida
        relevant =
          Boolean(triggerSourceCard) &&
          (triggerEvent === 'ALIADO_DESTRUIDO_RESPUESTA' ||
            triggerEvent === 'ORO_DESTRUIDO_RESPUESTA' ||
            triggerEvent === 'CARTA_DESTRUIDA_RESPUESTA');
      } else if (isCuatroFuertes) {
        // Cuatro Fuertes Vientos solo se puede utilizar en respuesta a un ataque (del usuario o rival)
        relevant =
          triggerEvent === 'POST_DECLARAR_ATAQUE' ||
          (triggerEvent === 'INICIO_GUERRA_TALISMANES' && hasAttackInProgress);
      } else if (isAtaqueAliento) {
        // Ataque de Aliento solo se puede jugar en respuesta después de resolver el daño al mazo castillo
        relevant =
          triggerEvent === 'PRE_ASIGNACION_DANO' &&
          (lastDamageDealt === undefined || lastDamageDealt > 0);
      } else if (triggerEvent === 'ALIADO_DESTRUIDO_RESPUESTA' || triggerEvent === 'ORO_DESTRUIDO_RESPUESTA' || triggerEvent === 'CARTA_DESTRUIDA_RESPUESTA') {
        relevant = false;
      } else if (triggerEvent === 'POST_AGRUPACION') {
        relevant =
          normText.includes('agrupacion') ||
          normText.includes('agrupación') ||
          card.type === 'Talismán';
      } else if (triggerEvent === 'POST_DECLARAR_ATAQUE') {
        relevant =
          isSerIncorporeo ||
          normText.includes('en respuesta a un ataque') ||
          normText.includes('en respuesta a declarar tu ataque') ||
          normText.includes('ataque') ||
          normText.includes('combate') ||
          cardName.includes('CUATRO FUERTES') ||
          cardName.includes('CONGELAR') ||
          cardName.includes('LEPRECHAUN') ||
          card.type === 'Talismán';
      } else if (triggerEvent === 'POST_DECLARAR_BLOQUEO') {
        relevant =
          normText.includes('en respuesta a declarar tu bloqueo') ||
          normText.includes('bloqueo') ||
          normText.includes('bloqueador') ||
          cardName.includes('MIRADA DE MORDRED') ||
          card.type === 'Talismán';
      } else if (triggerEvent === 'PRE_ASIGNACION_DANO') {
        relevant =
          normText.includes('daño') ||
          normText.includes('resolver el daño') ||
          normText.includes('asignación de daño') ||
          cardName.includes('ATAQUE SORPRESA') ||
          cardName.includes('ATAQUE DE ALIENTO') ||
          card.type === 'Talismán';
      } else if (triggerEvent === 'PRE_ROBO_FASE_FINAL') {
        relevant =
          normText.includes('finalizar tu turno') ||
          normText.includes('final del turno') ||
          normText.includes('fase final') ||
          cardName.includes('ESTAMPIDA') ||
          card.type === 'Talismán';
      } else if (triggerEvent === 'INICIO_GUERRA_TALISMANES') {
        const guerraCheck = canPlayTalismanInGuerra(playerState, cpuState);
        relevant = card.type === 'Talismán' && guerraCheck.allowed;
      } else if (triggerEvent === 'CARTA_JUGADA_RESPUESTA') {
        // Responding to a card played by rival
        if (triggerSourceCard?.type !== 'Oro') {
          // Capa de Invisibilidad responds specifically to opponent playing a card:
          // "En respuesta a que tu oponente baje una carta, ésta es barajada en su mazo castillo. Esta habilidad no afecta a los oros."
          if (cardName.includes('CAPA DE INVISIBILIDAD') && isProtectedByElPoeta(triggerSourceCard?.name || '', playerState, cpuState)) {
            relevant = false;
          } else {
            relevant = true;
          }
        } else {
          // Not affecting gold
          relevant = !cardName.includes('CAPA DE INVISIBILIDAD');
        }
      }

      let customLabel = card.name;
      let isAnnulment = false;

      if (isSantoGrial) {
        customLabel = `🏆 Santo Grial (Subir "${triggerSourceCard?.name || 'carta'}" a la Mano)`;
      } else if (triggerEvent === 'POST_DECLARAR_ATAQUE' && isCuatroFuertes) {
        customLabel = `🌪️ ${card.name} (Destruir Aliado Rival de Mayor Fuerza)`;
      } else if (triggerEvent === 'POST_DECLARAR_ATAQUE' && isSerIncorporeo) {
        customLabel = `👻 ${card.name} (Habilitar Bloqueo vs Imbloqueables)`;
      } else if (triggerEvent === 'PRE_ASIGNACION_DANO' && isAtaqueAliento) {
        customLabel = `🐉 ${card.name} (Infligir ${lastDamageDealt ?? 'el mismo'} Daño al Rival)`;
      } else if (triggerEvent === 'INICIO_GUERRA_TALISMANES' && card.type === 'Talismán') {
        customLabel = `📜 ${card.name} (${card.cost} 🪙)`;
      } else if (triggerEvent === 'CARTA_JUGADA_RESPUESTA') {
        if (cardName.includes('CAPA DE INVISIBILIDAD')) {
          customLabel = '🚫 Capa de Invisibilidad (Barajar y Anular Jugada)';
          isAnnulment = true;
        } else if (cardName.includes('DRAGON DORADO') || cardName.includes('DRAGÓN DORADO')) {
          customLabel = '🚫 Dragón Dorado (Anular Carta)';
          isAnnulment = true;
        } else if (cardName.includes('FE SIN LIMITE') || cardName.includes('FE SIN LÍMITES')) {
          if (triggerSourceCard?.type === 'Talismán') {
            customLabel = '🚫 Fe sin Límites (Anular Talismán)';
            isAnnulment = true;
          } else {
            // Fe sin Límites only annuls Talismans
            relevant = false;
          }
        } else if (cardName.includes('ATRAER LA TORMENTA')) {
          customLabel = '🌪️ Atraer la Tormenta (Anular o Bota 3)';
          isAnnulment = true;
        }
      }

      if (relevant) {
        actions.push({
          id: `talisman-${card.id}`,
          type: 'talisman',
          card,
          label: customLabel,
          description: card.ability || 'Talismán',
          cost: card.cost,
          canAfford,
        });
      }
    });
  }

  // Sort annulment actions first during card played response
  if (triggerEvent === 'CARTA_JUGADA_RESPUESTA') {
    actions.sort((a, b) => {
      const aIsAnnul = a.label.includes('🚫') || a.label.includes('🌪️') || a.label.includes('Anular');
      const bIsAnnul = b.label.includes('🚫') || b.label.includes('🌪️') || b.label.includes('Anular');
      if (aIsAnnul && !bIsAnnul) return -1;
      if (!aIsAnnul && bIsAnnul) return 1;
      return 0;
    });
  }

  // 2. In-play cards with response abilities
  // A. Codex Artúricus: "En la fase de asignación de daño, destierra Codex Artúricos para reducir todo el daño a 0."
  // (No funciona mientras Stonehage esté en juego)
  if (
    !areGoldAbilitiesDisabled(playerState, cpuState) &&
    (triggerEvent === 'PRE_ASIGNACION_DANO' ||
      triggerEvent === 'POST_DECLARAR_ATAQUE' ||
      triggerEvent === 'POST_DECLARAR_BLOQUEO' ||
      triggerEvent === 'INICIO_GUERRA_TALISMANES')
  ) {
    const codex = playerState.oroCards.find((o) => o.name.toUpperCase().includes('CODEX'));
    if (codex) {
      actions.push({
        id: `codex-${codex.id}`,
        type: 'ability',
        card: codex,
        label: 'Codex Artúricus: Daño 0',
        description: 'Destierra Codex Artúricos para reducir todo el daño de combate a 0.',
        cost: 0,
        canAfford: true,
      });
    }
  }

  // B. Espada de Cristal (Arma equipada): "Si tu oponente juega un Talismán, en respuesta puedes destruir Espada de Cristal para anularlo."
  if (triggerEvent === 'CARTA_JUGADA_RESPUESTA' && triggerSourceCard?.type === 'Talismán') {
    playerState.lineaDefensa.forEach((ally) => {
      const cristal = (ally.attachedWeapons || []).find((w) =>
        w.name.toUpperCase().includes('CRISTAL')
      );
      if (cristal) {
        actions.push({
          id: `espada-cristal-${cristal.id}`,
          type: 'ability',
          card: cristal,
          label: 'Espada de Cristal: Anular Talismán',
          description: 'Destruye Espada de Cristal para anular el Talismán rival jugado.',
          cost: 0,
          canAfford: true,
          instanceId: cristal.id,
          allyInstanceId: ally.instanceId,
        });
      }
    });
  }

  // C. Tótem Maldito: "En respuesta a un ataque oponente y sólo una vez por turno, puedes elegir un Aliado en su línea de defensa para bloquear su ataque..."
  if (
    triggerEvent === 'POST_DECLARAR_ATAQUE' &&
    (cpuState.lineaAtaque?.length || 0) > 0 &&
    (cpuState.lineaDefensa?.length || 0) > 0
  ) {
    const totemMaldito = playerState.lineaApoyo.find(
      (s) =>
        !s.abilityNegatedThisTurn &&
        s.card.name.toUpperCase().includes('MALDITO') &&
        (abilitiesUsedThisTurn[s.instanceId] || 0) === 0
    );
    if (totemMaldito) {
      actions.push({
        id: `totem-maldito-${totemMaldito.instanceId}`,
        type: 'ability',
        card: totemMaldito.card,
        label: '🗿 Tótem Maldito: Forzar Bloqueo Rival',
        description:
          'Elige un Aliado en la línea de defensa rival para bloquear su propio ataque. Si no es destruido, regresa al final del turno.',
        cost: 0,
        canAfford: true,
        instanceId: totemMaldito.instanceId,
      });
    }
  }

  // D. Tótem de Runas Élficas: "En respuesta a declarar tu ataque y sólo una vez por turno, puedes elegir un Aliado oponente y ponerlo en tu línea de ataque..."
  if (
    triggerEvent === 'POST_DECLARAR_ATAQUE' &&
    (playerState.lineaAtaque?.length || 0) > 0 &&
    (cpuState.lineaDefensa?.length || 0) > 0
  ) {
    const totemRunas = playerState.lineaApoyo.find(
      (s) =>
        !s.abilityNegatedThisTurn &&
        isTotemDeRunasElficasCard(s.card) &&
        (abilitiesUsedThisTurn[s.instanceId] || 0) === 0
    );
    if (totemRunas) {
      actions.push({
        id: `totem-runas-${totemRunas.instanceId}`,
        type: 'ability',
        card: totemRunas.card,
        label: '🗿 Tótem de Runas Élficas: Sumar Aliado Rival al Ataque',
        description:
          'Elige un Aliado de la Línea de Defensa rival para que ataque junto a tus Aliados. Si no es destruido, regresa al final del turno.',
        cost: 0,
        canAfford: true,
        instanceId: totemRunas.instanceId,
      });
    }
  }

  // E. Final de Turno: Sir Lionel, Bruja Anís, La Lanza de los Dioses
  if (triggerEvent === 'PRE_ROBO_FASE_FINAL') {
    playerState.lineaAtaque.forEach((ally) => {
      if (!ally.abilityNegatedThisTurn && ally.card.name.toUpperCase().includes('LIONEL')) {
        actions.push({
          id: `lionel-${ally.instanceId}`,
          type: 'ability',
          card: ally.card,
          label: 'Sir Lionel: Agrupar a Defensa',
          description:
            'En respuesta a finalizar tu turno, regresa a Sir Lionel a tu Línea de Defensa.',
          cost: 0,
          canAfford: true,
          instanceId: ally.instanceId,
        });
      }
    });

    const hasAnis = [...playerState.lineaDefensa, ...playerState.lineaAtaque].some(
      (a) =>
        !a.abilityNegatedThisTurn &&
        (a.card.name.toUpperCase().includes('ANIS') || a.card.name.toUpperCase().includes('ANÍS'))
    );
    if (hasAnis) {
      const allFaeries = [...playerState.lineaDefensa, ...playerState.lineaAtaque].every(
        (a) => a.card.race === 'Faerie'
      );
      if (allFaeries) {
        actions.push({
          id: 'bruja-anis-extra-draw',
          type: 'ability',
          card: { name: 'Bruja Anís', type: 'Aliado' } as any,
          label: 'Bruja Anís: Robar 1 Carta Extra',
          description:
            'Todos tus Aliados son Faeries: roba 1 carta adicional al finalizar tu turno.',
          cost: 0,
          canAfford: true,
        });
      }
    }
  }

  // F. Guerra de Talismanes: Príncipe Valiant, Sir Gawein, Cornelius de York, Las Tres Hermanas, Mago Merlín
  if (triggerEvent === 'INICIO_GUERRA_TALISMANES') {
    const valiant = [...playerState.lineaDefensa, ...playerState.lineaAtaque].find(
      (a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('VALIANT')
    );
    if (valiant) {
      actions.push({
        id: `valiant-${valiant.instanceId}`,
        type: 'ability',
        card: valiant.card,
        label: '🗡️ Príncipe Valiant: Caballeros Imbloqueables',
        description: 'Destruye a Príncipe Valiant para que tus Caballeros sean imbloqueables hasta el final del turno.',
        cost: 0,
        canAfford: true,
        instanceId: valiant.instanceId,
      });
    }

    if (!talismansBlocked) {
      const gawein = [...playerState.lineaDefensa, ...playerState.lineaAtaque].find(
        (a) => !a.abilityNegatedThisTurn && isSirGaweinCard(a.card)
      );
      if (gawein) {
        actions.push({
          id: `sir-gawein-${gawein.instanceId}`,
          type: 'ability',
          card: gawein.card,
          label: '⚔️ Sir Gawein: Desterrar y Bloquear Talismanes',
          description: 'Destierra a Sir Gawein para impedir que se jueguen más Talismanes durante este turno.',
          cost: 0,
          canAfford: true,
          instanceId: gawein.instanceId,
        });
      }
    }

    const cornelius = [...playerState.lineaDefensa, ...playerState.lineaAtaque].find(
      (a) => !a.abilityNegatedThisTurn && isCorneliusCard(a.card)
    );
    if (cornelius) {
      const eligibleCount = getCorneliusEligibleTargets(cornelius, cpuState).length;
      actions.push({
        id: `cornelius-${cornelius.instanceId}`,
        type: 'ability',
        card: cornelius.card,
        label: '🛡️ Cornelius de York: Desterrar y Destruir Aliado Rival',
        description:
          eligibleCount > 0
            ? `Destierra a Cornelius (${cornelius.currentStrength} F) para destruir 1 Aliado enemigo de fuerza ≤ ${cornelius.currentStrength} (${eligibleCount} objetivo(s) elegible(s)).`
            : `Destierra a Cornelius (${cornelius.currentStrength} F) (no hay Aliados enemigos de fuerza ≤ ${cornelius.currentStrength}).`,
        cost: 0,
        canAfford: true,
        instanceId: cornelius.instanceId,
      });
    }

    const hermanas = [...playerState.lineaDefensa, ...playerState.lineaAtaque].find(
      (a) =>
        !a.abilityNegatedThisTurn &&
        isLasTresHermanasCard(a.card) &&
        (abilitiesUsedThisTurn[a.instanceId] || 0) < getMaxActivationsPerTurn(a.card)
    );
    if (hermanas) {
      const canAfford = getEligibleGoldCards(playerState.oroCards).length >= 2;
      actions.push({
        id: `tres-hermanas-${hermanas.instanceId}`,
        type: 'ability',
        card: hermanas.card,
        label: '🧚‍♀️ Las Tres Hermanas: Subir Aliado a la Mano (2 Oro)',
        description:
          'Una vez por turno en Guerra de Talismanes, paga 2 de Oro para devolver cualquier Aliado en juego a la mano de su dueño.',
        cost: 2,
        canAfford,
        instanceId: hermanas.instanceId,
      });
    }

    const merlin = [...playerState.lineaDefensa, ...playerState.lineaAtaque].find(
      (a) =>
        !a.abilityNegatedThisTurn &&
        isMagoMerlinCard(a.card) &&
        (abilitiesUsedThisTurn[a.instanceId] || 0) < getMaxActivationsPerTurn(a.card)
    );
    if (merlin) {
      const targetsCount = getMagoMerlinTargets(playerState).length;
      const canAfford = getEligibleGoldCards(playerState.oroCards).length >= 3 && targetsCount > 0;
      actions.push({
        id: `mago-merlin-${merlin.instanceId}`,
        type: 'ability',
        card: merlin.card,
        label: '🔮 Mago Merlín: Buscar Talismán (3 Oro)',
        description:
          targetsCount > 0
            ? `En Guerra de Talismanes, paga 3 de Oro para buscar un Talismán en tu Mazo Castillo o Cementerio (${targetsCount} disponible(s)) y ponerlo en tu mano.`
            : 'No hay Talismanes disponibles en tu Mazo Castillo ni en tu Cementerio.',
        cost: 3,
        canAfford,
        instanceId: merlin.instanceId,
      });
    }
  }

  // G. Respuesta a Destrucción de Aliado (Rey Arturo, Lady Dawn, Isolda, Cuna de Gusanos)
  if (triggerEvent === 'ALIADO_DESTRUIDO_RESPUESTA' && triggerSourceCard) {
    const isKnight =
      Boolean(playerState.allAlliesAreCaballerosThisTurn && triggerSourceCard.type === 'Aliado') ||
      (triggerSourceCard.race || '').toLowerCase().includes('caba') ||
      triggerSourceCard.name.toUpperCase().includes('ARTURO') ||
      triggerSourceCard.name.toUpperCase().includes('GALAHAD') ||
      triggerSourceCard.name.toUpperCase().includes('LANCELOT');

    // 1. Rey Arturo: Descartar 2 para salvarlo
    if (triggerSourceCard.name.toUpperCase().includes('ARTURO')) {
      const hasCardsToDiscard = playerState.mano.length >= 2;
      actions.push({
        id: `arturo-save-${triggerSourceCard.id}`,
        type: 'ability',
        card: triggerSourceCard,
        label: '👑 Rey Arturo: Descartar 2 para Salvarlo',
        description: 'En respuesta a que sea destruido, descarta 2 cartas de tu mano para cancelar su destrucción.',
        cost: 0,
        canAfford: hasCardsToDiscard,
      });
    }

    // 2. Lady Dawn: Salvar un Caballero pagando 3 o destruyendo a Lady Dawn
    const ladyDawn = [...playerState.lineaDefensa, ...playerState.lineaAtaque].find(
      (a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('LADY DAWN')
    );
    if (isKnight && ladyDawn) {
      const canPay3 = playerState.reservaOro >= 3;
      actions.push({
        id: `lady-dawn-pay3-${ladyDawn.instanceId}`,
        type: 'ability',
        card: ladyDawn.card,
        label: '🛡️ Lady Dawn: Pagar 3 Oro para Salvar Caballero',
        description: `Paga 3 Oro de tu Reserva para evitar la destrucción de "${triggerSourceCard.name}".`,
        cost: 3,
        canAfford: canPay3,
        instanceId: ladyDawn.instanceId,
      });
      actions.push({
        id: `lady-dawn-destroy-${ladyDawn.instanceId}`,
        type: 'ability',
        card: ladyDawn.card,
        label: '🛡️ Lady Dawn: Destruir a Lady Dawn para Salvar Caballero',
        description: `Destruye a Lady Dawn para evitar la destrucción de "${triggerSourceCard.name}".`,
        cost: 0,
        canAfford: true,
        instanceId: ladyDawn.instanceId,
      });
    }

    // 3. Isolda: Desterrar a Isolda para salvar un Caballero
    const isolda = [...playerState.lineaDefensa, ...playerState.lineaAtaque].find(
      (a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('ISOLDA')
    );
    if (isKnight && isolda) {
      actions.push({
        id: `isolda-banish-${isolda.instanceId}`,
        type: 'ability',
        card: isolda.card,
        label: '✨ Isolda: Desterrar a Isolda para Salvar Caballero',
        description: `Destierra a Isolda a la Zona de Destierro para evitar la destrucción de "${triggerSourceCard.name}".`,
        cost: 0,
        canAfford: true,
        instanceId: isolda.instanceId,
      });
    }

    // 4. Cuna de Gusanos en mano
    const cuna = playerState.mano.find((c) => c.name.toUpperCase().includes('CUNA DE GUSANOS'));
    if (cuna) {
      const canAfford = playerState.reservaOro >= cuna.cost;
      actions.push({
        id: `cuna-${cuna.id}`,
        type: 'talisman',
        card: cuna,
        label: '🐛 Cuna de Gusanos: Reciclar Cementerio al Castillo',
        description: `Juega Cuna de Gusanos: Baraja ${triggerSourceCard.strength || 1} cartas de tu Cementerio en tu Mazo Castillo.`,
        cost: cuna.cost,
        canAfford,
      });
    }
  }

  // H. Respuesta a Destrucción de Oro (Galeb Duhr)
  if (triggerEvent === 'ORO_DESTRUIDO_RESPUESTA' && triggerSourceCard) {
    const galeb = [...playerState.lineaDefensa, ...playerState.lineaAtaque].find(
      (a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('GALEB')
    );
    if (galeb) {
      actions.push({
        id: `galeb-save-${galeb.instanceId}`,
        type: 'ability',
        card: galeb.card,
        label: '🪨 Galeb Duhr: Barajar al Castillo para Salvar Oro',
        description: `Baraja a Galeb Duhr en tu Mazo Castillo para evitar la destrucción de tu Oro "${triggerSourceCard.name}".`,
        cost: 0,
        canAfford: true,
        instanceId: galeb.instanceId,
      });
    }
  }

  return actions;
}
