import { Alert, Button } from 'antd';
import DataTable from '../../components/DataTable';
import {
	apiAuthentication,
	apiVersionDescription,
	apiVersionLabel,
	type ApiCatalog,
	type ApiOperation
} from '../../lib/apiCatalog';
import { t } from '../../lib/i18n/index';

export default function ApiOperationDetail({
	operation,
	catalog,
	copied,
	copyError,
	onCopyPath
}: {
	operation: ApiOperation;
	catalog: ApiCatalog;
	copied: boolean;
	copyError?: string;
	onCopyPath: () => void;
}) {
	return (
		<div className="api-operation-detail">
			<div className="api-operation-heading">
				<code className="api-path">
					{operation.method} {operation.path}
				</code>
				<Button size="small" onClick={onCopyPath}>
					{copied ? t('api.copied') : t('api.copyPath')}
				</Button>
			</div>
			{copyError && <Alert type="error" showIcon title={copyError} />}
			{operation.description && <p className="api-description">{operation.description}</p>}
			{/* Two columns across the expanded row: what an operation is and
			    who may call it on the left, what it takes and returns on the
			    right, so the wide row is used instead of a narrow strip. */}
			<div className="api-operation-columns">
				<div className="api-operation-column">
					<section>
						<h3>{t('api.version')}</h3>
						<p>
							<span className="api-version-label version-text">{apiVersionLabel(operation)}</span>
						</p>
						<p className="api-description">{apiVersionDescription(operation)}</p>
					</section>
					<section>
						<h3>{t('api.authentication')}</h3>
						<p>{apiAuthentication(operation, catalog)}</p>
						{operation.permissions.length > 0 && (
							<p className="api-permissions">
								{operation.permissions.map((scope) => (
									<code key={scope}>{scope}</code>
								))}
							</p>
						)}
						{operation.permissionNote && (
							<p className="api-description">{operation.permissionNote}</p>
						)}
					</section>
				</div>
				<div className="api-operation-column">
					<section>
						<h3>{t('api.parameters')}</h3>
						{operation.parameters.length === 0 ? (
							<p className="subtle">{t('api.noParameters')}</p>
						) : (
							<DataTable
								scrollLabel={t('api.parameters')}
								scroll={{ x: 420 }}
								pagination={false}
								rowKey={(parameter) => `${parameter.in}:${parameter.name}`}
								dataSource={operation.parameters}
								columns={[
									{
										title: t('api.parameter'),
										dataIndex: 'name',
										render: (name: string) => <code>{name}</code>
									},
									{ title: t('api.location'), dataIndex: 'in' },
									{
										title: t('api.required'),
										dataIndex: 'required',
										render: (required: boolean) => t(required ? 'api.yes' : 'api.no')
									},
									{
										title: t('api.constraints'),
										render: (_, parameter) => (
											<>
												{parameter.description}
												<pre className="api-schema" tabIndex={0} aria-label={parameter.name}>
													{JSON.stringify(parameter.schema ?? {}, null, 2)}
												</pre>
											</>
										)
									}
								]}
							/>
						)}
					</section>
					<section>
						<h3>{t('api.body')}</h3>
						{operation.requestBody ? (
							<pre className="api-schema" tabIndex={0} aria-label={t('api.body')}>
								{JSON.stringify(operation.requestBody, null, 2)}
							</pre>
						) : (
							<p className="subtle">{t('api.noBody')}</p>
						)}
					</section>
					<section>
						<h3>{t('api.responses')}</h3>
						{Object.entries(operation.responses).map(([status, response]) => (
							<div key={status}>
								<h4>
									<code>{status}</code>{' '}
									{typeof response.description === 'string' ? response.description : ''}
								</h4>
								<pre
									className="api-schema"
									tabIndex={0}
									aria-label={t('api.responseStatus', { status })}
								>
									{JSON.stringify(response, null, 2)}
								</pre>
							</div>
						))}
					</section>
				</div>
			</div>
		</div>
	);
}
