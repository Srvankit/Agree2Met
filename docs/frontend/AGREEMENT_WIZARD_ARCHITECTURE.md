# Agree2Met — Agreement Creation Wizard Architecture (UI Phase 6)

## 1. Design Strategy
Preserves 100% of the battle-tested business logic, 3-path optimistic-locking conflict resolution modal, AI clause drafting/explanation triggers, autosave (`expectedRowVersion`), mandatory `finalConfirmed` send guard, and Phase 1 static test contracts in [`client/src/pages/Wizard.jsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Wizard.jsx), while elevating the shell, progress navigation, save telemetry, typography, spacing, and live preview panel into the flagship **Precision Legal Workspace** design system.

## 2. Modular Workflow Components (`client/src/components/workflow/`)
- **`WizardStepper.tsx`:**
  - Desktop/tablet: horizontal step bar with completed checkmarks, active indigo step (`aria-current="step"`), and click-to-revisit limited strictly to `idx <= maxReachedStep`.
  - Mobile (`< 640px`): compact `X. Stage · Step X of 6` label paired with an indigo progress bar.
- **`DraftSaveIndicator.tsx`:** Accessible `role="status"` `aria-live="polite"` pill reflecting real persistence state (`Saving…`, `All changes saved`, `Conflict detected`, `Failed to save — Retry`).

## 3. Draft Persistence, Unsaved-Change Protection & Conflict Recovery
- Tracks `dirty` state across every `change()` mutation; clears strictly after successful autosave or explicit save.
- Registers a `beforeunload` warning while `dirty === true` so accidental tab closes do not silently drop edits.
- Preserves HTTP `409 CONFLICT` **3-path Conflict Resolution Modal**:
  1. *Keep my version as new draft* (forks edits into a fresh draft).
  2. *Reload latest…* (requires explicit discard confirmation).
  3. *Overwrite server version…* (requires explicit confirmation showing server version/clauses being replaced).
- No sensitive agreement content is introduced into new browser storage keys.

## 4. Validation & Finalization Guards
- Steps enforce inline validation before advancing (verified visually when blank Party 2 name blocked progression from Step 2 → Step 3).
- Finalization preserves hard double guard: `if (actionType === 'SEND' && !finalConfirmed)` AND `disabled={sending || !finalConfirmed}` AND `checked={finalConfirmed}`.
