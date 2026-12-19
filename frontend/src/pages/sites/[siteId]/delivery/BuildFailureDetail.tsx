import { InlineMeta } from '../../../../components/Metadata';
import { Typography } from 'antd';
import type { BuildTask } from '../../../../lib/api/management';
import { t, type MessageKey } from '../../../../lib/i18n/index';

/** Readable names for the documented build stages; unknown stages stay raw. */
const buildStageKeys: Record<string, MessageKey> = {
	'capability-check': 'builds.failureStage.capability-check',
	'theme-lookup': 'builds.failureStage.theme-lookup',
	'theme-changed': 'builds.failureStage.theme-changed',
	'theme-root': 'builds.failureStage.theme-root',
	'theme-source-changed': 'builds.failureStage.theme-source-changed',
	'theme-manifest': 'builds.failureStage.theme-manifest',
	workspace: 'builds.failureStage.workspace',
	snapshot: 'builds.failureStage.snapshot',
	prepare: 'builds.failureStage.prepare',
	content: 'builds.failureStage.content',
	build: 'builds.failureStage.build',
	harvest: 'builds.failureStage.harvest',
	interrupted: 'builds.failureStage.interrupted',
	internal: 'builds.failureStage.internal'
};

export default function BuildFailureDetail({ failure }: { failure: NonNullable<BuildTask['failure']> }) {
	const legacyTermination = failure.exitCode === -1;
	const key = Object.hasOwn(buildStageKeys, failure.stage) ? buildStageKeys[failure.stage] : undefined;
	return (
		<div>
			<Typography.Text type="danger">
				<InlineMeta items={[
					`${t('builds.failureStage')} ${key ? t(key) : failure.stage}`,
					failure.exitCode !== undefined && !legacyTermination && `${t('builds.exitCode')} ${failure.exitCode}`
				]} />
			</Typography.Text>
			<div>{failure.stage === 'content' ? t('delivery.contentChanged') : legacyTermination ? t('builds.legacyTermination') : failure.message}</div>
		</div>
	);
}
