# Draft Simulator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a three-round, eight-player draft simulator in which the user selects 45 cards while seven bots draft automatically.

**Architecture:** Keep draft state and bot decisions in a pure utility module so rotation, eligibility, and scoring are deterministic and testable. Add a modal that owns the interactive draft session and displays the current pack and the user’s sorted pool, then expose it through the existing collection actions in both desktop and mobile apps.

**Tech Stack:** TypeScript, React 19, Ant Design 6, Vitest, existing `CardInterface`, `openSamplePack`, `cardToColor`, and mana-cost utilities.

**Spec:** Approved draft simulator design in the conversation.

## Global Constraints

- Use the existing visible collection as the draft card pool, matching the current sample-pack flow.
- A draft has 3 rounds, 8 players, 15 picks per round, and 24 opened packs.
- The user must select one card before a pick advances; bots pick automatically.
- Rotate clockwise in rounds 1 and 3 and counter-clockwise in round 2.
- Bots prefer two colors, choose highest rarity among eligible cards, allow colorless cards freely, and allow multicolored cards only after they have each required color.
- From round 2 onward, bots prefer creatures while fewer than 60% of their cards are creatures; otherwise they fall back to a random available card.
- The modal’s user pool is sorted by converted mana cost, then color, then name.
- Draft cards remain local to the simulator and are not saved to the collection.
- Follow existing React/context, Ant Design, CSS-module, and accessibility patterns; do not add state-management dependencies.

## Review Focus

- Packs with fewer than 15 draftable cards must still complete without crashing or blocking the user.
- Colorless and multicolored cards must obey their distinct bot eligibility rules.
- Rarity ties and color-count ties must not make bot selection unstable or throw.
- The final pick must produce exactly 45 user cards and close/complete cleanly.
- Desktop and mobile launch paths must pass the same pool and preserve modal usability.

### Task 1: Draft engine and bot policy

**Files:**
- Create: `src/utils/draftSimulator.ts`
- Test: `src/utils/draftSimulator.test.ts`

**Interfaces:**
- Consumes: `CardInterface[]`, `openSamplePack`, `cardToColor`, `CardType`, `ColorType`, and `RarityType`.
- Produces:
  - `DraftDirection = 'clockwise' | 'counter-clockwise'`
  - `DraftRound = 1 | 2 | 3`
  - `DraftState` containing round, pick, direction, eight player packs, user picks, bot picks, and completion state.
  - `createDraft(cards: CardInterface[], allCards?: CardInterface[], random?: () => number): DraftState`
  - `selectUserCard(state: DraftState, cardUuid: string, random?: () => number): DraftState`
  - `getBotPick(pack: CardInterface[], drafted: CardInterface[], round: DraftRound, random?: () => number): CardInterface | undefined`
  - `getSortedDraftCards(cards: CardInterface[]): CardInterface[]`

- [ ] **Step 1: Write failing tests** for:
  - three rounds and eight newly generated packs per round;
  - clockwise and counter-clockwise pack rotation;
  - rejecting a UUID not in the user’s pack;
  - bot rarity priority and two-color pile preference;
  - colorless cards always being eligible;
  - multicolored cards being eligible only when every required color exists in the bot pool;
  - round-two creature preference below 60%;
  - fallback to random when no preferred candidate exists;
  - CMC/color/name ordering;
  - completion after 45 user selections.

- [ ] **Step 2: Run the focused test file and verify it fails** because the draft engine does not exist.

- [ ] **Step 3: Implement the pure engine** in `src/utils/draftSimulator.ts`.
  Use eight players indexed with the user at index zero; after the user selects, let bots select from their current packs, remove all selected cards, rotate the remaining packs by the round direction, and open the next round’s packs when the current round reaches 15 picks. Use `openSamplePack` for each pack and preserve a supplied random function for repeatable tests.

- [ ] **Step 4: Run the focused tests and verify they pass.**

- [ ] **Step 5: Commit the engine and tests.**

### Task 2: Draft simulator modal

**Files:**
- Create: `src/components/DraftSimulator/DraftSimulatorModal.tsx`
- Create: `src/components/DraftSimulator/DraftSimulatorModal.module.scss`
- Test: `src/components/DraftSimulator/DraftSimulatorModal.test.tsx`

**Interfaces:**
- Consumes: `DraftState`, `createDraft`, `selectUserCard`, and `getSortedDraftCards` from Task 1; `cards`, optional `allCards`, `open`, `onClose`, and optional `mobile` props.
- Produces: an accessible modal with selectable current-pack cards, round/pick/direction progress, remaining-card information, sorted user pool, restart, and completion state.

- [ ] **Step 1: Write failing component tests** for opening a draft, requiring a card selection, displaying progress and direction, showing the user pool sorted by CMC/color/name, restarting, and reaching a completed 45-card state.

- [ ] **Step 2: Run the focused component tests and verify they fail.**

- [ ] **Step 3: Implement the modal** using the existing card rendering and hover-preview patterns from `SamplePackModal`; load uploaded image slots as the sample-pack UI does. Render each current-pack card as an accessible button/list item, disable advancement until a card is selected, and use `destroyOnHidden` so a fresh session is created when reopened.

- [ ] **Step 4: Run the focused component tests and verify they pass.**

- [ ] **Step 5: Commit the modal and tests.**

### Task 3: Collection action and app integration

**Files:**
- Modify: `src/components/CollectionActions/CollectionActions.tsx`
- Modify: `src/App.tsx`
- Modify: `src/MobileApp.tsx`
- Test: `src/components/CollectionActions/CollectionActions.test.tsx` or the nearest existing action/component test coverage

**Interfaces:**
- Consumes: the modal from Task 2 and the existing `visibleCollection`/`mergedCollection` data flow.
- Produces: an explicit “Draft simulator” action available on desktop and mobile, opening the modal with the same collection pool used by the sample-pack action.

- [ ] **Step 1: Write failing integration tests** for rendering the action, invoking it, and mounting the modal with the visible collection and merged collection.

- [ ] **Step 2: Run the focused integration tests and verify they fail.**

- [ ] **Step 3: Add an optional `onOpenDraftSimulator` callback to `CollectionActions`, add the button beside the sample-pack action, add local modal state in `App` and `MobileApp`, and render the modal with `visibleCollection` and `mergedCollection`.**

- [ ] **Step 4: Run the focused integration tests and the existing app tests.**

- [ ] **Step 5: Commit the integration changes.**

### Task 4: Full verification and review

**Files:**
- Modify only files required by failures found during verification.

- [ ] **Step 1: Run `npm test`.**

- [ ] **Step 2: Run `npm run lint`.**

- [ ] **Step 3: Run `npm run build`.**

- [ ] **Step 4: Review the diff for unintended collection mutations, inaccessible controls, and desktop/mobile divergence; fix any issues and rerun the affected checks.**
