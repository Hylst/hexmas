import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { EndScreen, Hud, MainMenu, PauseMenu } from "./components/GameUI";
import { GameEngine } from "./game/GameEngine";
import { readBestScore } from "./game/save";
import { UIManager } from "./game/UIManager";
import "./game.css";

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [ui] = useState(() => new UIManager());
  const [error, setError] = useState<string | null>(null);
  const hud = useSyncExternalStore(ui.subscribe, ui.getSnapshot);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let engine: GameEngine | null = null;
    try {
      engine = new GameEngine(el, ui);
    } catch (e) {
      console.error(e);
      setError("WebGL n'est pas disponible sur cet appareil ou ce navigateur.");
    }
    return () => {
      engine?.dispose();
    };
  }, [ui]);

  const best = readBestScore();

  const inGame = hud.screen === "playing" || hud.screen === "paused";
  return (
    <div className="hx-root" data-screen={hud.screen}>
      <div ref={mountRef} className="hx-canvas" />
      <div className="hx-ui">
        {inGame && <Hud ui={ui} hud={hud} />}
        {hud.screen === "menu" && <MainMenu ui={ui} best={best} />}
        {hud.screen === "paused" && <PauseMenu ui={ui} />}
        {(hud.screen === "victory" || hud.screen === "defeat") && <EndScreen ui={ui} hud={hud} />}
        {hud.fadeId > 0 && <div key={`f${hud.fadeId}`} className="hx-fade" />}
      </div>
      {error && (
        <div className="hx-error">
          <h2>HEXMAS</h2>
          <p>{error}</p>
        </div>
      )}
    </div>
  );
}
