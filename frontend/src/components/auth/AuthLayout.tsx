import type { ReactNode } from 'react';
import { LoginSurface, LoginMotionToggle } from 'manager-ui/motion/LoginSurface';
import { LoginTitle } from 'manager-ui/motion/LoginText';
import 'manager-ui/motion/login.css';
import { t } from '../../lib/i18n/index';

export default function AuthLayout({ children }: { children: ReactNode }) {
	return (
		<LoginSurface className="auth-screen auth-layout">
			<div className="auth-layout-inner">
				<header className="auth-identity">
					<LoginTitle value="FuyaoManager" slogans={[t('auth.workspace')]} />
				</header>
				<div className="auth-stack">{children}</div>
			</div>
			<LoginMotionToggle className="auth-motion-toggle" pause={t('auth.pauseMotion')} resume={t('auth.resumeMotion')} />
		</LoginSurface>
	);
}
