import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Popconfirm } from 'antd';
import Trans from '../../../../components/i18n/Trans';
import { currentAuthGeneration } from '../../../../lib/api/client';
import { canEditSite, closePreviewLink, createPreviewLink, type BuildTask, type Site } from '../../../../lib/api/management';
import { apiErrorKey } from '../../../../lib/i18n/errors';
import { t } from '../../../../lib/i18n/index';
import { useFeedback } from '../../../../lib/ui/feedback';

interface Preview {
	popup?: Window;
	opening?: { cancelled: boolean };
	closing?: boolean;
	issuedFrom?: BuildTask;
}

export function useDeliveryPreview(site: Site, reload: () => void): (build: BuildTask) => ReactNode {
	const { siteId } = site;
	const feedback = useFeedback();
	const authGeneration = currentAuthGeneration();
	const lifecycle = useRef<{ siteId: string } | null>(null);
	const previews = useRef(new Map<string, Preview>());
	const [controls, setControls] = useState<ReadonlyMap<string, Preview>>(() => new Map());

	useLayoutEffect(() => {
		lifecycle.current = { siteId };
		return () => { lifecycle.current = null; };
	}, [siteId]);

	function commandScope() {
		const mounted = lifecycle.current;
		return () => mounted !== null && mounted.siteId === siteId && mounted === lifecycle.current &&
			authGeneration === currentAuthGeneration();
	}

	function update(key: string, preview: Preview, current: () => boolean) {
		if (preview.popup || preview.opening || preview.closing) previews.current.set(key, preview);
		else previews.current.delete(key);
		if (current()) setControls(new Map(previews.current));
	}

	async function open(build: BuildTask, key: string) {
		const current = commandScope();
		const preview = previews.current.get(key);
		if (!current() || preview?.opening || preview?.closing) return;
		// The issuance already succeeded while the original list snapshot still shows inactive.
		if (preview?.popup && !preview.popup.closed && (build.previewActive || preview.issuedFrom === build)) {
			preview.popup.focus();
			return;
		}

		// Open synchronously during the click, then sever the opener before crossing origins.
		const popup = window.open('', '_blank');
		if (!popup) {
			feedback.warning(t('builds.previewBlocked'));
			return;
		}
		popup.opener = null;
		const opening = { cancelled: false };
		update(key, { popup, opening }, current);
		let navigated = false;
		try {
			const link = await createPreviewLink(siteId, build.id);
			if (!current() || opening.cancelled || popup.closed) return;
			popup.location.href = link.url;
			navigated = true;
			reload();
		} catch (error) {
			if (current() && !opening.cancelled) feedback.warning(t(apiErrorKey(error) ?? 'error.generic'));
		} finally {
			if (!navigated && !popup.closed) popup.close();
			const latest = previews.current.get(key);
			if (latest?.opening === opening) {
				update(key, { ...latest, opening: undefined, popup: navigated ? popup : undefined,
					issuedFrom: navigated ? build : undefined }, current);
			}
		}
	}

	async function close(build: BuildTask, key: string) {
		const current = commandScope();
		const preview = previews.current.get(key);
		if (!current() || preview?.closing) return;
		// Closing invalidates a link request before either server response settles.
		if (preview?.opening) preview.opening.cancelled = true;
		update(key, { ...preview, closing: true }, current);
		let closed = false;
		try {
			await closePreviewLink(siteId, build.id);
			closed = true;
			if (preview?.popup && !preview.popup.closed) preview.popup.close();
			if (!current()) return;
			feedback.success(t('builds.previewClosed'));
			reload();
		} catch (error) {
			if (current()) feedback.warning(t(apiErrorKey(error) ?? 'error.generic'));
		} finally {
			const latest = previews.current.get(key);
			update(key, { ...latest, closing: false, popup: closed ? undefined : latest?.popup,
				issuedFrom: closed ? undefined : latest?.issuedFrom }, current);
		}
	}

	return (build) => {
		if (build.siteId !== siteId || build.status !== 'succeeded') return null;
		const key = `${authGeneration}/${siteId}/${build.id}`;
		const preview = controls.get(key);
		return (
			<>
				{(build.artifactState ?? 'available') === 'available' && (
					<Button size="small" loading={!!preview?.opening} disabled={preview?.closing}
						onClick={() => void open(build, key)}>
						<Trans text={t('builds.preview')} />
					</Button>
				)}
				{canEditSite(site) && (build.previewActive || preview?.opening || preview?.popup) && (
				<Popconfirm title={t('builds.previewCloseConfirm')} onConfirm={() => void close(build, key)}>
						<Button size="small" loading={preview?.closing}>
							<Trans text={t('builds.previewClose')} />
						</Button>
					</Popconfirm>
				)}
			</>
		);
	};
}
