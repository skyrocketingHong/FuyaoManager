/**
 * Theme selection business module: loads the catalog and the site's current
 * selection (with its strong ETag), edits the choice and the configuration
 * JSON, and saves through If-Match. 412 offers a conflict sync like the
 * settings editor.
 *
 * Draft semantics: the radio choice and the configuration textarea are an
 * editing draft, kept strictly separate from the saved baseline. A save
 * adopts the server response only for fields untouched since submitting;
 * typing during the flight and during a 412 sync stays in the form and is
 * never silently reset. The "current saved theme" is always the saved
 * baseline, never the unsaved radio value.
 */
import { glassSchemaId, isRecord, resolveGlass } from './glass/glassConfig';
import { ApiError } from '../api/client';
import {
	getSite,
	getSiteTheme,
	listThemes,
	putSiteTheme,
	type Site,
	type Theme
} from '../api/management';
import { apiErrorKey } from '../i18n/errors';

export type ThemePhase =
	| { kind: 'loading' }
	| { kind: 'ready' }
	| { kind: 'saving' }
	| { kind: 'saved' }
	| { kind: 'error'; key: string }
	| { kind: 'conflict'; synced: boolean };

export interface ThemeSelectionState {
	site: Site | null;
	themes: Theme[];
	/** Catalog key of the edited draft choice: "themeId@version", or null. */
	selected: string | null;
	/** The saved baseline choice ("themeId@version"), null when unselected. */
	savedSelected: string | null;
	/** Whether any selection exists server-side. */
	hasSelection: boolean;
	revision: number;
	configText: string;
	phase: ThemePhase;
}

interface SelectionView {
	selected: boolean;
	themeKey: string | null;
	configText: string;
}

function viewOf(
	selected: boolean,
	theme: { themeId: string; version: string } | null,
	config: unknown
): SelectionView {
	if (!selected || theme === null) {
		return { selected: false, themeKey: null, configText: '{}' };
	}
	return {
		selected: true,
		themeKey: `${theme.themeId}@${theme.version}`,
		configText: JSON.stringify(config ?? {}, null, 2)
	};
}

export function supportsGlass(theme?: Theme) {
	const props = theme?.configSchema?.properties;
	return (
		theme?.themeId === 'fuyao-homepage' &&
		isRecord(props) &&
		isRecord(props.glass) &&
		props.glass.$id === glassSchemaId
	);
}

function parseConfig(text: string) {
	const doc: unknown = JSON.parse(text || '{}');
	if (!isRecord(doc)) throw new Error('themeConfig');
	return doc;
}

export class ThemeSelection {
	private state: ThemeSelectionState = {
		site: null,
		themes: [],
		selected: null,
		savedSelected: null,
		hasSelection: false,
		revision: 0,
		configText: '{}',
		phase: { kind: 'loading' }
	};
	private etag = '';
	private listeners = new Set<() => void>();
	private loadToken = 0;

	constructor(private options: { onUnauthenticated: () => Promise<void> }) {}

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	getSnapshot = (): ThemeSelectionState => this.state;

	private set(patch: Partial<ThemeSelectionState>): void {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
	}

	editable(): boolean {
		return (
			this.state.site !== null &&
			(this.state.site.role === 'owner' || this.state.site.role === 'editor')
		);
	}

	dirty(): boolean {
		return (
			this.state.selected !== this.state.savedSelected ||
			this.state.configText !== this.baselineConfig
		);
	}

	private baselineConfig = '{}';
	private drafts = new Map<string, string>();
	savedConfig() {
		return this.state.selected === this.state.savedSelected ? this.baselineConfig : '{}';
	}
	private compatible(from: string | null, to: string | null, themes = this.state.themes) {
		const match = (key: string | null) => themes.find((t) => t.themeId + '@' + t.version === key);
		return (
			from === to ||
			(from?.split('@')[0] === to?.split('@')[0] &&
				supportsGlass(match(from)) === supportsGlass(match(to)))
		);
	}

	async load(siteId: string, candidate?: { id: string; version: string }): Promise<void> {
		const token = ++this.loadToken;
		this.set({ phase: { kind: 'loading' } });
		try {
			const [site, themes, selection] = await Promise.all([
				getSite(siteId),
				listThemes(),
				getSiteTheme(siteId)
			]);
			if (token !== this.loadToken) return;
			this.etag = selection.etag;
			const view = viewOf(
				selection.selection.selected,
				selection.selection.theme,
				selection.selection.themeConfig
			);
			const suggested =
				candidate &&
				site.workspace?.themeSelectable &&
				(site.role === 'editor' || site.role === 'owner')
					? themes.find((theme) => theme.id === candidate.id && theme.version === candidate.version)
					: undefined;
			this.baselineConfig = view.configText;
			this.drafts.clear();
			if (view.themeKey) this.drafts.set(view.themeKey, view.configText);
			const selected = suggested ? suggested.themeId + '@' + suggested.version : view.themeKey;
			this.set({
				site,
				themes,
				hasSelection: view.selected,
				revision: selection.selection.revision,
				savedSelected: view.themeKey,
				selected,
				configText: this.compatible(view.themeKey, selected, themes) ? view.configText : '{}',
				phase: { kind: 'ready' }
			});
		} catch (err) {
			if (token !== this.loadToken) return;
			const key = apiErrorKey(err);
			if (key === 'error.unauthenticated') {
				await this.options.onUnauthenticated();
				return;
			}
			this.set({ phase: { kind: 'error', key: key ?? 'error.generic' } });
		}
	}

	select(key: string | null): void {
		const { selected, configText } = this.state;
		if (selected) this.drafts.set(selected, configText);
		this.set({
			selected: key,
			configText:
				(key && this.drafts.get(key)) ?? (this.compatible(selected, key) ? configText : '{}')
		});
	}

	setConfig(text: string): void {
		this.set({
			configText: text,
			...(this.state.phase.kind === 'saved' ? { phase: { kind: 'ready' as const } } : {})
		});
	}

	async save(): Promise<void> {
		if (!this.editable() || this.state.phase.kind === 'saving') return;
		const submittedConfig = this.state.configText;
		const submittedSelected = this.state.selected;
		let config: Record<string, unknown>;
		try {
			config = parseConfig(submittedConfig);
			if (
				supportsGlass(
					this.state.themes.find((th) => th.themeId + '@' + th.version === submittedSelected)
				)
			)
				resolveGlass(config.glass);
		} catch {
			// The form stays editable with its text; only the phase flags the
			// problem so the user can correct the JSON.
			this.set({ phase: { kind: 'error', key: 'error.validation' } });
			return;
		}
		const [themeId, version] = (submittedSelected ?? '@').split('@');
		if (!themeId || !version) {
			this.set({ phase: { kind: 'error', key: 'error.noThemeSelected' } });
			return;
		}
		this.set({ phase: { kind: 'saving' } });
		try {
			const { selection, etag } = await putSiteTheme(
				this.state.site!.siteId,
				{ themeId, version, themeConfig: config },
				this.etag
			);
			this.etag = etag;
			const view = viewOf(selection.selected, selection.theme, selection.themeConfig);
			// Adopt the server response only where the user has not kept
			// typing: text edited during the flight stays as an unsaved
			// draft (same semantics as the settings editor).
			const next: Partial<ThemeSelectionState> = { phase: { kind: 'saved' } };
			this.baselineConfig = view.configText;
			if (this.state.selected === submittedSelected) {
				next.selected = view.themeKey;
			}
			if (this.state.selected === submittedSelected && this.state.configText === submittedConfig) {
				next.configText = view.configText;
			}
			next.hasSelection = view.selected;
			next.revision = selection.revision;
			next.savedSelected = view.themeKey;
			this.set(next);
		} catch (err) {
			if (err instanceof ApiError && err.status === 412) {
				this.set({ phase: { kind: 'conflict', synced: false } });
				return;
			}
			const key = apiErrorKey(err);
			if (key === 'error.unauthenticated') {
				await this.options.onUnauthenticated();
				return;
			}
			this.set({ phase: { kind: 'error', key: key ?? 'error.generic' } });
		}
	}

	// Conflict recovery: refresh the baseline and ETag. Draft fields the user
	// has not edited since the last adoption converge to the server values;
	// genuinely edited fields keep the user's input and stay dirty.
	async syncAfterConflict(siteId: string): Promise<void> {
		try {
			const { selection, etag } = await getSiteTheme(siteId);
			this.etag = etag;
			const view = viewOf(selection.selected, selection.theme, selection.themeConfig);
			const next: Partial<ThemeSelectionState> = {
				phase: { kind: 'conflict', synced: true }
			};
			if (!this.dirty()) {
				next.selected = view.themeKey;
				next.configText = view.configText;
			}
			this.baselineConfig = view.configText;
			next.hasSelection = view.selected;
			next.revision = selection.revision;
			next.savedSelected = view.themeKey;
			this.set(next);
		} catch {
			this.set({ phase: { kind: 'error', key: 'error.generic' } });
		}
	}
}
