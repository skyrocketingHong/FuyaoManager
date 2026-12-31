"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Button, Carousel } from "antd";
import { useLoginMotion } from "./LoginSurface";

export function carouselShouldAdvance(state: {
  count: number; paused: boolean; explicitPlayback: boolean;
  hovered: boolean; focused: boolean; hidden: boolean; reducedMotion: boolean;
}) {
  return state.count > 1 && !state.paused && !state.hidden && !state.reducedMotion &&
    (state.explicitPlayback || !state.hovered && !state.focused);
}

export function LoginCarousel<T>({ slides, config, currentSlide, onSlideChange, renderImage, playbackIcon }: {
  slides: T[];
  config?: { autoplay?: boolean; intervalMs?: number; imageAlign?: "left" | "center" | "right" };
  renderImage: (item: T) => ReactNode;
  playbackIcon: (paused: boolean) => ReactNode;
  currentSlide: number;
  onSlideChange: (index: number) => void;
}) {
  const { paused: motionPaused, reduced: reducedMotion } = useLoginMotion();
  const [paused, setPaused] = useState(false);
  const [explicitPlayback, setExplicitPlayback] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  const multiple = slides.length > 1;
  const autoplay = config?.autoplay ?? true;
  // Ant Design's react-slick 2.0 adds 50 ms to the timer. Keep the
  // configured interval measured from one slide change to the next.
  const autoplaySpeed = Math.max(1, (config?.intervalMs ?? 800) - 50);
  const playing = autoplay && !motionPaused && carouselShouldAdvance({
    count: slides.length, paused, explicitPlayback, hovered, focused, hidden, reducedMotion,
  });

  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);

  return (
    <div
      className="login-product-carousel"
      data-image-align={config?.imageAlign ?? "center"}
      data-multiple={multiple || undefined}
      data-playing={playing || undefined}
      role="region"
      aria-roledescription="轮播"
      aria-label="登录页主视觉"
      onPointerEnter={event => {
        if (event.pointerType !== "mouse") return;
        setHovered(true);
        setExplicitPlayback(false);
      }}
      onPointerLeave={event => { if (event.pointerType === "mouse") setHovered(false); }}
      onFocusCapture={() => { setFocused(true); setExplicitPlayback(false); }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
          setExplicitPlayback(false);
        }
      }}
    >
      {multiple && autoplay && !reducedMotion && !motionPaused && (
        <Button
          className="login-carousel-playback"
          type="text"
          icon={playbackIcon(paused)}
          aria-label={paused ? "继续自动轮播" : "暂停自动轮播"}
          title={paused ? "继续轮播" : "暂停轮播"}
          onClick={() => {
            setPaused(!paused);
            setExplicitPlayback(paused);
          }}
        />
      )}
      <Carousel
        rootClassName="login-carousel"
        arrows={multiple}
        dots={multiple}
        autoplay={playing ? { dotDuration: true } : false}
        autoplaySpeed={autoplaySpeed}
        pauseOnHover={false}
        effect="fade"
        speed={reducedMotion || motionPaused ? 0 : 160}
        cssEase="cubic-bezier(.22,1,.36,1)"
        beforeChange={(_, next) => onSlideChange(next)}
        customPaging={(position) => (
          <button type="button" aria-label={`查看第 ${position + 1} 项`}
            aria-current={position === currentSlide ? "true" : undefined} />
        )}
      >
        {slides.map((slide, position) => (
          <div key={position} role="group" aria-roledescription="轮播项" aria-label={`第 ${position + 1} 项，共 ${slides.length} 项`}>
            {renderImage(slide)}
          </div>
        ))}
      </Carousel>
      {multiple && <span className="sr-only" role="status" aria-live={playing ? "off" : "polite"}>
        第 {currentSlide + 1} 项，共 {slides.length} 项
      </span>}
    </div>
  );
}
