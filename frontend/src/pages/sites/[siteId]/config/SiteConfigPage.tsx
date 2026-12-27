import { queryChoice, usePageQuery } from '../../../../lib/navigation/query';
/**
 * SiteConfigPage: the visual site configuration the theme consumes —
 * profile, repository, SEO, services (with the write-only AMap security
 * code), and the social links list. One form state, digest-based saves, 412
 * recovery keeps local edits.
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Empty, Input, Listy, Tooltip, Typography } from 'antd';
import { useFeedback } from '../../../../lib/ui/feedback';
import Icon from '../../../../components/icons/Icon';
import Trans from '../../../../components/i18n/Trans';
import { ActionButton, RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import SiteSettingsTabs from '../settings/SiteSettingsTabs';
import { usePageHeader } from 'manager-ui/forms';
import { PageLoading } from 'manager-ui/indicators';
import { useUnsavedGuard } from '../../../../lib/editing/useUnsavedGuard';
import {
	getSite,
	getSiteConfig,
	getSocialLinks,
	putSiteConfig,
	putSocialLinks,
	type Site,
	type SiteConfig,
	type SocialLink
} from '../../../../lib/api/management';
import { apiErrorKey } from '../../../../lib/i18n/errors';
import { isTemporaryReadFailure } from '../../../../lib/api/client';
import { t, type MessageKey } from '../../../../lib/i18n/index';
import { validCalendarDate } from '../../../../lib/time/index';
import { usePaymentSettings } from './PaymentSettings';
import './site-config.css';

interface ConfigForm {
	siteUrl: string;
	startDate: string;
	startYear: string;
	profileName: string;
	birthDate: string;
	avatarUrl: string;
	roleZh: string;
	roleEn: string;
	quoteZh: string;
	quoteEn: string;
	repoName: string;
	repoUrl: string;
	repoOwner: string;
	seoAuthor: string;
	seoDescription: string;
	seoKeywords: string;
	seoTwitterId: string;
	wallpaperUrl: string;
	wallpaperApiUrl: string;
	wallpaperMetadataApiUrl: string;
	githubProxyUrl: string;
	analyticsProxyUrl: string;
	codingActivityProxyUrl: string;
	codingLanguagesProxyUrl: string;
	amapBrowserKey: string;
	amapServiceHost: string;
	amapSecurityCode: string;
}

type SocialLinkDraft = { id: number; link: SocialLink };

export default function SiteConfigPage() {
	const { siteId } = useParams<{ siteId: string }>();
	const navigate = useNavigate();
	const [site, setSite] = useState<Site | null>(null);
	const [config, setConfig] = useState<SiteConfig | null>(null);
	const [links, setLinks] = useState<SocialLinkDraft[]>([]);
	const lastLinkId = useRef(0);
	const [linksDigest, setLinksDigest] = useState('');
	const [digest, setDigest] = useState('');
	const [securitySet, setSecuritySet] = useState(false);
	const [effectiveOrigin, setEffectiveOrigin] = useState('');
	const [form, setForm] = useState<ConfigForm | null>(null);
	const [securityInput, setSecurityInput] = useState('');
	const [dirty, setDirty] = useState(false);
	const [linksDirty, setLinksDirty] = useState(false);
	const [saving, setSaving] = useState(false);
	const [conflict, setConflict] = useState(false);
	const [stale, setStale] = useState(false);
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const [validationError, setValidationError] = useState<MessageKey | null>(null);
	const feedback = useFeedback();
	const epoch = useRef(0);

	const toForm = (cfg: SiteConfig): ConfigForm => ({
		siteUrl: cfg.site?.url ?? '',
		startDate: cfg.site?.startDate ?? '',
		startYear: cfg.site?.startYear === undefined ? '' : String(cfg.site.startYear),
		profileName: cfg.profile?.name ?? '',
		birthDate: cfg.profile?.birthDate ?? '',
		avatarUrl: cfg.profile?.avatarUrl ?? '',
		roleZh: cfg.profile?.roles?.['zh-CN'] ?? '',
		roleEn: cfg.profile?.roles?.['en-US'] ?? '',
		quoteZh: cfg.profile?.quotes?.['zh-CN'] ?? '',
		quoteEn: cfg.profile?.quotes?.['en-US'] ?? '',
		repoName: cfg.repository?.name ?? '',
		repoUrl: cfg.repository?.url ?? '',
		repoOwner: cfg.repository?.owner ?? '',
		seoAuthor: cfg.seo?.author ?? '',
		seoDescription: cfg.seo?.description ?? '',
		seoKeywords: (cfg.seo?.keywords ?? []).join(', '),
		seoTwitterId: cfg.seo?.twitterId ?? '',
		wallpaperUrl: cfg.services?.wallpaper?.defaultUrl ?? '',
		wallpaperApiUrl: cfg.services?.wallpaper?.apiUrl ?? '',
		wallpaperMetadataApiUrl: cfg.services?.wallpaper?.metadataApiUrl ?? '',
		githubProxyUrl: cfg.services?.githubProxyUrl ?? '',
		analyticsProxyUrl: cfg.services?.analyticsProxyUrl ?? '',
		codingActivityProxyUrl: cfg.services?.codingActivityProxyUrl ?? '',
		codingLanguagesProxyUrl: cfg.services?.codingLanguagesProxyUrl ?? '',
		amapBrowserKey: cfg.services?.amap?.browserKey ?? '',
		amapServiceHost: cfg.services?.amap?.serviceHost ?? '',
		amapSecurityCode: ''
	});

	const load = useCallback(async () => {
		if (!siteId) return;
		const my = ++epoch.current;
		setStale(false);
		try {
			const [cfgEnv, linkEnv] = await Promise.all([
				getSiteConfig(siteId),
				getSocialLinks(siteId)
			]);
			if (my !== epoch.current) return;
			setConfig(cfgEnv.config);
			setDigest(cfgEnv.digest);
			setSecuritySet(cfgEnv.amapSecurityCodeSet);
			setEffectiveOrigin(cfgEnv.effectiveOrigin);
			setForm(toForm(cfgEnv.config));
			setLinks(linkEnv.links.map((link) => ({ id: ++lastLinkId.current, link })));
			setLinksDigest(linkEnv.digest);
			setDirty(false);
			setLinksDirty(false);
			setConflict(false);
			setSecurityInput('');
			setErrorKey(null);
			setValidationError(null);
		} catch (err) {
			if (my !== epoch.current) return;
			const keepConfig = isTemporaryReadFailure(err);
			setStale(keepConfig);
			if (!keepConfig) {
				setConfig(null);
				setForm(null);
				setLinks([]);
				setDirty(false);
				setLinksDirty(false);
				setSecurityInput('');
				setConflict(false);
			}
			const key = apiErrorKey(err);
			if (key === 'error.unauthenticated') {
				navigate('/login');
				return;
			}
			setErrorKey(key ?? 'error.generic');
		}
	}, [siteId, navigate]);

	useEffect(() => {
		if (!siteId) return;
		epoch.current++;
		setSite(null);
		setConfig(null);
		setForm(null);
		setDirty(false);
		setLinksDirty(false);
		setSecurityInput('');
		setErrorKey(null);
		setSaving(false);
		let cancelled = false;
		getSite(siteId)
			.then((s) => {
				if (!cancelled) setSite(s);
			})
			.catch(() => {});
		void load();
		return () => {
			epoch.current++;
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [siteId]);

	function patch(delta: Partial<ConfigForm>) {
		setDirty(true);
		setValidationError(null);
		setForm((prev) => (prev ? { ...prev, ...delta } : prev));
	}

	function field(label: string, key: keyof ConfigForm, placeholder = '', multiline = false) {
		const input = {
			size: 'small' as const,
			value: form ? form[key] : '',
			placeholder,
			disabled: !editable || saving,
			onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
				patch({ [key]: event.target.value })
		};
		return (
			<label className="field">
				<span className="field-label">{label}</span>
				{multiline ? (
					<Input.TextArea {...input} rows={3} classNames={{ textarea: 'auto-grow-field' }} />
				) : (
					<Input {...input} />
				)}
			</label>
		);
	}

	async function handleSave() {
		if (!siteId || !form || !config || saving) return;
		for (const [value, previous] of [
			[form.startDate, config.site.startDate ?? ''],
			[form.birthDate, config.profile.birthDate ?? '']
		]) {
			if (
				value !== previous &&
				value &&
				(!validCalendarDate(value) || value.startsWith('0000-'))
			) {
				setValidationError('config.invalidDate');
				return;
			}
		}
		if (
			form.startYear !== String(config.site.startYear ?? '') &&
			form.startYear &&
			!/^[1-9]\d{0,3}$/.test(form.startYear)
		) {
			setValidationError('config.invalidYear');
			return;
		}
		try {
			const url = new URL(form.siteUrl);
			if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) throw new Error();
		} catch {
			setValidationError('config.invalidUrl');
			return;
		}
		setValidationError(null);
		const requestEpoch = epoch.current;
		setSaving(true);
		try {
			const next: SiteConfig = {
				...config,
				site: {
					...config.site,
					url: form.siteUrl,
					startDate: form.startDate,
					startYear: form.startYear === '' ? undefined : Number(form.startYear)
				},
				profile: {
					...config.profile,
					name: form.profileName,
					birthDate: form.birthDate,
					avatarUrl: form.avatarUrl,
					roles: { ...config.profile.roles, 'zh-CN': form.roleZh, 'en-US': form.roleEn },
					quotes: { ...config.profile.quotes, 'zh-CN': form.quoteZh, 'en-US': form.quoteEn }
				},
				repository: {
					...config.repository,
					name: form.repoName,
					url: form.repoUrl,
					owner: form.repoOwner
				},
				seo: {
					...config.seo,
					twitterId: form.seoTwitterId,
					author: form.seoAuthor,
					description: form.seoDescription,
					keywords: form.seoKeywords
						.split(',')
						.map((s) => s.trim())
						.filter(Boolean)
				},
				services: {
					...config.services,
					wallpaper: {
						...config.services?.wallpaper,
						defaultUrl: form.wallpaperUrl,
						apiUrl: form.wallpaperApiUrl,
						metadataApiUrl: form.wallpaperMetadataApiUrl
					},
					githubProxyUrl: form.githubProxyUrl,
					analyticsProxyUrl: form.analyticsProxyUrl,
					codingActivityProxyUrl: form.codingActivityProxyUrl,
					codingLanguagesProxyUrl: form.codingLanguagesProxyUrl,
					amap: {
						...config.services?.amap,
						browserKey: form.amapBrowserKey,
						serviceHost: form.amapServiceHost
					}
				}
			};
			// The security code is write-only: send it only when the user
			// typed something; an explicit empty field keeps the stored value.
			const securityCode = securityInput !== '' ? securityInput : undefined;
			const saved = await putSiteConfig(siteId, next, digest, securityCode);
			if (requestEpoch !== epoch.current) return;
			setDigest(saved.digest);
			setConfig(saved.config);
			setForm(toForm(saved.config));
			setSecuritySet(saved.amapSecurityCodeSet ?? false);
			setSecurityInput('');
			setDirty(false);
			setConflict(false);
			feedback.success(t('config.saved'));
		} catch (err) {
			if (requestEpoch !== epoch.current) return;
			if (apiErrorKey(err) === 'error.conflict') {
				setConflict(true);
			} else {
				const key = apiErrorKey(err);
				if (key !== null) feedback.warning(t(key));
			}
		} finally {
			if (requestEpoch === epoch.current) setSaving(false);
		}
	}

	async function handleSaveLinks() {
		if (!siteId || saving) return;
		const requestEpoch = epoch.current;
		setSaving(true);
		try {
			const saved = await putSocialLinks(siteId, links.map(({ link }) => link), linksDigest);
			if (requestEpoch !== epoch.current) return;
			setLinksDigest(saved.digest);
			setLinks(saved.links.map((link, index) => ({ id: links[index]?.id ?? ++lastLinkId.current, link })));
			setLinksDirty(false);
			feedback.success(t('config.saved'));
		} catch (err) {
			if (requestEpoch !== epoch.current) return;
			const key = apiErrorKey(err);
			if (key !== null) feedback.warning(t(key));
		} finally {
			if (requestEpoch === epoch.current) setSaving(false);
		}
	}

	const [params] = usePageQuery();
	const owner = site?.siteId === siteId && site?.role === 'owner';
	const tab = owner && params.get('tab') === 'payments' ? 'payments' :
		queryChoice(params, 'tab', ['general', 'services', 'links'], 'general');
	const payments = usePaymentSettings(owner ? siteId : undefined, tab === 'payments');
	function editLink(id: number, patch: Partial<SocialLink>) {
		setLinks((current) => current.map((item) => item.id === id ? { id, link: { ...item.link, ...patch } } : item));
		setLinksDirty(true);
	}
	const tabs = <SiteSettingsTabs value={tab} owner={owner} disabled={saving || payments.saving} />;
	const editable = site !== null && (site.role === 'owner' || site.role === 'editor');
	useUnsavedGuard(
		editable && (dirty || linksDirty || securityInput !== '' || saving || payments.dirty || payments.saving),
		(current, next) => !saving && !payments.saving && current.pathname === next.pathname
	);

	const headerActions = tab === 'payments' ? payments.actions : (
		<div className="control-group">
			{conflict ? (
				<Button disabled={saving} onClick={() => void load()}>
					{t('posts.conflictAction')}
				</Button>
			) : null}
			<ActionButton
				type="primary"
				loading={saving}
				disabledReason={
					!editable ? t('error.forbidden') :
					(tab === 'links' ? !linksDirty : !dirty && securityInput === '') ? t('common.noChanges') : undefined
				}
				onClick={() => void (tab === 'links' ? handleSaveLinks() : handleSave())}
			>
				<Trans text={t('common.save')} />
			</ActionButton>
		</div>
	);
	const headerActive = usePageHeader({ leading: tabs, actions: form ? headerActions : undefined });

	if (form === null) {
		return (
			<div className="page-stack">
				{!headerActive && tabs}
				{errorKey ? (
					<Alert
						type="error"
						showIcon
						title={t(errorKey)}
						action={<RetryButton onClick={() => void load()} />}
					/>
				) : (
					<PageLoading spec="page" label={t('common.loading')} />
				)}
			</div>
		);
	}

	return (
		<div className="page-stack">
			{!headerActive ? (
				<div className="table-panel-header">
					{tabs}
					{headerActions}
				</div>
			) : null}
			{conflict ? (
				<Alert
					type="warning"
					showIcon
					title={t('posts.conflictTitle')}
					description={t('posts.conflictBody')}
					style={{ marginBottom: 12 }}
				/>
			) : null}
			{errorKey !== null ? (
				<Alert type="error" showIcon title={t(errorKey)} description={stale && t('common.staleData')}
					style={{ marginBottom: 12 }} />
			) : null}
			{validationError && <Alert type="error" showIcon title={t(validationError)} />}
			{site?.role === 'viewer' && (
				<Alert type="info" showIcon title={t('settings.viewerNotice')} />
			)}
			{tab === 'general' && (
				<div className="workspace-grid">
					<Panel flush={false} title={t('config.originSection')}>
						<div className="form-grid">
							{field(t('config.siteUrl'), 'siteUrl', 'https://…')}
							{field(t('config.startDate'), 'startDate', 'YYYY-MM-DD')}
							{field(t('config.startYear'), 'startYear', '2026')}
						</div>
						{effectiveOrigin ? (
							<>
								<div className="control-group">
									<span className="version-text">{effectiveOrigin}</span>
									<Tooltip title={t('config.originHint')}>
										<Button
											type="text"
											size="small"
											icon={<Icon name="info" size={14} />}
											aria-label={t('config.originSection')}
										/>
									</Tooltip>
								</div>
							</>
						) : (
							<Typography.Text type="secondary">{t('config.originPending')}</Typography.Text>
						)}
					</Panel>
					<Panel flush={false} className="workspace-half" title={t('config.profileSection')}>
						<div className="form-grid">
							{field(t('config.profileName'), 'profileName')}
							{field(t('config.avatar'), 'avatarUrl', 'https://…')}
							{field(t('config.birthDate'), 'birthDate', '2000-01-01')}
						</div>
						<div className="form-grid">
							{field(`${t('config.role')} (zh)`, 'roleZh')}
							{field(`${t('config.role')} (en)`, 'roleEn')}
						</div>
						<div className="form-grid">
							{field(`${t('config.quote')} (zh)`, 'quoteZh')}
							{field(`${t('config.quote')} (en)`, 'quoteEn')}
						</div>
					</Panel>
					<Panel flush={false} className="workspace-half" title={t('config.seoSection')}>
						<div className="form-grid">
							{field(t('config.seoAuthor'), 'seoAuthor')}
							{field(t('config.repoName'), 'repoName')}
							{field(t('config.repoOwner'), 'repoOwner')}
						</div>
						{field(t('config.repoUrl'), 'repoUrl', 'https://github.com/…')}
						{field(t('config.seoDescription'), 'seoDescription', '', true)}
						{field(t('config.seoKeywords'), 'seoKeywords', 'Svelte, Go')}
						{field(t('config.twitterId'), 'seoTwitterId')}
					</Panel>
				</div>
			)}
			{tab === 'services' && (
				<Panel flush={false} title={t('config.servicesSection')}>
					{field(t('config.wallpaper'), 'wallpaperUrl', 'https://…')}
					<div className="form-grid">
						{field(t('config.wallpaperApiUrl'), 'wallpaperApiUrl')}
						{field(t('config.wallpaperMetadataApiUrl'), 'wallpaperMetadataApiUrl')}
					</div>
					<div className="form-grid">
						{field(t('config.githubProxyUrl'), 'githubProxyUrl')}
						{field(t('config.analyticsProxyUrl'), 'analyticsProxyUrl')}
						{field(t('config.codingActivityProxyUrl'), 'codingActivityProxyUrl')}
						{field(t('config.codingLanguagesProxyUrl'), 'codingLanguagesProxyUrl')}
					</div>
					<div className="form-grid">
						{field(t('config.amapKey'), 'amapBrowserKey')}
						{field(t('config.amapServiceHost'), 'amapServiceHost', 'https://…/_AMapService')}
						<label className="field">
							<span className="field-label">
								AMap {t('config.securityCode')} {securitySet ? `(${t('config.securitySet')})` : ''}
							</span>
							<Input.Password
								size="small"
								value={securityInput}
								disabled={!editable || saving}
								placeholder={t('config.securityPlaceholder')}
								onChange={(e) => setSecurityInput(e.target.value)}
							/>
						</label>
					</div>
				</Panel>
			)}
			{tab === 'payments' && payments.body}
			{tab === 'links' && (
				<Panel flush={false}
					title={t('config.socialSection')}
					actions={
						editable ? (
							<div className="control-group">
								<Button
									size="small"
									icon={<Icon name="plus" size={15} />}
									disabled={saving}
									onClick={() => {
										const id = ++lastLinkId.current;
										setLinks((current) => [...current, { id, link: { name: '', href: '' } }]);
										setLinksDirty(true);
									}}
								>
									{t('config.addLink')}
								</Button>
							</div>
						) : null
					}
				>
					{links.length === 0 ? (
						<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('config.noLinks')} />
					) : (
						<div className="social-links" role="list" aria-label={t('config.socialSection')}>
							<Listy
								items={links}
								rowKey="id"
								virtual={false}
								rowHoverable={false}
								itemRender={({ id, link }, index) => (
									<div role="listitem" className="social-link-row">
										<label className="field">
											<span className="field-label">{t('friends.fieldName')}</span>
											<Input
												size="small"
												aria-label={`${t('friends.fieldName')} ${index + 1}`}
												value={link.name}
												disabled={!editable || saving}
												onChange={(e) => editLink(id, { name: e.target.value })}
											/>
										</label>
										<label className="field">
											<span className="field-label">{t('config.linkUrl')}</span>
											<Input
												size="small"
												aria-label={`${t('config.linkUrl')} ${index + 1}`}
												placeholder="https://… / mailto:…"
												value={link.href}
												disabled={!editable || saving}
												onChange={(e) => editLink(id, { href: e.target.value })}
											/>
										</label>
										<label className="field">
											<span className="field-label">{t('config.linkIcon')}</span>
											<Input
												size="small"
												aria-label={`${t('config.linkIcon')} ${index + 1}`}
												value={link.icon ?? ''}
												disabled={!editable || saving}
												onChange={(e) => editLink(id, { icon: e.target.value })}
											/>
										</label>
										{editable && (
											<Button
												size="small"
												type="text"
												danger
												className="social-link-remove"
												disabled={saving}
												aria-label={`${t('common.delete')} ${link.name || index + 1}`}
												icon={<Icon name="x" size={15} />}
												onClick={() => {
													setLinks((current) => current.filter((item) => item.id !== id));
													setLinksDirty(true);
												}}
											/>
										)}
									</div>
								)}
							/>
						</div>
					)}
				</Panel>
			)}
		</div>
	);
}
