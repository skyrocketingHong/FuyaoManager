// Generated from manager-ui by npm run ui:sync.
import { auroraCycleMs, createAuroraPainter } from './aurora-painter.js';
/** Draws a still frame or advances it while the page is visible.
 */
export function mountAurora(canvas) {
    const context = canvas.getContext('2d');
    if (!context || typeof ResizeObserver !== 'function')
        return;
    let moving = false;
    let elapsed = 0;
    let frame = 0;
    let previousTime;
    let paint;
    function tick(now) {
        if (previousTime !== undefined)
            elapsed = (elapsed + now - previousTime) % auroraCycleMs;
        previousTime = now;
        paint?.(elapsed / auroraCycleMs);
        frame = requestAnimationFrame(tick);
    }
    function syncPlayback() {
        cancelAnimationFrame(frame);
        previousTime = undefined;
        frame = moving && !document.hidden && paint ? requestAnimationFrame(tick) : 0;
    }
    // The blur hides fine detail, so the canvas needs at most 720px on its
    // long side (and never more than 0.75 of its size on screen).
    const root = canvas.closest("[data-ui-skin]") ?? canvas.ownerDocument.documentElement;
    const colors = () => {
        if (!root.hasAttribute("data-ui-effects"))
            return;
        const style = getComputedStyle(root);
        return ['--primary-fill', '--primary-border', '--primary'].map(key => style.getPropertyValue(key).trim());
    };
    let previousColors = '';
    const skinObserver = new MutationObserver(() => {
        if (!paint)
            return;
        const next = colors();
        const key = next?.join() ?? '';
        if (key === previousColors)
            return;
        previousColors = key;
        paint = createAuroraPainter(context, next);
        paint(elapsed / auroraCycleMs);
    });
    skinObserver.observe(root, { attributes: true, attributeFilter: ['data-ui-skin', 'data-ui-effects', 'style'] });
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
        if (width === 0 || height === 0) {
            paint = undefined;
            syncPlayback();
            return;
        }
        const scale = Math.min(0.75, 720 / Math.max(width, height));
        const pixelWidth = Math.max(1, Math.round(width * scale));
        const pixelHeight = Math.max(1, Math.round(height * scale));
        const firstPaint = paint === undefined;
        if (!firstPaint && canvas.width === pixelWidth && canvas.height === pixelHeight)
            return;
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        const next = colors();
        previousColors = next?.join() ?? '';
        paint = createAuroraPainter(context, next);
        paint(elapsed / auroraCycleMs);
        if (firstPaint)
            syncPlayback();
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', syncPlayback);
    return {
        setMoving(value) {
            if (moving === value)
                return;
            moving = value;
            syncPlayback();
        },
        dispose() {
            cancelAnimationFrame(frame);
            observer.disconnect();
            skinObserver.disconnect();
            document.removeEventListener('visibilitychange', syncPlayback);
        }
    };
}
