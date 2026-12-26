import { Descriptions, Space, Typography } from 'antd';
import { siteKindText, timeText } from '../../../../lib/admin/presentation';
import type { CaddyConfig } from '../../../../lib/api/caddy';
import { t } from '../../../../lib/i18n';
import EntranceVerification from './EntranceVerification';

export default function EntranceSummary({ config }: { config: CaddyConfig }) {
	const definition = config.definition;
	const ownEntrance = config.sourceKey?.startsWith('managed-');
	const activeEntrance = config.appliedEntrance;
	const target = ownEntrance ? activeEntrance?.redirectUrl : definition?.redirect?.location;
	const targetBase = target?.split('{')[0];
	return (
		<Descriptions
			column={1}
			items={[
				...(config.management?.appliedRevision != null ? [{
					key: 'applied', label: t('overview.appliedRevision'),
					children: <code>#{config.management.appliedRevision}</code>
				}] : []),
				...(config.originUrl
					? [
							{
								key: 'origin',
								label: t('caddy.entrance'),
								children:
									ownEntrance && config.capabilities.edit ? (
										<EntranceVerification
											key={`${config.originUrl}:${config.management?.appliedRevision}`}
											siteId={config.siteId}
											originUrl={config.originUrl}
										/>
									) : (
										<a href={config.originUrl} target="_blank" rel="noreferrer">
											{config.originUrl}
										</a>
									)
							}
						]
					: []),
				{
					key: 'kind',
					label: t('caddy.kind'),
					children: siteKindText(config.kind)
				},
				{
					key: 'hosts',
					label: t('caddy.hosts'),
					children: (
						<Space orientation="vertical">
							{(ownEntrance ? activeEntrance?.hosts : definition?.hosts)?.map(
								(host) => (
									<Typography.Text key={host} copyable>
										{host}
									</Typography.Text>
								)
							)}
						</Space>
					)
				},
				{
					key: 'listen',
					label: t('caddy.listen'),
					children: (
						<code>
							{ownEntrance ? activeEntrance?.listener : definition?.listen?.join(', ')}
						</code>
					)
				},
				...(ownEntrance
					? [
							{
								key: 'entranceStatus',
								label: t('caddy.entrance'),
								children: t(
									activeEntrance?.enabled
										? 'caddy.entranceActive'
										: 'caddy.entranceInactive'
								)
							}
						]
					: []),
				...(definition?.root
					? [
							{
								key: 'root',
								label: t('caddy.root'),
								children: <Typography.Text copyable>{definition.root}</Typography.Text>
							}
						]
					: []),
				...(activeEntrance?.upstream ? [{
					key: 'upstream', label: t('caddy.target'), children: <code>{activeEntrance.upstream}</code>
				}] : []),
				...(target
					? [
							{
								key: 'redirect',
								label: t('caddy.target'),
								children: (
									<Space orientation="vertical">
										<code>{target}</code>
										{targetBase && /^https?:\/\//.test(targetBase) && (
											<a href={targetBase} target="_blank" rel="noreferrer">
												{t('caddy.openTarget')}
											</a>
										)}
									</Space>
								)
							},
							{
								key: 'status',
								label: 'HTTP',
								children: ownEntrance
									? activeEntrance?.redirectStatus
									: definition?.redirect?.statusCode
							}
						]
					: []),
				{ key: 'sync', label: t('caddy.synced'), children: timeText(config.syncedAt) }
			]}
		/>
	);
}
