import './lib/time/temporal';
import './lib/uiDefaults';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { StyleProvider } from '@ant-design/cssinjs';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import App from './App';
import AppearanceProvider from './components/AppearanceProvider';
import RouteErrorPage from './components/RouteErrorPage';
import { withPageTransitions } from './lib/navigation/pageTransition';
import { sessionSnapshot, subscribeSession } from './lib/session/index';
import { initDecorationRuntime } from './lib/ui/decorationPreferences';
import { loadDecorationRuntime } from './lib/ui/decorationRuntime';
import 'manager-ui/styles.css';
import './styles/base.css';
import './styles/surface-geometry.css';
import './styles/shell.css';
import './styles/sidebar/sidebar.css';
import './styles/statusbar/statusbar.css';
import './styles/pages.css';
import 'manager-ui/motion/decoration.css';
import 'manager-ui/styles/decoration-surfaces.css';
import './pages/content/posts/post-editor.css';
import './pages/appearance/appearance.css';
import './pages/users/users.css';

// A data router is required for the unsaved-changes navigation blocker, and
// runs the cross-fade for page changes.
const router = withPageTransitions(
	createBrowserRouter([{ path: '*', element: <App />, errorElement: <RouteErrorPage /> }])
);

void initDecorationRuntime(async () => {
	await new Promise<void>(resolve => {
		const ready = () => {
			if (sessionSnapshot().status !== 'authenticated') return;
			stop();
			resolve();
		};
		const stop = subscribeSession(ready);
		ready();
	});
	return loadDecorationRuntime();
});
ReactDOM.createRoot(document.getElementById('root')!).render(
	<React.StrictMode>
		<StyleProvider layer>
			<AppearanceProvider>
				<RouterProvider router={router} />
			</AppearanceProvider>
		</StyleProvider>
	</React.StrictMode>
);
