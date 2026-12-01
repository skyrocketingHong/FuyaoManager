// @ts-check
import { mountAurora } from './aurora-playback.js';

const atmosphere = document.querySelector('.auth-atmosphere');
const canvas = atmosphere?.querySelector('canvas');
const toggle = document.querySelector('button.auth-motion-toggle');

if (atmosphere && canvas && toggle instanceof HTMLButtonElement && getComputedStyle(atmosphere).display !== 'none') {
	const aurora = mountAurora(canvas);
	if (aurora) {
		const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
		const forcedColors = matchMedia('(forced-colors: active)');
		const chinese = navigator.language.toLowerCase().startsWith('zh');
		let paused = false;

		toggle.lang = chinese ? 'zh-CN' : 'en';
		const syncMotion = () => {
			const disabled = reducedMotion.matches || forcedColors.matches;
			toggle.hidden = disabled;
			toggle.textContent = paused
				? (chinese ? '继续背景动画' : 'Resume background animation')
				: (chinese ? '暂停背景动画' : 'Pause background animation');
			aurora.setMoving(!disabled && !paused);
		};

		toggle.addEventListener('click', () => {
			paused = !paused;
			syncMotion();
		});
		reducedMotion.addEventListener('change', syncMotion);
		forcedColors.addEventListener('change', syncMotion);
		syncMotion();
	}
}
