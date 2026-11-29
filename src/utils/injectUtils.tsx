import React from 'react';
// @ts-ignore
import { Mana } from '../components/Mana/Mana';
import MechanicInterface from '../interfaces/MechanicInterface';
import { getColor } from './cardToColor';
import { formatCardText, smartPunctuation } from './formatCardText';

export const BULLET_PREFIX = /^\s*(?:\*(?=\s)|-(?!-))\s*/;

export const isBulletText = (line: string) => BULLET_PREFIX.test(line);

export const injectForText = (line: string, cardName: string, mechanics: MechanicInterface[]) => {
  const bulletPrefix = line.match(BULLET_PREFIX);
  const text = bulletPrefix ? `• ${line.slice(bulletPrefix[0].length)}` : line;

  return injectManualLineBreaks(
    formatCardText(text, part =>
      injectManaIcons(
        // Mechanics go first: long dashes split the text, which would break up [Mechanic -- ref].
        injectName(
          injectLongDash(
            protectMechanicReferences(injectMechanics(part, mechanics, cardName), mechanics),
          ),
          cardName,
        ),
      ),
    ),
  );
};

const injectManualLineBreaks = (text: React.ReactNode): React.ReactNode => {
  const process = (part: React.ReactNode): React.ReactNode[] => {
    if (Array.isArray(part)) return part.flatMap(process);
    if (typeof part !== 'string') {
      return part == null ? [] : [part];
    }

    const lines = part.split(/\\n/);
    return lines.flatMap((line, index) => [
      ...(index ? [<br key={`line-break-${index}`} />] : []),
      ...(line ? [line] : []),
    ]);
  };

  const result = process(text);
  return result.length === 1 && typeof result[0] === 'string' ? result[0] : result;
};

export const injectForFlavour = (line: string, cardName: string) => {
  return injectManualLineBreaks(formatCardText(line, part => injectName(part, cardName)));
};

interface InjectFunc {
  (
    text: (string | JSX.Element) | (string | JSX.Element)[],
    toReplace: RegExp,
    toInject: JSX.Element | string,
    toInjectClose?: JSX.Element | string,
    style?: InjectStyle,
  ): (string | JSX.Element)[];
}

enum InjectStyle {
  NONE,
  ITALIC,
}

// React requires a unique key on every element that is rendered as part of an
// array (including arrays nested inside other elements' children). The inject
// helpers build arrays of mixed strings/JSX elements, so key them recursively
// before rendering.
type InjectValue = string | JSX.Element | InjectValue[];

const injectKeys = (value: InjectValue | InjectValue[]): InjectValue | InjectValue[] => {
  if (!Array.isArray(value)) return value;

  return value.map((elem, index) => {
    if (Array.isArray(elem)) {
      return injectKeys(elem);
    }
    if (React.isValidElement(elem)) {
      const { children } = elem.props as { children?: InjectValue | InjectValue[] };
      if (Array.isArray(children)) {
        return React.cloneElement(
          elem,
          { key: String(index) },
          injectKeys(children) as JSX.Element,
        );
      }
      return React.cloneElement(elem, { key: String(index) });
    }
    return elem;
  });
};

interface InjectionConfig {
  toReplace: RegExp;
  toInject: JSX.Element | string;
  toInjectClose?: JSX.Element | string;
  style?: InjectStyle;
}

const injectDomElement: InjectFunc = (
  text,
  toReplace,
  toInject,
  toInjectClose,
  style = InjectStyle.NONE,
) => {
  const workingArray: (string | JSX.Element)[] = [];
  if (Array.isArray(text)) {
    text.forEach(t => workingArray.push(t));
  } else {
    workingArray.push(text);
  }

  const resultArray: (string | JSX.Element)[] = [];

  workingArray.forEach(elem => {
    if (React.isValidElement(elem)) {
      resultArray.push(elem);
      return;
    }

    if (typeof elem === 'string') {
      const wrap = (obj: string | JSX.Element) => {
        if (style === InjectStyle.ITALIC) {
          return <span style={{ fontStyle: 'italic' }}>{obj}</span>;
        }
        return obj;
      };

      const splitArray = elem.split(toReplace);
      for (let i = 0; i < splitArray.length - 1; i += 1) {
        resultArray.push(splitArray[i]);
        if (toInjectClose && i % 2 === 1) {
          resultArray.push(wrap(toInjectClose));
        } else {
          resultArray.push(wrap(toInject));
        }
      }

      resultArray.push(splitArray[splitArray.length - 1]);
    }
  });

  return injectKeys(resultArray) as (string | JSX.Element)[];
};

export const injectWithConfig = (
  text: (string | JSX.Element) | (string | JSX.Element)[],
  config: InjectionConfig | InjectionConfig[],
) => {
  let workingArray = text;

  if (!Array.isArray(config))
    return injectDomElement(
      workingArray,
      config.toReplace,
      config.toInject,
      config.toInjectClose,
      config.style,
    );

  config.forEach(c => {
    workingArray = injectDomElement(
      workingArray,
      c.toReplace,
      c.toInject,
      c.toInjectClose,
      c.style,
    );
  });

  return workingArray;
};

/**
 * Static regex/symbol table for mana icons. The `toReplace` patterns never
 * change, so they are allocated once at module load instead of on every call
 * (this function runs for every card-text line on every render). Only the
 * injected `<Mana>` element depends on the per-call `shadow` flag, so the JSX
 * is built lazily in `injectManaIcons`.
 */
interface ManaSymbolConfig {
  toReplace: RegExp;
  symbol: string;
  cost: boolean;
}

const MANA_SYMBOL_CONFIG: ManaSymbolConfig[] = [
  { toReplace: /{[wW]}/, symbol: 'w', cost: true },
  { toReplace: /{[uU]}/, symbol: 'u', cost: true },
  { toReplace: /{[bB]}/, symbol: 'b', cost: true },
  { toReplace: /{[rR]}/, symbol: 'r', cost: true },
  { toReplace: /{[gG]}/, symbol: 'g', cost: true },
  { toReplace: /{[cC]}/, symbol: 'c', cost: true },
  { toReplace: /{[pP]}/, symbol: 'p', cost: true },
  { toReplace: /{[wW][pP]}|{[pP][wW]}/, symbol: 'wp', cost: true },
  { toReplace: /{[uU][pP]}|{[pP][uU]}/, symbol: 'up', cost: true },
  { toReplace: /{[bB][pP]}|{[pP][bB]}/, symbol: 'bp', cost: true },
  { toReplace: /{[rR][pP]}|{[pP][rR]}/, symbol: 'rp', cost: false },
  { toReplace: /{[gG][pP]}|{[pP][gG]}/, symbol: 'gp', cost: true },
  { toReplace: /{2[wW]}|{[wW]2}/, symbol: '2w', cost: true },
  { toReplace: /{2[uU]}|{[uU]2}/, symbol: '2u', cost: true },
  { toReplace: /{2[bB]}|{[bB]2}/, symbol: '2b', cost: true },
  { toReplace: /{2[rR]}|{[rR]2}/, symbol: '2r', cost: true },
  { toReplace: /{2[gG]}|{[gG]2}/, symbol: '2g', cost: true },
  { toReplace: /{[sS]}/, symbol: 's', cost: true },
  { toReplace: /{[xX]}/, symbol: 'x', cost: true },
  { toReplace: /{[yY]}/, symbol: 'y', cost: true },
  { toReplace: /{[zZ]}/, symbol: 'z', cost: true },
  { toReplace: /{[wW][uU]}|{[uU][wW]}/, symbol: 'wu', cost: true },
  { toReplace: /{[wW][bB]}|{[bB][wW]}/, symbol: 'wb', cost: true },
  { toReplace: /{[bB][uU]}|{[uU][bB]}/, symbol: 'ub', cost: true },
  { toReplace: /{[rR][uU]}|{[uU][rR]}/, symbol: 'ur', cost: true },
  { toReplace: /{[bB][rR]}|{[rR][bB]}/, symbol: 'br', cost: true },
  { toReplace: /{[bB][gG]}|{[gG][bB]}/, symbol: 'bg', cost: true },
  { toReplace: /{[rR][gG]}|{[gG][rR]}/, symbol: 'rg', cost: true },
  { toReplace: /{[wW][rR]}|{[rR][wW]}/, symbol: 'rw', cost: true },
  { toReplace: /{[wW][gG]}|{[gG][wW]}/, symbol: 'gw', cost: true },
  { toReplace: /{[uU][gG]}|{[gG][uU]}/, symbol: 'gu', cost: true },
  { toReplace: /{[tT]}/, symbol: 'tap', cost: true },
  { toReplace: /{[uU][tT]}|{[tT][uU]}/, symbol: 'untap', cost: true },
  ...Array.from({ length: 21 }, (_unused, i) => ({
    toReplace: new RegExp(`\\{${i}\\}`),
    symbol: `${i}`,
    cost: true,
  })),
];

const ANCHORED_MANA_SYMBOLS = MANA_SYMBOL_CONFIG.map(
  ({ toReplace }) => new RegExp(`^(?:${toReplace.source})$`),
);
// Loyalty costs in rules text ({+1}, {-x}) and the symbol guide's {loy+5} codes.
const LOYALTY_SYMBOL = /^\{(?:loy[+-]?|[+-])(?:x|\d+)\}$/i;

/** Whether a {…} token is rendered as an icon (mana, tap/untap or loyalty) rather than as text. */
export const isKnownSymbol = (symbol: string) =>
  LOYALTY_SYMBOL.test(symbol) || ANCHORED_MANA_SYMBOLS.some(pattern => pattern.test(symbol));

// Tap/untap and unrecognized tokens separate mana runs, just like ordinary text.
const CONSECUTIVE_MANA_SYMBOLS = new RegExp(
  `(?:${MANA_SYMBOL_CONFIG.filter(({ symbol }) => symbol !== 'tap' && symbol !== 'untap')
    .map(({ toReplace }) => toReplace.source)
    .join('|')}){2,}`,
  'g',
);

const MANA_COST_TOKENS = /\{[^{}]+\}|[^{}]+/g;

/**
 * Rewrites a mana cost like "2{b}" to "{2}{b}", which the statistics and filters need. A cost
 * with stray braces or an unknown symbol is returned as is, since the renderer can't show it.
 */
export const normalizeManaCost = (manaCost: string): string => {
  if (!manaCost) return manaCost;

  const tokens = manaCost.match(MANA_COST_TOKENS) ?? [];
  // The tokens skip stray braces, so they only add up to the cost if there are none.
  if (tokens.join('') !== manaCost) return manaCost;

  const symbols = tokens.map(token => (token.startsWith('{') ? token : `{${token}}`));
  const isKnown = symbols.every(symbol =>
    MANA_SYMBOL_CONFIG.some(({ toReplace }) => toReplace.test(symbol)),
  );
  return isKnown ? symbols.join('') : manaCost;
};

export const injectManaIcons = (
  text: string | JSX.Element | (string | JSX.Element)[],
  shadow?: boolean,
) => {
  const config: InjectionConfig[] = MANA_SYMBOL_CONFIG.map(({ toReplace, symbol, cost }) => ({
    toReplace,
    toInject: <Mana symbol={symbol} cost={cost} shadow={shadow} />,
  }));

  const orderedText = (Array.isArray(text) ? text : [text]).map(part =>
    typeof part === 'string'
      ? part.replace(CONSECUTIVE_MANA_SYMBOLS, run => getColor(run).orderedCost)
      : part,
  );

  return injectWithConfig(orderedText, config);
};

/**
 * Planeswalker loyalty icons never depend on any argument, so the entire
 * config (regexes and JSX) is allocated once at module load.
 */
const PLANESWALKER_ICON_CONFIG: InjectionConfig[] = [
  {
    toReplace: /{\+x}/,
    toInject: <i className="ms ms-loyalty-up ms-loyalty-x" />,
  },
  {
    toReplace: /{-x}/,
    toInject: <i className="ms ms-loyalty-down ms-loyalty-x" />,
  },
  ...Array.from({ length: 21 }).flatMap((_unused, i) => [
    {
      toReplace: new RegExp(`{\\+${i}}`),
      toInject: <i className={`ms ms-loyalty-${i} ms-loyalty-up`} />,
    },
    {
      toReplace: new RegExp(`{\\-${i}}`),
      toInject: <i className={`ms ms-loyalty-${i} ms-loyalty-down`} />,
    },
  ]),
];

export const injectPlaneswalkerIcons = (text: string | JSX.Element | (string | JSX.Element)[]) => {
  return injectWithConfig(text, PLANESWALKER_ICON_CONFIG);
};

export const injectName = (text: string | JSX.Element | (string | JSX.Element)[], name: string) => {
  return injectWithConfig(text, {
    toReplace: /~/,
    toInject: <>{formatCardText(name)}</>,
  });
};

export const injectQuotationMarks = (text: string | JSX.Element | (string | JSX.Element)[]) => {
  return (Array.isArray(text) ? text : [text]).map(part =>
    typeof part === 'string' ? smartPunctuation(part) : part,
  );
};

export const injectLongDash = (text: string | JSX.Element | (string | JSX.Element)[]) => {
  return injectWithConfig(text, {
    // Spaces around the dash are kept as typed: "Ward--Pay" gives "Ward—Pay" like print,
    // "choose one -- " keeps its spaces.
    toReplace: /--/,
    toInject: '—',
  });
};

const protectMechanicReferences = (
  text: string | JSX.Element | (string | JSX.Element)[],
  mechanics: MechanicInterface[],
) => {
  const names = mechanics
    .map(mechanic => mechanic.name.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  const mechanicReference = names.length ? `(?:${names.join('|')})\\s+[-+]?\\d+(?=\\s|\\.|$)` : '';
  const numberedPhrase = `[\\p{L}]+\\s+[-+]?\\d+(?=\\s)`;
  const numberedSentence = `[\\p{L}]+\\s+[-+]?\\d+\\.`;
  const reference = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${[mechanicReference, numberedPhrase, numberedSentence]
      .filter(Boolean)
      .join('|')})(?![\\p{L}\\p{N}_])`,
    'giu',
  );
  const protect = (part: string): string | JSX.Element | (string | JSX.Element)[] => {
    const result: (string | JSX.Element)[] = [];
    let lastIndex = 0;
    for (const match of part.matchAll(reference)) {
      const index = match.index ?? 0;
      if (index > lastIndex) result.push(part.slice(lastIndex, index));
      result.push(
        <span key={`${index}-${match[0]}`} style={{ whiteSpace: 'nowrap' }}>
          {match[0]}
        </span>,
      );
      lastIndex = index + match[0].length;
    }
    if (!result.length) return part;
    if (lastIndex < part.length) result.push(part.slice(lastIndex));
    return result;
  };

  return (Array.isArray(text) ? text : [text]).flatMap(part =>
    typeof part === 'string' ? protect(part) : [part],
  );
};

export const injectMechanics = (
  text: string | JSX.Element | (string | JSX.Element)[],
  mechanics: MechanicInterface[],
  cardName = '',
) => {
  const arr: (string | JSX.Element)[] = Array.isArray(text) ? text : [text];

  const result: (string | JSX.Element)[] = [];
  arr.forEach(elem => {
    if (typeof elem !== 'string') {
      result.push(elem);
      return;
    }

    const lines = elem.split(/(\[.*\])/).filter(line => line.length > 0);
    lines.forEach(line => {
      if (line.indexOf('[') === -1 || line.indexOf(']') === -1) {
        result.push(line);
        return;
      }
      const usedMechanic = mechanics.find(
        mechanic => line.indexOf(mechanic.name) !== -1 && !mechanic.name.match(/^\s*$/),
      );
      if (!usedMechanic) {
        result.push(line);
        return;
      }
      const rawRef = line
        .replace(usedMechanic.name, '')
        .replace(/\[|\]/g, '')
        .replace(/\}\s+\{/g, '}{')
        .trim();
      // Only a dash in front of the name means "reminder only": in [Modular -1] it's part of the ref.
      const isReminderOnly = rawRef === '-' || /^\[\s*-/.test(line);
      const refWithDash = isReminderOnly ? rawRef.replace(/^-\s*/, '') : rawRef;
      const hasLongDash = refWithDash.startsWith('--');
      const ref = hasLongDash ? refWithDash.replace(/^--\s*/, '') : refWithDash;
      const injectedRef = usedMechanic.description.replace(/\{ref\}/g, ref);
      const parsedDescription = formatCardText(injectedRef, part =>
        injectManaIcons(injectName(injectLongDash(part), cardName)),
      );
      // The reminder text and its parentheses are italic, as printed on real cards.
      const reminder = <span style={{ fontStyle: 'italic' }}>({parsedDescription})</span>;
      if (isReminderOnly) {
        result.push(reminder);
        return;
      }
      // A ref starting with -- joins name and ref with an unspaced em dash: [Flashback -- {2}{W}]
      // gives "Flashback—{2}{W}". A -- later in the ref ([Flashback foo -- bar]) keeps its
      // spaces as typed, as injectLongDash renders it afterwards.
      const prefix = hasLongDash ? `${usedMechanic.name}—` : `${usedMechanic.name} `;
      result.push(`${prefix}${ref ? `${ref} ` : hasLongDash ? ' ' : ''}`);
      result.push(reminder);
    });
  });

  return injectKeys(result) as (string | JSX.Element)[];
};
