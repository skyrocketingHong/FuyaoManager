import { useEffect, useState } from "react";
import { useLoginMotion } from "./LoginSurface";

type LoginTextProps = { value: string; moving: boolean; intervalMs?: number };

export function LoginHeading({ value, moving }: LoginTextProps) {
  return <span data-login-text="" className="login-title-text" data-motion-paused={moving ? undefined : ""}>{value}</span>;
}

export function LoginCaption({ value, moving }: LoginTextProps) {
  return <span key={value} className="login-slogan-current" data-motion-paused={moving ? undefined : ""}><span data-login-text="">{value}</span></span>;
}


const sloganInterval = 2000;

export function LoginTitle({ value, slogans, slideIndex }: { value: string; slogans: string[]; slideIndex?: number }) {
  const { presentation, reduced, paused } = useLoginMotion();
  return <div className="login-heading">
    <h1><LoginHeading value={value} moving={presentation && !reduced && !paused} /></h1>
    <LoginSlogans values={slogans} slideIndex={slideIndex} />
  </div>;
}

function LoginSlogans({ values, slideIndex }: { values: string[]; slideIndex?: number }) {
  const { presentation, reduced, paused } = useLoginMotion();
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  const current = values[(slideIndex ?? index) % Math.max(1, values.length)] ?? "";
  const animate = presentation && !reduced && !paused;
  const rotateText = slideIndex === undefined && animate && values.length > 1;

  useEffect(() => {
    if (!rotateText) return;
    const onVisibility = () => setVisible(!document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [rotateText]);

  useEffect(() => {
    if (!rotateText || !visible) return;
    const timer = window.setTimeout(() => setIndex((value) => (value + 1) % values.length), sloganInterval);
    return () => window.clearTimeout(timer);
  }, [index, rotateText, visible, values.length]);

  if (!current) return null;
  if (!presentation) return <p className="login-slogans">{current}</p>;
  return <p className="login-slogans">
    {values.length > 1 && values.map((value, position) =>
      <span key={position} className="login-slogan-reserve" aria-hidden="true">{value}</span>)}
    <LoginCaption value={current} moving={animate} />
  </p>;
}
