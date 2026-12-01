// @ts-check
import { mountAurora } from './aurora-playback.js';

async function applyPublishedSettings() {
	let settings;
	try {
		const response = await fetch('/page-settings.json', {
			cache: 'no-store',
			credentials: 'omit',
			mode: 'same-origin',
			redirect: 'error',
			signal: AbortSignal.timeout?.(3000),
		});
		if (!response.ok) return;
		settings = await response.json();
	} catch {
		return;
	}
	if (!settings ||
		typeof settings.title !== 'string' || !settings.title.trim() ||
		!['system', 'light', 'dark'].includes(settings.colorScheme) ||
		!['aurora', 'plain'].includes(settings.background) ||
		!['centered', 'compact'].includes(settings.template) ||
		!['internal-network', 'restricted', 'custom'].includes(settings.noticePreset) ||
		(settings.noticePreset === 'custom' && (typeof settings.notice !== 'string' || !settings.notice.trim()))) {
		return;
	}
	const title = document.getElementById('page-title');
	const primary = document.getElementById('notice-primary');
	const secondary = document.getElementById('notice-secondary');
	const legacy = document.getElementById('legacy-appearance');
	if (!title || !primary || !secondary || !(legacy instanceof HTMLLinkElement)) return;

	title.textContent = settings.title;
	document.title = `${settings.title} · 访问说明`;
	if (settings.noticePreset === 'restricted') {
		primary.textContent = '管理台仅向授权管理员开放。请联系管理员获取访问方式。';
		secondary.textContent = 'The console is restricted to authorized administrators. Contact an administrator for access instructions.';
	} else if (settings.noticePreset === 'custom') {
		primary.textContent = settings.notice;
		secondary.hidden = true;
	}
	const { dataset } = document.documentElement;
	dataset.colorScheme = settings.colorScheme;
	dataset.background = settings.background;
	dataset.template = settings.template;
	legacy.disabled = true;
}

await applyPublishedSettings();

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
