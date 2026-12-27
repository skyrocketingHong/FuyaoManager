import { useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { skinDefinition } from 'manager-ui/theme';
import { Dropdown, Tooltip } from 'antd';
import { useNavigate } from 'react-router-dom';
import { i18nSnapshot, setLocale, subscribeI18n, t } from '../../lib/i18n/index';
import { sessionSnapshot, signOut, subscribeSession } from '../../lib/session/index';
import { themeSnapshot, subscribeTheme, toggleTheme } from '../../lib/theme/index';
import { confirmLeave, revokeLeave } from '../../lib/editing/leaveGuard';
import Icon, { replayIcon } from '../icons/Icon';

export default function AccountMenu({ compact }: { compact: boolean }) {
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const { dark, skin } = useSyncExternalStore(subscribeTheme, themeSnapshot);
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const navigate = useNavigate();
	const [open, setOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const closeAndRefocus = () => {
		setOpen(false);
		trigger.current?.focus({ preventScroll: true });
	};
	const handleEscape = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || !open) return;
		event.preventDefault();
		event.stopPropagation();
		closeAndRefocus();
	};
	const user = session.status === 'authenticated' ? session.user : null;
	if (!user) return null;
	const name = user.username;
	const themeLabel = t(dark ? 'app.theme.light' : 'app.theme.dark');

	return (
		<Dropdown
			open={open}
			onOpenChange={setOpen}
			placement="topLeft"
			trigger={['click']}
			autoFocus
			menu={{
				onClick: closeAndRefocus,
				onKeyDown: handleEscape,
				items: [
					{
						key: 'identity',
						type: 'group',
						label: user.displayName || name,
						children: []
					},
					{
						key: 'binding',
						type: 'group',
						label: t(session.passkeyBound ? 'account.passkeyBound' : 'account.passkeyUnbound'),
						children: []
					},
					{ type: 'divider' },
					{
						key: 'account-settings',
						icon: <Icon name="userRound" size={16} />,
						label: t('nav.account'),
						onClick: () => navigate('/account')
					},
					{
						key: 'appearance',
						icon: <Icon name="monitor" size={16} />,
						label: t('nav.appearance'),
						onClick: () => navigate('/appearance')
					},
					{
						key: 'locale',
						icon: <Icon name="languages" size={16} />,
						label: t('app.localeSwitch'),
						onClick: () => setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')
					},
					{
						key: 'theme',
						icon: <Icon name={dark ? 'sun' : 'moon'} size={16} />,
						label: !!skinDefinition(skin).fixedMode ? t('appearance.darkOnly') : themeLabel,
						disabled: !!skinDefinition(skin).fixedMode,
						onClick: toggleTheme
					},
					{ type: 'divider' },
					{
						key: 'signout',
						label: t('app.signOut'),
						onClick: () => {
							void confirmLeave().then((ok) => {
								if (!ok) return;
								signOut()
									.then(() => navigate('/login', { replace: true }))
									.catch(() => revokeLeave());
							});
						}
					}
				]
			}}
		>
			<Tooltip title={compact && !open ? name : null} placement="right" trigger={['hover', 'focus']}>
				<button
					ref={trigger}
					type="button"
					className="sidebar-row sidebar-account"
					aria-haspopup="menu"
					aria-expanded={open}
					aria-label={name}
					onKeyDown={handleEscape}
					onClick={(event) => replayIcon(event.currentTarget)}
				>
					<span className="sidebar-icon"><Icon name="userRound" size={20} /></span>
					<span className="sidebar-row-label">{name}</span>
					<span className="sidebar-action-trailing"><Icon name="chevronsUpDown" size={13} /></span>
				</button>
			</Tooltip>
		</Dropdown>
	);
}
