import { Tooltip } from 'antd';
import { Link, useLocation, type LinkProps } from 'react-router-dom';
import { replayIcon } from '../icons/Icon';

export default function SidebarLink({ to, tooltip, ...props }: Omit<LinkProps, 'to' | 'onClick'> & {
	to: string;
	tooltip?: string;
}) {
	const { pathname } = useLocation();
	return (
		<Tooltip title={tooltip} placement="right" trigger={['hover', 'focus']}>
			<Link
				{...props}
				to={to}
				onClick={(event) => {
					if (to === pathname && event.button === 0 &&
						!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
						event.preventDefault();
					}
					replayIcon(event.currentTarget);
				}}
			/>
		</Tooltip>
	);
}
