import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { TechnologyBackdrop } from "../theme/presentation";
import { theme } from "antd";
import { LoginAurora } from "./LoginAurora";
import { useReducedMotion } from "./useReducedMotion";

const LoginMotion = createContext({ presentation: false, reduced: false, paused: false, toggle: () => {} });

export function useLoginMotion() {
  return useContext(LoginMotion);
}

export function LoginSurface({ presentation = true, style, stylesheet, children, className = "login-page" }: {
  className?: string; presentation?: boolean; style?: CSSProperties; stylesheet?: ReactNode; children: ReactNode;
}) {
  const { token } = theme.useToken();
  const ownScene = "managerGlass" in token && token.managerGlass;
  const reduced = useReducedMotion() || token.motion === false || (token.motionBase === 0 && token.motionUnit === 0);
  const [paused, setPaused] = useState(false);

  return <LoginMotion.Provider value={{ presentation, reduced, paused, toggle: () => setPaused((value) => !value) }}>
    <main className={className} data-login-motion="" style={style} data-presentation={presentation || undefined} data-motion-paused={paused ? "" : undefined}>
      {stylesheet}
      {presentation && !ownScene && <LoginAurora moving={!reduced && !paused} />}
      {presentation && <TechnologyBackdrop />}
      {children}
    </main>
  </LoginMotion.Provider>;
}

export function LoginMotionToggle({ pause = "暂停动效", resume = "继续动效", className = "login-motion-toggle" }: {
  pause?: string; resume?: string; className?: string;
}) {
  const { presentation, paused, reduced, toggle } = useLoginMotion();
  if (!presentation || reduced) return null;
  return <button type="button" className={className} onClick={toggle}>
    {paused ? resume : pause}
  </button>;
}

export function LoginSubmitStatus({ loading, children }: { loading: boolean; children: ReactNode }) {
  return <div className="login-submit-row" aria-busy={loading}>
    {children}
    <span className="login-loading-dots" role="status">
      {loading && <><span className="sr-only">加载中</span>
        <span className="login-loading-dot" aria-hidden="true" />
        <span className="login-loading-dot" aria-hidden="true" />
        <span className="login-loading-dot" aria-hidden="true" />
      </>}
    </span>
  </div>;
}

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const errorAnimations = new WeakMap<HTMLElement, Animation>();
const shakeOffsets = [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1];
const shakePositions = [0, -10, 8, -6, 4, -2, 0];

export function stopLoginErrorAnimation(button: HTMLElement | null | undefined) {
  if (button) errorAnimations.get(button)?.cancel();
}

export function animateLoginError(button: HTMLElement | null | undefined) {
  if (!button?.animate) return;
  stopLoginErrorAnimation(button);
  try {
    const animation = button.closest("[data-motion-paused]") || window.matchMedia(reducedMotionQuery).matches
      ? button.animate([
        { outline: "3px solid var(--danger)", outlineOffset: "2px" },
        { outline: "3px solid transparent", outlineOffset: "2px" },
      ], { duration: 500, easing: "ease-out" })
      : button.animate(shakeOffsets.map((offset, index) => ({
        offset, translate: `${shakePositions[index]}px 0px`, easing: "ease-in-out",
      })), { duration: 500, composite: "add" });
    errorAnimations.set(button, animation);
  } catch {
    // The form error remains visible if the browser cannot animate it.
  }
}
