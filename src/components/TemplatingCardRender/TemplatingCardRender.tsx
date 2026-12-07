// may find images here https://github.com/Investigamer/cardconjurer/tree/master/img/frames

import React, { ReactElement, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';

import 'mana-font/css/mana.css';
// @ts-ignore
import { Mana } from '../Mana/Mana';

import TextResize from '../TextResize/TextResize';

import {
  AdventureType,
  AftermathType,
  BasicLandArtStyles,
  BasicLandType,
  CardArtStyles,
  CardType,
  ColorType,
  CoverFit,
  EvolutionSplit,
  OmenType,
  PreparedType,
  RarityType,
} from '../../interfaces/enums';
import { MechanicsContext, TokenCardsContext } from '../../store';
import { getColor } from '../../utils/cardToColor';
import { expandFaceTokenReferences } from '../../utils/tokenReferences';
import { formatTypeLine } from '../../utils/cardTypes';
import { getEvolutionSplit, hasSecondLevel } from '../../utils/evolutionLevels';
import CardFaceInterface from '../../interfaces/CardFaceInterface';
import { CARD_HEIGHT, CARD_WIDTH } from '../../utils/constants';

import styles from './TemplatingCardRender.module.scss';
import AftermathHalf, { AftermathFrame } from './AftermathHalf';
import LegalLine from './LegalLine';
import SagaText from './SagaText';
import { balancePrintedLines, resetPrintedLines } from './printedLineBreaks';
import {
  AFTERMATH_LINE_HEIGHT,
  PRINTED_AFTERMATH_SIZES,
  PRINTED_HALF_BOX_SIZES,
  PRINTED_RULES_SIZES,
  afterPrintedRulesFit,
  beforePrintedRulesFit,
  printedRulesBoxFits,
  printedRulesInkFits,
} from './printedTextFit';
import {
  chooseEvolutionSplit,
  EVOLUTION_TEXT_ATTRIBUTE,
  fitEvolutionText,
} from './evolutionTextFit';
import { CARD_ZOOM_ATTRIBUTE, fitAtDesignSize, layOutAtDesignSize } from './designSizeLayout';
import {
  getAdventureMainframe,
  getAdventurePinline,
  getAdventurePt,
  getAdventureRulesLeft,
  getAdventureRulesRight,
  getBlack,
  getBorderlessMainframe,
  getColorMainframe,
  getCrown,
  getCrownFloatingExtendedArtFix,
  getEldAlternateAdventureMainframe,
  getEldAlternateAdventurePinline,
  getEldAlternateAdventureRulesLeft,
  getExtendedMainframe,
  getFallbackCover,
  getHybridMainframe,
  getHybridLevelColor,
  getHybridPtColor,
  getHoloStamp,
  getTwoColorHoloStamp,
  getInnerCrown,
  getInventionMainframe,
  getInventionPt,
  getLandMainframe,
  getLandRulesPart,
  getLandTitlePart,
  getLandTypePart,
  getLevelerLevelPart,
  getLevelerPt,
  getLevelerRules,
  getNicknameTitle,
  getOmenMainframe,
  getOmenPinline,
  getOmenRulesLeft,
  getPinline,
  getPrepareMainframe,
  getPreparePinline,
  getPrepareRulesRight,
  getPt,
  getRarityIcon,
  getRulesPart,
  getSagaHoloStamp,
  getSagaMainframe,
  getSagaParts,
  getTitlePart,
  getTokenLandTypePart,
  getTokenMainframe,
  getTypePart,
  hasHoloStamp,
} from './assetLoader';
import { injectForText, injectManaIcons, isBulletText } from '../../utils/injectUtils';
import { formatCardText } from '../../utils/formatCardText';
import { getCoverImageSrc } from '../../utils/cover';
import ImageLoader from '../ImageLoader/ImageLoader';
import getCoverFitClass from './getCoverFitClass';
import useFitWhenLaidOut from './useFitWhenLaidOut';
import BasicLandCardRender from './BasicLandCardRender';
import InvocationCardRender from './InvocationCardRender';
import getRarityCode from '../../utils/getRarityCode';
import parseStats from '../../utils/parseStats';
import formatCollectorLine from '../../utils/formatCollectorLine';
import PlaneswalkerCardRender from './PlaneswalkerCardRender';
import FlavourText from './FlavourText';
import { PT_BOX_ATTRIBUTE, PtCutout, wrapAroundPtBox } from './ptCutout';
import getLandColor, { resolveColorIdentity } from '../../utils/getLandColor.ts';

interface TemplatingCardRenderProps {
  artStyle?: BasicLandArtStyles | CardArtStyles;
  name: string;
  rarity: RarityType;
  creator?: string;
  cardID: string;
  manaCost: string;
  legendary?: boolean;
  vehicle?: boolean;
  nickname?: string;
  cardTypes: CardType[];
  cardSubTypes?: string;
  basicLandType?: BasicLandType;
  cardText: string[];
  cardStats?: string;
  level1Indicator?: string;
  level2Indicator?: string;
  level1Text?: string[];
  level2Text?: string[];
  level1Stats?: string;
  level2Stats?: string;
  levelSplit?: EvolutionSplit;
  tokenColors?: ColorType[];
  colorIdentity?: ColorType[];
  flavourText?: string;
  // The spell half of an Adventure card (rendered into the left box).
  adventureName?: string;
  adventureCost?: string;
  adventureText?: string[];
  adventureType?: AdventureType;
  // The spell half of an Omen card (rendered into the left box, which shares
  // the adventure frame geometry).
  omenName?: string;
  omenCost?: string;
  omenText?: string[];
  omenType?: OmenType;
  // The spell half of a Prepared card (rendered into the right box — the
  // adventure/omen left-box geometry mirrored across the frame centerline).
  prepareName?: string;
  prepareCost?: string;
  prepareText?: string[];
  prepareType?: PreparedType;
  // The second half of an Aftermath card (the turned bottom half of the frame).
  aftermathName?: string;
  aftermathCost?: string;
  aftermathText?: string[];
  aftermathType?: AftermathType;
  aftermathCover?: string;
  aftermathCoverFit?: CoverFit;
  flavourAuthor?: string;
  cover?: string;
  coverFit?: CoverFit;
  backFace?: boolean;
  collectionNumber: number;
  collectionSize: number;
  containerWidth?: number;
}

// Leading of the text in a Prepared frame's half-width boxes (Emeritus of
// Truce, 2026: 52px line pitch at 52.8px).
const HALF_BOX_LINE_HEIGHT = 0.985;

const LEVEL_SPLIT_CLASSES: Partial<Record<EvolutionSplit, string>> = {
  [EvolutionSplit.TallBase]: styles.tallBase,
  [EvolutionSplit.TallLevel]: styles.tallLevel,
};

interface EvolutionTextProps {
  text: string[];
  keyPrefix: string;
  name: string;
  mechanics: React.ContextType<typeof MechanicsContext>;
  children?: React.ReactNode;
}

/** One of an evolution card's text boxes; `fitEvolutionText` sizes them together. */
const EvolutionText = ({ text, keyPrefix, name, mechanics, children }: EvolutionTextProps) => (
  <div
    className={`${styles.textWrap} ${styles.printedLevelerText}`}
    {...{ [EVOLUTION_TEXT_ATTRIBUTE]: '' }}
  >
    <div>
      {text.map((val, i) => (
        <p
          key={`${keyPrefix}-${i}`}
          className={isBulletText(val) ? styles.bulletText : undefined}
          style={val.trimStart().startsWith('--') ? { marginLeft: '0.5em' } : undefined}
        >
          {injectForText(val, name, mechanics)}
        </p>
      ))}
      {children}
    </div>
  </div>
);

const TemplatingCardRender = (rawProps: TemplatingCardRenderProps) => {
  // Token references ("Create two [Token: 1/1 blue Rogue].") are written out from the token
  // cards before anything measures or renders the text.
  const tokenCards = useContext(TokenCardsContext);
  const { cardText: rawCardText, level1Text: rawLevel1Text, level2Text: rawLevel2Text } = rawProps;
  const { adventureText: rawAdventureText, omenText: rawOmenText } = rawProps;
  const { prepareText: rawPrepareText, aftermathText: rawAftermathText } = rawProps;
  const textFields = useMemo(
    () =>
      expandFaceTokenReferences(
        {
          cardText: rawCardText,
          level1Text: rawLevel1Text,
          level2Text: rawLevel2Text,
          adventureText: rawAdventureText,
          omenText: rawOmenText,
          prepareText: rawPrepareText,
          aftermathText: rawAftermathText,
        },
        tokenCards,
      ),
    [
      rawCardText,
      rawLevel1Text,
      rawLevel2Text,
      rawAdventureText,
      rawOmenText,
      rawPrepareText,
      rawAftermathText,
      tokenCards,
    ],
  );
  const cardRenderProps: TemplatingCardRenderProps = { ...rawProps, ...textFields };
  const { legendary, vehicle, nickname, cardTypes, basicLandType, rarity } = cardRenderProps;
  const { name, manaCost, cardStats, cover, creator } = cardRenderProps;
  const { level1Indicator, level2Indicator, level1Text, level2Text, level1Stats, level2Stats } =
    cardRenderProps;
  const chosenSplit = getEvolutionSplit(cardRenderProps.levelSplit);
  const { cardText, flavourText = '', flavourAuthor, cardID } = cardRenderProps;
  const { adventureName, adventureCost, adventureText, adventureType } = cardRenderProps;
  const { omenName, omenCost, omenText, omenType } = cardRenderProps;
  const { prepareName, prepareCost, prepareText, prepareType } = cardRenderProps;
  const { aftermathName, aftermathCost, aftermathText, aftermathType } = cardRenderProps;
  const { aftermathCover, aftermathCoverFit } = cardRenderProps;
  const { backFace, collectionNumber, collectionSize } = cardRenderProps;
  const { containerWidth = CARD_WIDTH, coverFit } = cardRenderProps;
  const isAftermath = cardTypes.includes(CardType.Aftermath);
  const isSaga = cardTypes.includes(CardType.Saga);
  // The Aftermath and Saga frames only exist in the Regular art style.
  const artStyle = isAftermath || isSaga ? CardArtStyles.Regular : cardRenderProps.artStyle;

  const mechanics = useContext(MechanicsContext);

  // The mana cost (rendered top-right) and the title share the same row, so a
  // wider cost must leave the title less room. Measure the cost box and shrink
  // the title's available width accordingly; TextResize then scales the title
  // text down to fit. Falls back to the CSS width when there is no mana cost.
  const costRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const [titleWidth, setTitleWidth] = useState<number>();
  // The P/T box image that has loaded; the rules text wraps around it once its size is known.
  const [loadedPt, setLoadedPt] = useState<string | null>(null);

  useLayoutEffect(() => {
    const titleEl = titleRef.current;
    if (!titleEl) return undefined;

    const GAP = 30; // design-space px gap between the title and the mana cost

    const compute = () => {
      const costEl = costRef.current;
      if (!costEl) {
        setTitleWidth(undefined);
        return;
      }
      // Both elements are absolutely positioned inside the unscaled 1500px card
      // frame, so offsetLeft/offsetWidth are in the same design coordinate space
      // regardless of the card's render scale.
      const available = costEl.offsetLeft - titleEl.offsetLeft - GAP;
      setTitleWidth(Math.max(0, available));
    };

    compute();

    const costEl = costRef.current;
    if (!costEl) return undefined;
    // Recompute when the cost box reflows (e.g. once the mana font loads).
    const observer = new ResizeObserver(() => compute());
    observer.observe(costEl);
    return () => observer.disconnect();
  }, [manaCost, backFace, cardTypes]);

  // An evolution card's rules box and level boxes share one printed font
  // size (see evolutionTextFit). Fitting measures the rendered boxes, so it
  // reruns when anything that changes their content or size changes, and when
  // fonts load.
  const cardRef = useRef<HTMLDivElement>(null);
  const evolutionFitKey = useRef<string | null>(null);
  const evolutionFitMechanics = useRef<typeof mechanics | null>(null);
  const [autoSplit, setAutoSplit] = useState(EvolutionSplit.Even);
  const levelSplit = chosenSplit === EvolutionSplit.Auto ? autoSplit : chosenSplit;
  const isEvolutionCard = cardTypes.includes(CardType.Evolution);
  const evolutionKey = isEvolutionCard
    ? JSON.stringify([
        name,
        cardTypes,
        vehicle,
        cardText,
        flavourText,
        flavourAuthor,
        level1Text,
        level2Text,
        level1Indicator,
        level2Indicator,
        chosenSplit,
        // Line breaks are pinned per zoom (see designSizeLayout).
        containerWidth,
      ])
    : null;

  // Skipped while the card isn't laid out, and run once it is (see useFitWhenLaidOut).
  const fitEvolution = useFitWhenLaidOut(cardRef, () => {
    const card = cardRef.current;
    if (!card || evolutionKey === null) return;
    const boxes = Array.from(card.querySelectorAll<HTMLElement>(`[${EVOLUTION_TEXT_ATTRIBUTE}]`));
    layOutAtDesignSize(boxes, () => {
      if (chosenSplit === EvolutionSplit.Auto && !hasSecondLevel({ level2Indicator, level2Text })) {
        // Rendering applies the same classes once the state is updated.
        const split = chooseEvolutionSplit(boxes, candidate => {
          Object.entries(LEVEL_SPLIT_CLASSES).forEach(([key, className]) =>
            card.classList.toggle(className, key === candidate),
          );
        });
        setAutoSplit(split);
      }
      fitEvolutionText(boxes);
    });
    evolutionFitKey.current = evolutionKey;
    evolutionFitMechanics.current = mechanics;
  });

  useLayoutEffect(() => {
    if (
      evolutionKey !== null &&
      (evolutionFitKey.current !== evolutionKey || evolutionFitMechanics.current !== mechanics)
    ) {
      fitEvolution();
    }
  });

  useLayoutEffect(() => {
    const { fonts } = document;
    if (!isEvolutionCard || !fonts?.addEventListener) return undefined;
    const onFontsLoaded = () => fitEvolution();
    fonts.addEventListener('loadingdone', onFontsLoaded);
    return () => fonts.removeEventListener?.('loadingdone', onFontsLoaded);
  }, [isEvolutionCard, fitEvolution]);

  const stripCoverValue = (value?: string) => getCoverImageSrc(value);

  const parsedCover = stripCoverValue(cover);
  const isLand = cardTypes.includes(CardType.Land);
  const isBasicLand = cardTypes.includes(CardType.BasicLand);
  const isPlaneswalker = cardTypes.includes(CardType.Planeswalker);
  const isEnchantment = cardTypes.includes(CardType.Enchantment);
  const isArtifact = cardTypes.includes(CardType.Artifact);
  const isCreature = cardTypes.includes(CardType.Creature);
  const isAdventure = cardTypes.includes(CardType.Adventure);
  const isOmen = cardTypes.includes(CardType.Omen);
  const isPrepared = cardTypes.includes(CardType.Prepared);
  const isEvolution = cardTypes.includes(CardType.Evolution);
  // Its frame has room for the P/T box, which a Vehicle has too.
  const isSagaCreature = isSaga && (isCreature || (isArtifact && !!vehicle));
  // The Alternate Art art style is an adventure-specific showcase: it swaps
  // every adventure asset (frame, pinline, rules-left, pt) for its alternate
  // variant set.
  const isAlternateArt = isAdventure && artStyle === CardArtStyles.EldAlternateArt;
  const isToken = cardTypes.includes(CardType.Token);
  const isInvention = artStyle === CardArtStyles.Invention;

  if (isBasicLand) {
    let landType: BasicLandType = BasicLandType.Plains;
    if (basicLandType && (Object.values(BasicLandType) as string[]).includes(basicLandType)) {
      landType = basicLandType;
    }

    let landArtStyle = BasicLandArtStyles.Regular;
    if (artStyle) {
      Object.keys(BasicLandArtStyles).forEach(key => {
        // @ts-ignore
        if (BasicLandArtStyles[key] === artStyle) {
          // @ts-ignore
          landArtStyle = BasicLandArtStyles[key];
        }
      });
    }

    return (
      <BasicLandCardRender
        artStyle={landArtStyle}
        landType={landType}
        cardID={cardID}
        creator={creator}
        collectionNumber={collectionNumber}
        collectionSize={collectionSize}
        cover={parsedCover}
        coverFit={coverFit}
        containerWidth={containerWidth}
      />
    );
  }

  if (artStyle === CardArtStyles.Invocation) {
    return <InvocationCardRender {...cardRenderProps} cover={parsedCover} />;
  }

  if (isPlaneswalker) {
    return <PlaneswalkerCardRender {...cardRenderProps} cover={parsedCover} />;
  }

  const resizeFactor = (width: number) => {
    return width / CARD_WIDTH;
  };

  const getHeight = (width: number) => {
    return resizeFactor(width) * CARD_HEIGHT;
  };

  const isNickname = nickname != null && nickname.length > 0 && artStyle != CardArtStyles.Invention;

  // Tokens take their colors from the explicit tokenColors selection; a token
  // without a selection is colorless. The mana cost is never used for tokens.
  const tokenFaceColors = isToken ? cardRenderProps.tokenColors : undefined;
  const manaColor = getColor(isToken ? '' : manaCost, tokenFaceColors);
  const textIdentityColors =
    !manaCost && (!isToken || isLand)
      ? resolveColorIdentity(cardText, cardRenderProps.colorIdentity)
      : undefined;
  const textColor = textIdentityColors ? getColor('', textIdentityColors) : undefined;
  let color = textColor?.color ?? manaColor.color;
  const allColors = textColor?.allColors ?? manaColor.allColors;
  const orderedCost = manaColor.orderedCost;
  const hexColor = textColor?.hexColor ?? manaColor.hexColor;
  // The adventure's left rules box belongs to the adventure spell, so its color
  // derives from the adventureCost when set; the pinline (which spans the whole
  // frame), right box, and mainframe keep using the card's own manaCost.
  const adventureColors =
    isAdventure && adventureCost ? getColor(adventureCost).allColors : undefined;
  // The omen's left rules box belongs to the omen spell, so its color derives
  // from the omenCost when set — exactly like the adventure's left box.
  const omenColors = isOmen && omenCost ? getColor(omenCost).allColors : undefined;
  // The prepare's right rules box belongs to the prepare spell, so its color
  // derives from the prepareCost when set — mirroring the adventure/omen left
  // boxes across the centerline. The pinline (which spans the whole frame) and
  // the mainframe keep using the card's own manaCost.
  const prepareColors = isPrepared && prepareCost ? getColor(prepareCost).allColors : undefined;
  let landColors: ColorType[] = [];
  if (isLand) {
    landColors = textColor?.allColors ?? getLandColor(cardText);
    if (landColors.length === 0) {
      color = ColorType.Colorless;
    } else if (landColors.length === 1) {
      color = landColors[0];
    } else {
      color = ColorType.Gold;
    }
  }
  // A two-color card paid with hybrid mana only gets a two-color frame instead of
  // gold. Only the regular and extended frames have these assets. It stays
  // ColorType.Gold everywhere else, e.g. in the collection filters.
  const isHybridFrame =
    manaColor.isTwoColorHybrid &&
    !isLand &&
    !isToken &&
    !isInvention &&
    !isAdventure &&
    !isOmen &&
    !isPrepared &&
    !isAftermath &&
    !isSaga &&
    artStyle !== CardArtStyles.Borderless;
  const ptColor = isHybridFrame ? getHybridPtColor(allColors) : color;
  let mainframe;
  // The token frame's name banner is dark except on white tokens, which print the name in black.
  // Tokens in other frames (extended, borderless) color the name like other cards.
  let tokenNameOnDark = false;
  let pt = getPt(
    ptColor,
    isArtifact,
    vehicle,
    isNickname,
    artStyle === CardArtStyles.Borderless,
    isLand,
    isEvolution,
  );
  // The omen / adventure / prepare pinlines belong to the Regular art style;
  // the Extended style carves the generic extended pinlines instead. A missing
  // artStyle counts as Regular, like everywhere else in this component.
  // (Prepared has only the Regular style.)
  const isRegularArtStyle = !artStyle || artStyle === CardArtStyles.Regular;
  let pinline =
    // isEvolution
    // ? getLevelerPinline(allColors)
    // :
    isAlternateArt
      ? getEldAlternateAdventurePinline(isLand ? landColors : allColors)
      : isOmen && isRegularArtStyle
        ? getOmenPinline(isLand ? landColors : allColors)
        : isPrepared && isRegularArtStyle
          ? getPreparePinline(isLand ? landColors : allColors)
          : isAdventure && isRegularArtStyle
            ? getAdventurePinline(isLand ? landColors : allColors)
            : getPinline(isLand ? landColors : allColors, isArtifact, artStyle, isToken);
  const adventureRulesLeft = isAlternateArt
    ? getEldAlternateAdventureRulesLeft(isLand ? landColors : (adventureColors ?? allColors))
    : isAdventure
      ? getAdventureRulesLeft(isLand ? landColors : (adventureColors ?? allColors))
      : '';
  const omenRulesLeft = isOmen
    ? getOmenRulesLeft(isLand ? landColors : (omenColors ?? allColors))
    : '';
  // The prepare's right rules box mirrors the adventure/omen left boxes across
  // the centerline; its color follows the prepareCost, like theirs.
  const prepareRulesRight = isPrepared
    ? getPrepareRulesRight(isLand ? landColors : (prepareColors ?? allColors))
    : '';
  const adventureRulesRight =
    isAdventure && (artStyle === CardArtStyles.Extended || artStyle === CardArtStyles.Borderless)
      ? getAdventureRulesRight(isLand ? landColors : allColors)
      : '';
  let titlePart = isLand
    ? getLandTitlePart(landColors)
    : getTitlePart(allColors, isArtifact, isToken, isHybridFrame);
  let typePart = isLand
    ? isToken
      ? getTokenLandTypePart()
      : getLandTypePart(landColors)
    : getTypePart(allColors, isArtifact, isToken, isHybridFrame);
  let rulesPart = isEvolution
    ? getLevelerRules(allColors)
    : isLand
      ? isToken
        ? getRulesPart(landColors, isArtifact, true)
        : getLandRulesPart(landColors)
      : getRulesPart(allColors, isArtifact, isToken);
  if (isAdventure || isOmen || isPrepared || isEvolution) {
    rulesPart = '';
  }
  // AftermathFrame draws the parts of both halves, and a Saga's are one image.
  const sagaParts = isSaga && !isLand ? getSagaParts(allColors, isSagaCreature) : '';
  if (isAftermath || isSaga) {
    pinline = sagaParts;
    titlePart = '';
    typePart = '';
    rulesPart = '';
  }

  // if (isEvolution) {
  //   mainframe = getColorMainframe(color, isEnchantment, isArtifact, vehicle);
  //   titlePart = '';
  //   typePart = '';
  // } else
  if (isAlternateArt) {
    mainframe = getEldAlternateAdventureMainframe(color);
    pt = getAdventurePt(color);
  } else if (artStyle === CardArtStyles.Extended) {
    mainframe =
      isHybridFrame && !isArtifact
        ? getHybridMainframe(allColors, isEnchantment, true)
        : getExtendedMainframe(color, isLand, isArtifact, vehicle, isEnchantment);
    typePart = '';
    // The two-color token name plate is carved from the token frame and does
    // not fit the extended frame.
    if (isToken) titlePart = '';
  } else if (artStyle === CardArtStyles.Borderless) {
    mainframe = getBorderlessMainframe(color, isLand, isArtifact, isNickname);
    titlePart = '';
    typePart = '';
    rulesPart = '';
  } else if (isSaga) {
    mainframe = getSagaMainframe(color, { isCreature: isSagaCreature, isArtifact, isLand });
  } else if (isInvention) {
    mainframe = getInventionMainframe(color, isArtifact);
    pt = getInventionPt();
  } else if (isToken) {
    mainframe = getTokenMainframe(color, isArtifact, isLand);
    tokenNameOnDark = color !== ColorType.White;
  } else if (isLand) {
    mainframe = getLandMainframe(color, artStyle);
  } else if (isAdventure) {
    mainframe = getAdventureMainframe(color, isEnchantment);
  } else if (isOmen) {
    mainframe = getOmenMainframe(color, isEnchantment);
  } else if (isPrepared) {
    mainframe = getPrepareMainframe(color, isEnchantment);
  } else if (isHybridFrame && !isArtifact) {
    mainframe = getHybridMainframe(allColors, isEnchantment);
  } else {
    mainframe = getColorMainframe(color, isEnchantment, isArtifact, vehicle);
  }

  // Rares and mythics carry the holo stamp in the bottom border. Tokens and the
  // full-bleed Invention showcase have none. Two-color frames fade their
  // pinline from one color into the other under the stamp and the bump runs
  // through that fade (2026 prints); other borderless cards and Aftermath cards
  // show only the oval.
  const isBorderless = artStyle === CardArtStyles.Borderless;
  const showsHoloStamp = hasHoloStamp(rarity) && !isToken && !isInvention;
  const twoColorHoloStamp =
    showsHoloStamp && !isLand && pinline && (!isSaga || isSagaCreature)
      ? getTwoColorHoloStamp(allColors, isBorderless ? 'borderless' : 'regular')
      : null;
  // Below the type line of a Saga that isn't a creature, on its own bump.
  const isSagaHoloStamp = isSaga && !isSagaCreature;
  const singleHoloStamp = isSagaHoloStamp
    ? getSagaHoloStamp()
    : getHoloStamp(color, isArtifact, isLand, isBorderless || isAftermath);
  const holoStamp = showsHoloStamp ? (twoColorHoloStamp ?? singleHoloStamp) : null;
  const isPlainHoloStamp = (isBorderless || isAftermath) && !twoColorHoloStamp;

  // The full-width M15 rules box, typeset like print (see printedTextFit).
  const isPrintedRulesText = !(
    isAdventure ||
    isOmen ||
    isPrepared ||
    isAftermath ||
    isEvolution ||
    isToken
  );

  // Rules text metrics. The Prepared frame's half-width boxes are typeset like
  // print as well, on their own size steps; the Adventure and Omen boxes keep
  // the generic fit.
  let rulesMaxFontSize = 76;
  let rulesLineHeight = 0.97;
  let rulesSizeSteps: number[] | undefined;
  if (isPrintedRulesText) {
    rulesSizeSteps = PRINTED_RULES_SIZES;
  } else if (isPrepared) {
    [rulesMaxFontSize] = PRINTED_HALF_BOX_SIZES;
    rulesLineHeight = HALF_BOX_LINE_HEIGHT;
    rulesSizeSteps = PRINTED_HALF_BOX_SIZES;
  } else if (isAftermath) {
    [rulesMaxFontSize] = PRINTED_AFTERMATH_SIZES;
    rulesLineHeight = AFTERMATH_LINE_HEIGHT;
    rulesSizeSteps = PRINTED_AFTERMATH_SIZES;
  } else if (isAdventure || isOmen) {
    rulesMaxFontSize = 50;
    rulesLineHeight = 1.1;
  }

  let rulesTextClass = '';
  let beforeRulesFit: ((el: HTMLDivElement) => void) | undefined;
  let afterRulesFit: ((el: HTMLDivElement) => void) | undefined;
  if (isPrintedRulesText) {
    rulesTextClass = styles.printedRulesText;
    beforeRulesFit = beforePrintedRulesFit;
    afterRulesFit = afterPrintedRulesFit;
  } else if (isAftermath) {
    rulesTextClass = styles.aftermathRules;
    beforeRulesFit = resetPrintedLines;
    afterRulesFit = balancePrintedLines;
  }

  const black = getBlack();
  let crownBlack: ReactElement | null = null;
  let crownExtendedArtFix: ReactElement | null = null;
  let crown: ReactElement | null = null;
  let crown2: ReactElement | null = null;
  let crownInner: ReactElement | null = null;
  // The Alternate Art adventure style shows no crown at all: no regular
  // crown, no Nyx inner crown and no crown backing plate.
  if (legendary && !isInvention && !isAlternateArt) {
    const isFullArt =
      artStyle == CardArtStyles.Borderless || artStyle == CardArtStyles.Extended || isToken;
    const crownImagePath = getCrown(
      color,
      isFullArt,
      isLand,
      isArtifact,
      isNickname,
      isLand ? landColors : allColors,
    );
    crown = (
      <ImageLoader
        src={typeof crownImagePath === 'string' ? crownImagePath : crownImagePath.highRes}
        lowResSrc={typeof crownImagePath === 'string' ? undefined : crownImagePath.lowRes}
        className={isFullArt || isNickname ? styles.crownFloating : styles.crown}
      />
    );

    if (isNickname && !isFullArt) {
      const crownImagePath2 = getCrown(
        color,
        false,
        isLand,
        isArtifact,
        false,
        isLand ? landColors : allColors,
      );
      crown2 = (
        <ImageLoader
          src={typeof crownImagePath2 === 'string' ? crownImagePath2 : crownImagePath2.highRes}
          lowResSrc={typeof crownImagePath2 === 'string' ? undefined : crownImagePath2.lowRes}
          className={styles.crown}
        />
      );
    }

    if (artStyle == CardArtStyles.Extended) {
      crownExtendedArtFix = (
        <ImageLoader
          src={getCrownFloatingExtendedArtFix()}
          className={styles.crownExtendedArtFix}
        />
      );
    }
    if (artStyle != CardArtStyles.Borderless) {
      crownBlack = <ImageLoader src={black} className={styles.crownBlack} />;
    }
    if (isEnchantment) {
      crownInner = (
        <ImageLoader src={getInnerCrown(color, isArtifact)} className={styles.crownInner} />
      );
    }
  }

  const hasStats: boolean = isCreature || (isArtifact && !!vehicle);

  const levelColors = isHybridFrame ? [getHybridLevelColor(allColors)] : allColors;
  const levelerLevelMid =
    isEvolution && level1Indicator ? getLevelerLevelPart('mid', levelColors, isEnchantment) : null;
  const levelerLevelBottom =
    isEvolution && level2Indicator
      ? getLevelerLevelPart('bottom', levelColors, isEnchantment)
      : null;

  const hasSecondEvolution = isEvolution && hasSecondLevel({ level2Indicator, level2Text });
  // Evolution cards with stats always render the level P/T; an empty level P/T shows as 0/0.
  const showLevelSpecificPt = isEvolution && hasStats;
  // The rules text wraps around the P/T box where it reaches into the rules box.
  const wrapsAroundPt = (isCreature || (isArtifact && vehicle)) && !!pt && !isEvolution;

  return (
    <div style={{ height: `${getHeight(containerWidth)}px` }}>
      <div
        id={`card-id-${cardID}`}
        {...{ [CARD_ZOOM_ATTRIBUTE]: '' }}
        style={{
          // `zoom` (not `transform: scale`) lays the card out at its real size, so
          // edges and text snap to device pixels instead of being resampled.
          zoom: resizeFactor(containerWidth),
        }}
      >
        <div
          ref={cardRef}
          style={{
            width: `${CARD_WIDTH}px`,
            height: `${CARD_HEIGHT}px`,
          }}
          className={`
            ${styles.cardRender}
            ${styles.m15}
            ${artStyle === CardArtStyles.Borderless && styles.borderless}
            ${artStyle === CardArtStyles.EldAlternateArt && styles.eldAlternateArt}
            ${color === ColorType.Gold && styles.gold}
            ${isToken && styles.token}
            ${isInvention && styles.invention}
            ${isNickname && styles.nicknameFrame}
            ${isEnchantment && styles.enchantment}
            ${isEvolution && styles.evolution}
            ${isAftermath && styles.aftermath}
            ${isSaga && styles.saga}
            ${isSagaCreature && styles.sagaCreature}
            ${!hasSecondEvolution && styles.hasNoSecondEvolution}
            ${isEvolution && !hasSecondEvolution && LEVEL_SPLIT_CLASSES[levelSplit]}
            ${isLand && styles.land}
            ${isArtifact && styles.artifact}
            ${artStyle === CardArtStyles.Extended && styles.extended}
            ${color === ColorType.Colorless && styles.colorless}
            ${hasStats && styles.hasStats}
          `}
        >
          <ImageLoader
            src={parsedCover || getFallbackCover()}
            alt="cover"
            className={`${styles.cover} ${getCoverFitClass(styles, coverFit)} card-cover`}
          />

          {isAftermath ? (
            <>
              <AftermathFrame
                color={color}
                colors={isLand ? landColors : allColors}
                hexColor={hexColor}
                isLand={isLand}
              />
              <AftermathHalf
                cardID={cardID}
                color={color}
                colors={isLand ? landColors : allColors}
                hexColor={hexColor}
                aftermathName={aftermathName}
                aftermathCost={aftermathCost}
                aftermathText={aftermathText}
                aftermathType={aftermathType}
                aftermathCover={aftermathCover}
                aftermathCoverFit={aftermathCoverFit}
              />
            </>
          ) : (
            <ImageLoader
              src={typeof mainframe === 'string' ? mainframe : mainframe.highRes}
              lowResSrc={typeof mainframe === 'string' ? undefined : mainframe.lowRes}
              className={`${styles.mainframe} ${
                isToken ? styles.tokenMainframe : isInvention ? styles.inventionMainframe : ''
              }`}
              fallBackColor={artStyle !== CardArtStyles.Borderless ? hexColor : undefined}
            />
          )}

          {titlePart ? <img className={styles.titlePart} src={titlePart} alt="" /> : null}
          {typePart ? <img className={styles.typePart} src={typePart} alt="" /> : null}
          {rulesPart ? <img className={styles.rulesPart} src={rulesPart} alt="" /> : null}

          {pinline ? <img className={styles.pinline} src={pinline} alt="" /> : null}

          {holoStamp ? (
            <img
              className={`${styles.holoStamp} ${isPlainHoloStamp ? styles.holoStampPlain : ''} ${
                isSagaHoloStamp ? styles.sagaHoloStamp : ''
              }`}
              src={holoStamp}
              alt=""
              data-testid="holo-stamp"
            />
          ) : null}

          {adventureRulesLeft ? (
            <img className={styles.adventureRulesLeft} src={adventureRulesLeft} alt="" />
          ) : null}
          {omenRulesLeft ? (
            <img className={styles.omenRulesLeft} src={omenRulesLeft} alt="" />
          ) : null}
          {prepareRulesRight ? (
            <img className={styles.prepareRulesRight} src={prepareRulesRight} alt="" />
          ) : null}
          {adventureRulesRight ? (
            <img className={styles.adventureRulesRight} src={adventureRulesRight} alt="" />
          ) : null}

          {/* The adventure spell renders into the frame's left box (see the
              SCSS for the measured coordinates); each part only appears when
              its data is set. */}
          {isAdventure && adventureName ? (
            <div className={styles.adventureName}>{formatCardText(adventureName)}</div>
          ) : null}
          {isAdventure && adventureCost ? (
            <div className={styles.adventureCost}>
              {injectManaIcons(getColor(adventureCost).orderedCost, true)}
            </div>
          ) : null}
          {isAdventure && adventureType ? (
            <div className={styles.adventureTypeLine}>
              {formatCardText(`${adventureType} — Adventure`)}
            </div>
          ) : null}
          {isAdventure && adventureText && adventureText.length > 0 ? (
            <div className={styles.adventureText}>
              <TextResize
                defaultFontSize={42}
                maxFontSize={50}
                minFontSize={28}
                lineHeight={1.1}
                layout={fitAtDesignSize}
                className={styles.textWrap}
              >
                <div>
                  {adventureText.map((val, i) => (
                    <p
                      key={`adventure-text-${cardID}-${i}`}
                      className={isBulletText(val) ? styles.bulletText : undefined}
                      style={val.trimStart().startsWith('--') ? { marginLeft: '0.5em' } : undefined}
                    >
                      {injectForText(val, name, mechanics)}
                    </p>
                  ))}
                </div>
              </TextResize>
            </div>
          ) : null}

          {/* The omen spell renders into the frame's left box. The omen frame
              shares the adventure frame geometry (their measured rules-left
              masks align), so the adventure SCSS classes are reused for the
              box positions; each part only appears when its data is set. */}
          {isOmen && omenName ? (
            <div className={styles.omenName}>{formatCardText(omenName)}</div>
          ) : null}
          {isOmen && omenCost ? (
            <div className={styles.omenCost}>
              {injectManaIcons(getColor(omenCost).orderedCost, true)}
            </div>
          ) : null}
          {isOmen && omenType ? (
            <div className={styles.omenTypeLine}>{formatCardText(`${omenType} — Omen`)}</div>
          ) : null}
          {isOmen && omenText && omenText.length > 0 ? (
            <div className={styles.omenText}>
              <TextResize
                defaultFontSize={42}
                maxFontSize={50}
                minFontSize={28}
                lineHeight={1.1}
                layout={fitAtDesignSize}
                className={styles.textWrap}
              >
                <div>
                  {omenText.map((val, i) => (
                    <p
                      key={`omen-text-${cardID}-${i}`}
                      className={isBulletText(val) ? styles.bulletText : undefined}
                      style={val.trimStart().startsWith('--') ? { marginLeft: '0.5em' } : undefined}
                    >
                      {injectForText(val, name, mechanics)}
                    </p>
                  ))}
                </div>
              </TextResize>
            </div>
          ) : null}

          {/* The prepare spell renders into the frame's RIGHT box: the prepare
              frame geometry is the adventure/omen left-box geometry mirrored
              across the centerline, so it needs its own SCSS classes (the
              adventure/omen classes position the left box); each part only
              appears when its data is set. The type line renders the plain
              prepareType — no "– Prepared" suffix (user decision). */}
          {isPrepared && prepareName ? (
            <div className={styles.prepareName}>
              {/* Shrinks a long spell name so it stays clear of the spell's cost. */}
              <TextResize defaultFontSize={58} maxFontSize={58} minFontSize={34}>
                {formatCardText(prepareName)}
              </TextResize>
            </div>
          ) : null}
          {isPrepared && prepareCost ? (
            <div className={styles.prepareCost}>
              {injectManaIcons(getColor(prepareCost).orderedCost, true)}
            </div>
          ) : null}
          {isPrepared && prepareType ? (
            <div className={styles.prepareTypeLine}>{formatCardText(prepareType)}</div>
          ) : null}
          {isPrepared && prepareText && prepareText.length > 0 ? (
            <div className={styles.prepareText}>
              <TextResize
                defaultFontSize={42}
                maxFontSize={PRINTED_HALF_BOX_SIZES[0]}
                minFontSize={36}
                lineHeight={HALF_BOX_LINE_HEIGHT}
                fixedSpacing
                sizeSteps={PRINTED_HALF_BOX_SIZES}
                layout={fitAtDesignSize}
                className={styles.textWrap}
              >
                <div>
                  {prepareText.map((val, i) => (
                    <p
                      key={`prepare-text-${cardID}-${i}`}
                      className={isBulletText(val) ? styles.bulletText : undefined}
                      style={val.trimStart().startsWith('--') ? { marginLeft: '0.5em' } : undefined}
                    >
                      {injectForText(val, name, mechanics)}
                    </p>
                  ))}
                </div>
              </TextResize>
            </div>
          ) : null}

          {isNickname && !crown && (
            <ImageLoader
              src={getNicknameTitle(color, isArtifact, isLand, isLand ? landColors : allColors)}
              className={styles.nickname}
            />
          )}
          {crownBlack}
          {crownExtendedArtFix}
          {crown2}
          {crown}
          {crownInner}

          <ImageLoader
            src={getRarityIcon(rarity)}
            alt=""
            className={`${styles.rarity} ${isToken ? styles.tokenRarity : ''}`}
          />

          {isEvolution ? (
            <>
              {level1Text?.length || level1Indicator ? (
                <div className={`${styles.text} ${styles.levelerText} ${styles.levelerLevel1Text}`}>
                  <div className={styles.levelerLevel1TextBackground}></div>
                  {level1Text?.length ? (
                    <EvolutionText
                      text={level1Text}
                      keyPrefix={`level-1-text-${cardID}`}
                      name={name}
                      mechanics={mechanics}
                    />
                  ) : null}
                </div>
              ) : null}
              {levelerLevelMid ? (
                <ImageLoader src={levelerLevelMid} className={styles.levelerLevelMid} />
              ) : null}
              {level1Indicator ? (
                <div className={`${styles.levelerIndicator} ${styles.levelerIndicatorMid}`}>
                  {level1Indicator}
                </div>
              ) : null}
              {showLevelSpecificPt && (
                <>
                  <img
                    className={`${styles.levelerPt} ${styles.pt} ${styles.levelerPtMid}`}
                    src={getLevelerPt(ptColor, isArtifact, vehicle, 'mid')}
                    alt=""
                  />
                  <div className={`${styles.stats} ${styles.levelerStatsMid}`}>
                    {`${parseStats(level1Stats?.trim()).power}/${parseStats(level1Stats?.trim()).toughness}`}
                  </div>
                </>
              )}
              {hasSecondEvolution && (
                <>
                  {level2Text?.length || level2Indicator ? (
                    <div
                      className={`${styles.text} ${styles.levelerText} ${styles.levelerLevel2Text}`}
                    >
                      <div className={styles.levelerLevel2TextBackground}></div>
                      {level2Text?.length ? (
                        <EvolutionText
                          text={level2Text}
                          keyPrefix={`level-2-text-${cardID}`}
                          name={name}
                          mechanics={mechanics}
                        />
                      ) : null}
                    </div>
                  ) : null}
                  {levelerLevelBottom ? (
                    <ImageLoader src={levelerLevelBottom} className={styles.levelerLevelBottom} />
                  ) : null}
                  {level2Indicator ? (
                    <div className={`${styles.levelerIndicator} ${styles.levelerIndicatorBottom}`}>
                      {level2Indicator}
                    </div>
                  ) : null}
                  {showLevelSpecificPt && (
                    <>
                      <img
                        className={`${styles.levelerPt} ${styles.pt} ${styles.levelerPtBottom}`}
                        src={getLevelerPt(ptColor, isArtifact, vehicle, 'bottom')}
                        alt=""
                      />
                      <div className={`${styles.stats} ${styles.levelerStatsBottom}`}>
                        {`${parseStats(level2Stats?.trim()).power}/${parseStats(level2Stats?.trim()).toughness}`}
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          ) : null}

          {(isCreature || (isArtifact && vehicle)) && (
            <div>
              {pt ? (
                <img
                  className={`${showLevelSpecificPt ? `${styles.levelerPt} ${styles.levelerPtTop}` : ''} ${styles.pt}`}
                  src={pt}
                  alt=""
                  {...{ [PT_BOX_ATTRIBUTE]: '' }}
                  onLoad={() => setLoadedPt(pt)}
                />
              ) : null}
              <div
                className={`${styles.stats} ${showLevelSpecificPt ? styles.levelerStatsTop : ''}`}
              >
                {`${parseStats(cardStats).power}/${parseStats(cardStats).toughness}`}
              </div>
            </div>
          )}

          {!isLand && !isToken && !backFace && (
            <div ref={costRef} className={`${styles.cost} ${isToken ? styles.tokenCost : ''}`}>
              {injectManaIcons(orderedCost, true)}
            </div>
          )}

          <div
            ref={titleRef}
            className={`${styles.title} ${isToken ? styles.tokenTitle : ''} ${
              tokenNameOnDark ? styles.tokenTitleOnDark : ''
            }`}
            style={titleWidth !== undefined ? { width: `${titleWidth}px` } : undefined}
          >
            <TextResize defaultFontSize={80} maxFontSize={80} minFontSize={40}>
              {formatCardText(name)}
            </TextResize>
          </div>
          {isNickname && <div className={styles.nicknameText}>{formatCardText(nickname)}</div>}
          <div className={`${styles.type} ${isToken ? styles.tokenType : ''}`}>
            <TextResize defaultFontSize={68} maxFontSize={68} minFontSize={38}>
              {formatCardText(formatTypeLine(cardRenderProps as unknown as CardFaceInterface))}
            </TextResize>
          </div>

          {isSaga ? (
            <SagaText
              cardID={cardID}
              name={name}
              cardText={cardText}
              isCreature={isSagaCreature}
              flavourText={flavourText}
              flavourAuthor={flavourAuthor}
              containerWidth={containerWidth}
            />
          ) : (
            <div
              className={`${styles.text} ${isToken ? styles.tokenText : ''} ${
                isAdventure ? styles.adventureRightText : ''
              } ${isOmen ? styles.omenRightText : ''} ${isPrepared ? styles.prepareLeftText : ''} ${
                isAftermath ? styles.aftermathUprightText : ''
              } ${isEvolution ? styles.levelerText : ''}`}
            >
              {/* Printed M15 rules text is 9pt MPlantin (≈76px in the 1500px design
                  space) with ≈0.985 leading at full size and ≈0.97 once it had to shrink;
                  it only shrinks when the text overflows, and then keeps that leading and
                  the paragraph gaps, as print does. Shrunk sizes come in 0.25pt steps and
                  the last line's ink keeps clear of the box bottom (printedTextFit). */}
              {isEvolution ? (
                <EvolutionText
                  text={cardText}
                  keyPrefix={`card-text-${cardID}`}
                  name={name}
                  mechanics={mechanics}
                >
                  <FlavourText
                    name={name}
                    flavourText={flavourText}
                    flavourAuthor={flavourAuthor}
                  />
                </EvolutionText>
              ) : (
                <TextResize
                  defaultFontSize={42}
                  maxFontSize={rulesMaxFontSize}
                  minFontSize={isAftermath ? 28 : 38}
                  lineHeight={rulesLineHeight}
                  fullSizeLineHeight={isPrintedRulesText ? 0.985 : undefined}
                  fixedSpacing={!(isAdventure || isOmen)}
                  sizeSteps={rulesSizeSteps}
                  boxFits={isPrintedRulesText ? printedRulesBoxFits : undefined}
                  fits={isPrintedRulesText ? printedRulesInkFits : undefined}
                  beforeFit={beforeRulesFit}
                  reflow={wrapsAroundPt ? wrapAroundPtBox : undefined}
                  afterFit={afterRulesFit}
                  layout={fitAtDesignSize}
                  className={`${styles.textWrap} ${rulesTextClass}`}
                >
                  <div>
                    {wrapsAroundPt && (
                      <PtCutout placement={loadedPt === pt ? `${artStyle}|${pt}` : null} />
                    )}
                    {cardText.map((val, i) => (
                      <p
                        key={`card-text-${cardID}-${i}`}
                        className={isBulletText(val) ? styles.bulletText : undefined}
                        style={
                          val.trimStart().startsWith('--') ? { marginLeft: '0.5em' } : undefined
                        }
                      >
                        {injectForText(val, name, mechanics)}
                      </p>
                    ))}
                    <FlavourText
                      name={name}
                      flavourText={flavourText}
                      flavourAuthor={flavourAuthor}
                    />
                  </div>
                </TextResize>
              )}
            </div>
          )}

          <div className={styles.collectionBlock}>
            {formatCollectorLine(collectionNumber, getRarityCode(rarity))}
          </div>
          <div className={styles.collectionBlock2}>
            MFS &#x2022; EN
            <span className={styles.brush}>
              <Mana symbol="artist-nib" />
            </span>
            <span className={styles.artist}>{creator}</span>
          </div>
          <div
            className={
              (isCreature || (isArtifact && vehicle) || isEvolution) && !isAftermath
                ? styles.copyrightStats
                : styles.copyright
            }
          >
            <LegalLine />
          </div>
        </div>
      </div>
    </div>
  );
};

export const NonMemoCardRender = TemplatingCardRender;

export default React.memo(TemplatingCardRender);
