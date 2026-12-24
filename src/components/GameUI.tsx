import { useCallback, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { BIOMES, DIFFICULTIES, DIFFICULTY_ORDER, MAX_HEARTS, QUARTIERS } from "../game/constants";
import type { HudState, TouchAction, UIManager } from "../game/UIManager";

const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, "0")}`;
};

function SleighIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 56 36" fill="none" aria-hidden>
      <path d="M6 6c0 11 7 18 18 18h24l-3.5-7H26c-7 0-11-4-11-11z" fill="#ff2a2a" stroke="#7a0f0f" strokeWidth="1.5" />
      <path d="M2 30c10 3 38 3 49 0" stroke="#ffd700" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M49 30c4.5-.5 6.5-3 6.5-7.5" stroke="#ffd700" strokeWidth="3.2" strokeLinecap="round" />
      <rect x="22" y="9" width="8" height="8" rx="1" fill="#39ff14" stroke="#ffd700" strokeWidth="1.2" />
      <rect x="31" y="11" width="7" height="7" rx="1" fill="#b026ff" stroke="#ffd700" strokeWidth="1.2" />
      <path d="M12 24v6M40 24v6" stroke="#ffd700" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function Heart({ full }: { full: boolean }) {
  return (
    <svg className={`hx-heart ${full ? "full" : "empty"}`} viewBox="0 0 24 24" aria-hidden>
      <path
        d="M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.7 4.5c2 0 3.5 1.1 4.3 2.4.8-1.3 2.3-2.4 4.3-2.4 3.7 0 5.8 3.8 4.3 7.3C19.5 16.4 12 21 12 21z"
        fill={full ? "#0b0814" : "none"}
        stroke={full ? "#b026ff" : "#5b5f7a"}
        strokeWidth="1.6"
        strokeDasharray={full ? undefined : "2.5 2"}
        strokeLinejoin="round"
      />
      {full && <path d="M7 8.2c.8-1 2-1.3 3-.8" stroke="#d99bff" strokeWidth="1.2" strokeLinecap="round" fill="none" />}
    </svg>
  );
}

const SEGMENTS = [
  { label: "Ville", at: 0 },
  { label: "Forêt", at: 25 },
  { label: "Montagne", at: 50 },
  { label: "Lac", at: 75 },
  { label: "Aube", at: 100 },
];

function TouchControls({ ui }: { ui: UIManager }) {
  const bind = (action: TouchAction) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        /* pointeur synthetique sans capture : le bouton reste utilisable */
      }
      ui.handlers.touch(action, true);
    },
    onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      ui.handlers.touch(action, false);
    },
    onPointerCancel: () => ui.handlers.touch(action, false),
    onLostPointerCapture: () => ui.handlers.touch(action, false),
    onContextMenu: (event: ReactMouseEvent) => event.preventDefault(),
  });
  return (
    <div className="hx-touch-controls" aria-label="Commandes tactiles">
      <div className="hx-touch-pad" role="group" aria-label="Piloter le balai">
        <button type="button" className="hx-touch-btn up" aria-label="Monter" {...bind("up")}>
          <span aria-hidden>▲</span>
        </button>
        <button type="button" className="hx-touch-btn left" aria-label="Aller a gauche" {...bind("left")}>
          <span aria-hidden>◀</span>
        </button>
        <button type="button" className="hx-touch-btn right" aria-label="Aller a droite" {...bind("right")}>
          <span aria-hidden>▶</span>
        </button>
        <button type="button" className="hx-touch-btn down" aria-label="Descendre" {...bind("down")}>
          <span aria-hidden>▼</span>
        </button>
      </div>
      <div className="hx-touch-actions">
        <button type="button" className="hx-touch-btn fire" aria-label="Tirer" {...bind("fire")}>
          <span aria-hidden>✦</span>
          <b>Tirer</b>
        </button>
        <button type="button" className="hx-touch-btn boost" aria-label="Boost magique" {...bind("boost")}>
          <span aria-hidden>⚡</span>
          <b>Boost</b>
        </button>
      </div>
    </div>
  );
}

export function Hud({ ui, hud }: { ui: UIManager; hud: HudState }) {
  const crossRef = useCallback((el: HTMLDivElement | null) => ui.bindCrosshair(el), [ui]);
  const lockRef = useCallback(
    (el: HTMLDivElement | null) => {
      ui.bindLock(el, el ? (el.querySelector(".hx-lock-label") as HTMLElement | null) : null);
    },
    [ui],
  );
  const C = 2 * Math.PI * 40;
  const mana = Math.max(0, Math.min(100, hud.mana));
  const hpPct = Math.max(0, Math.min(100, (hud.santaHp / hud.santaMaxHp) * 100));
  const hpLow = hpPct <= 25;
  return (
    <div className={`hx-hud ${hud.boosting ? "boosting" : ""}`}>
      {hud.boosting && <div className="hx-speedlines" />}
      {hud.screen === "playing" && <TouchControls ui={ui} />}
      {hud.hurtId > 0 && <div key={`h${hud.hurtId}`} className="hx-flash hurt" />}
      {hud.healId > 0 && <div key={`g${hud.healId}`} className="hx-flash heal" />}

      {/* barre de bouclier du Père Noël */}
      <div className={`hx-boss ${hpLow ? "low" : ""} ${hud.quartierLocked ? "locked" : ""}`}>
        <SleighIcon className="hx-boss-icon" />
        <div className="hx-boss-col">
          <div className="hx-boss-label">
            <span>Bouclier de Noël</span>
            <b>
              {Math.ceil(hud.santaHp)} / {hud.santaMaxHp}
            </b>
          </div>
          <div
            className="hx-boss-bar"
            role="progressbar"
            aria-label="Bouclier de Noël"
            aria-valuemin={0}
            aria-valuemax={hud.santaMaxHp}
            aria-valuenow={Math.ceil(hud.santaHp)}
          >
            {[0, 1, 2, 3].map((index) => {
              const seg = Math.max(0, Math.min(1, (hpPct - index * 25) / 25));
              return (
                <div key={index} className="hx-boss-seg">
                  <div className="hx-boss-fill" style={{ width: `${seg * 100}%` }} />
                </div>
              );
            })}
          </div>
          <div className="hx-boss-phase">
            Quartier {hud.quartier + 1} · {QUARTIERS[hud.quartier]?.attackLabel ?? ""}
            {hud.quartierLocked ? " · verrouillé" : ""}
          </div>
        </div>
      </div>

      {/* score + temps */}
      <div className="hx-score">
        <div className="hx-score-label">Score</div>
        <div className="hx-score-value">{hud.score.toLocaleString("fr-FR")}</div>
        <div className="hx-score-time">{fmtTime(hud.time)}</div>
        {hud.combo > 1 && (
          <div key={`c${hud.combo}`} className="hx-combo">
            COMBO ×{hud.combo}
          </div>
        )}
      </div>

      {/* progression du trajet */}
      <div className="hx-track">
        <div className="hx-track-title">{BIOMES[hud.biome]?.name}</div>
        <div className="hx-track-bar">
          <div className="hx-track-fill" style={{ width: `${hud.progress * 100}%` }} />
          {SEGMENTS.slice(1, 4).map((s) => (
            <span key={s.label} className="hx-track-mark" style={{ left: `${s.at}%` }} />
          ))}
          <div className="hx-track-witch" style={{ left: `${hud.progress * 100}%` }}>
            ✦
          </div>
        </div>
        <div className="hx-track-labels">
          {SEGMENTS.map((s, i) => (
            <span key={s.label} className={Math.min(4, Math.floor(hud.progress * 4 + 0.001)) === i || (i === 4 && hud.progress > 0.97) ? "on" : ""}>
              {s.label}
            </span>
          ))}
        </div>
      </div>

      {/* toasts */}
      <div className="hx-toasts">
        {hud.toasts.map((t) => (
          <div key={t.id} className={`hx-toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>

      {/* réticule dynamique + marqueur de verrouillage */}
      <div ref={crossRef} className="hx-cross" style={{ opacity: 0 }}>
        <div className="hx-cross-ring" />
        <div className="hx-cross-ticks" />
        <div className="hx-cross-dot" />
      </div>
      <div ref={lockRef} className="hx-lock" style={{ opacity: 0 }}>
        <div className="hx-lock-box" />
        <div className="hx-lock-label" />
      </div>

      {/* mana + santé du balai */}
      <div className="hx-bottom">
        <div className="hx-hearts">
          {Array.from({ length: MAX_HEARTS }, (_, i) => (
            <Heart key={i} full={i < hud.hearts} />
          ))}
        </div>
        <div className={`hx-mana ${hud.boosting ? "boosting" : ""} ${hud.boostLocked ? "locked" : ""}`}>
          <svg viewBox="0 0 100 100">
            <defs>
              <linearGradient id="manaGrad" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="#b026ff" />
                <stop offset="100%" stopColor="#39ff14" />
              </linearGradient>
            </defs>
            <circle cx="50" cy="50" r="40" className="hx-mana-track" />
            <circle cx="50" cy="50" r="40" className="hx-mana-fill" strokeDasharray={C} strokeDashoffset={C * (1 - mana / 100)} transform="rotate(-90 50 50)" />
          </svg>
          <div className="hx-mana-center">
            <span className="hx-mana-icon">{hud.boosting ? "⚡" : "✦"}</span>
            <span className="hx-mana-val">{Math.round(mana)}</span>
            <span className="hx-mana-lab">{hud.boostLocked ? "RECHARGE" : hud.boosting ? "BOOST" : "MANA"}</span>
          </div>
        </div>
        <div className="hx-hearts-spacer" />
      </div>

      <div className="hx-corner">
        <button type="button" className="hx-mini" onClick={() => ui.handlers.mute()} title="Son (M)" aria-label={hud.muted ? "Activer le son" : "Couper le son"}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
            {hud.muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
          </svg>
        </button>
        <button type="button" className="hx-mini" onClick={() => ui.handlers.pause()} title="Pause (P)" aria-label="Mettre en pause">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden>
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function KeyCap({ children }: { children: ReactNode }) {
  return <kbd className="hx-key">{children}</kbd>;
}

export function MainMenu({ ui, hud }: { ui: UIManager; hud: HudState }) {
  return (
    <div className="hx-menu">
      <div className="hx-menu-inner">
        <p className="hx-kicker">❄ La Poursuite sur Balai ❄</p>
        <div className="hx-title-glow">
          <h1 className="hx-title">HEXMAS</h1>
        </div>
        <p className="hx-sub">Gâchez la tournée du Père Noël</p>

        <fieldset className="hx-diff">
          <legend>Difficulté</legend>
          <div className="hx-diff-row">
            {DIFFICULTY_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                className={`hx-diff-btn ${hud.difficulty === id ? "on" : ""}`}
                aria-pressed={hud.difficulty === id}
                onClick={() => ui.handlers.difficulty(id)}
              >
                {DIFFICULTIES[id].label}
              </button>
            ))}
          </div>
          <p className="hx-diff-desc">{DIFFICULTIES[hud.difficulty].description}</p>
        </fieldset>

        <div className="hx-cards">
          <div className="hx-card">
            <div className="hx-card-keys">
              <svg viewBox="0 0 32 44" className="hx-mouse" aria-hidden>
                <rect x="3" y="3" width="26" height="38" rx="13" fill="none" stroke="currentColor" strokeWidth="2.2" />
                <path d="M16 3v16" stroke="currentColor" strokeWidth="2.2" />
                <path d="M3 18h26" stroke="currentColor" strokeWidth="2.2" />
                <path d="M16 3a13 13 0 0 0-13 13v3h13z" fill="#39ff14" opacity=".0" />
              </svg>
              <span className="hx-or">/</span>
              <div className="hx-wasd">
                <KeyCap>Z</KeyCap>
                <div>
                  <KeyCap>Q</KeyCap>
                  <KeyCap>S</KeyCap>
                  <KeyCap>D</KeyCap>
                </div>
              </div>
            </div>
            <div className="hx-card-title">Piloter</div>
            <div className="hx-card-text">Souris, ZQSD / flèches ou boutons tactiles</div>
          </div>
          <div className="hx-card">
            <div className="hx-card-keys">
              <svg viewBox="0 0 32 44" className="hx-mouse left" aria-hidden>
                <rect x="3" y="3" width="26" height="38" rx="13" fill="none" stroke="currentColor" strokeWidth="2.2" />
                <path d="M3 18h26M16 3v15" stroke="currentColor" strokeWidth="2.2" />
                <path d="M16 3A13 13 0 0 0 3 16v2h13z" fill="#39ff14" />
              </svg>
              <span className="hx-or">/</span>
              <KeyCap>Entrée</KeyCap>
            </div>
            <div className="hx-card-title">Lancer un sort</div>
            <div className="hx-card-text">Clic gauche, Entrée ou bouton Tirer</div>
          </div>
          <div className="hx-card">
            <div className="hx-card-keys">
              <KeyCap>Espace</KeyCap>
              <span className="hx-or">/</span>
              <svg viewBox="0 0 32 44" className="hx-mouse right" aria-hidden>
                <rect x="3" y="3" width="26" height="38" rx="13" fill="none" stroke="currentColor" strokeWidth="2.2" />
                <path d="M3 18h26M16 3v15" stroke="currentColor" strokeWidth="2.2" />
                <path d="M16 3a13 13 0 0 1 13 13v2H16z" fill="#b026ff" />
              </svg>
            </div>
            <div className="hx-card-title">Boost magique</div>
            <div className="hx-card-text">Clic droit, Espace ou bouton Boost</div>
          </div>
        </div>

        <button className="hx-btn" onClick={() => ui.handlers.start()} autoFocus>
          <span>ENVOLER</span>
        </button>
        <p className="hx-hint">
          Anneaux d'ombre = mana · Fioles vertes = soin · <b>P</b> pause · <b>M</b> son
        </p>
        <p className="hx-credit">
          Créé par Geoffroy Streit (Hylst), avec l'aide d'une IA. Graphismes et sons générés par IA.
          Prototype 100 % vibe codé.
        </p>
        {hud.best > 0 && <p className="hx-best">Record : {hud.best.toLocaleString("fr-FR")}</p>}
      </div>
    </div>
  );
}

export function PauseMenu({ ui, hud }: { ui: UIManager; hud: HudState }) {
  return (
    <div className="hx-overlay">
      <div className="hx-panel">
        <h2 className="hx-h2">PAUSE</h2>
        <p className="hx-panel-sub">La tournée du Père Noël attend…</p>
        <p className="hx-panel-meta">Difficulté : {DIFFICULTIES[hud.difficulty].label}</p>
        <div className="hx-btnrow">
          <button className="hx-btn small" onClick={() => ui.handlers.resume()} autoFocus>
            <span>Reprendre</span>
          </button>
          <button className="hx-btn small ghost" onClick={() => ui.handlers.menu()}>
            <span>Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function EndScreen({ ui, hud }: { ui: UIManager; hud: HudState }) {
  const win = hud.screen === "victory";
  const s = hud.stats;
  if (!s) return null;
  return (
    <div className={`hx-overlay end ${win ? "win" : "lose"}`}>
      <div className="hx-panel wide">
        <h2 className={`hx-h2 ${win ? "win" : "lose"}`}>{win ? "NOËL EST ANNULÉ !" : "LE PÈRE NOËL S'EST ÉCHAPPÉ..."}</h2>
        <p className="hx-panel-sub">
          {win
            ? "Le traîneau s'écrase dans un nuage de fumée verte. Les cadeaux sont à vous."
            : s.reason === "crash"
              ? "Votre balai s'est brisé… Noël a filé à toute allure."
              : "L'aube se lève. Le Père Noël a terminé sa tournée sans vous."}
        </p>
        <div className="hx-stats">
          <div className="hx-stat">
            <span>Temps</span>
            <b>{fmtTime(s.time)}</b>
          </div>
          <div className="hx-stat">
            <span>Précision</span>
            <b>{s.accuracy}%</b>
          </div>
          <div className="hx-stat big">
            <span>Score</span>
            <b>{s.score.toLocaleString("fr-FR")}</b>
          </div>
        </div>
        <div className="hx-substats">
          <span>
            Sorts réussis <b>{s.hits}</b>/{s.shots}
          </span>
          <span>
            Anneaux <b>{s.rings}</b>
          </span>
          <span>
            Potions <b>{s.potions}</b>
          </span>
          <span>
            Cœurs <b>{s.hearts}</b>
          </span>
          <span>
            Difficulté <b>{DIFFICULTIES[hud.difficulty].label}</b>
          </span>
        </div>
        {s.newBest ? <p className="hx-newbest">★ Nouveau record ! ★</p> : <p className="hx-best">Record : {s.best.toLocaleString("fr-FR")}</p>}
        <div className="hx-btnrow">
          <button className="hx-btn" onClick={() => ui.handlers.restart()} autoFocus>
            <span>{win ? "Rejouer" : "Réessayer"}</span>
          </button>
          <button className="hx-btn ghost" onClick={() => ui.handlers.menu()}>
            <span>Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
