import { useLayoutEffect, useRef, useState } from "react";
import type { createTrophyPlayer } from "./rive-trophy-player";

export function RiveTrophy({
  tier,
  unlocked,
  expanded,
  interaction,
}: {
  tier: string;
  unlocked: boolean;
  expanded: boolean;
  interaction: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Awaited<ReturnType<typeof createTrophyPlayer>>>(null);
  const state = useRef({ expanded, unlocked });
  state.current = { expanded, unlocked };
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    let valid = true;
    setReady(false);
    void import("./rive-trophy-player")
      .then(({ createTrophyPlayer }) =>
        valid && canvas.current
          ? createTrophyPlayer(canvas.current, tier, () => valid)
          : null,
      )
      .then((instance) => {
        if (!valid) {
          instance?.dispose();
          return;
        }
        player.current = instance;
        setReady(!!instance);
        if (state.current.expanded && state.current.unlocked)
          instance?.play("Click");
      })
      .catch(() => {
        if (valid) setReady(false);
      });
    return () => {
      valid = false;
      player.current?.dispose();
      player.current = null;
    };
  }, [tier]);
  useLayoutEffect(() => {
    if (expanded && unlocked) player.current?.play("Click");
    else player.current?.stop();
  }, [expanded, unlocked]);
  useLayoutEffect(() => {
    if (interaction && expanded && unlocked) player.current?.play("Click");
  }, [interaction]);
  return (
    <span className="game-menu-trophy-art" data-ready={expanded && ready}>
      <img
        src={`assets/vendor/rive-trophy/${tier}.png`}
        alt=""
        aria-hidden="true"
      />
      <canvas ref={canvas} aria-hidden="true" />
    </span>
  );
}
