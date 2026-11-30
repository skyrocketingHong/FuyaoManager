import './lib/time/temporal';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { StyleProvider } from '@ant-design/cssinjs';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import App from './App';
import AppearanceProvider from './components/AppearanceProvider';
import RouteErrorPage from './components/RouteErrorPage';
import { withPageTransitions } from './lib/navigation/pageTransition';
import './styles/base.css';
import './styles/surface-geometry.css';
import './styles/shell.css';
import './styles/sidebar/sidebar.css';
import './styles/statusbar/statusbar.css';
import './styles/pages.css';
import './styles/post-editor.css';
import './styles/appearance.css';
import './styles/admin.css';

// A data router is required for the unsaved-changes navigation blocker, and
// runs the cross-fade for page changes.
const router = withPageTransitions(
	createBrowserRouter([{ path: '*', element: <App />, errorElement: <RouteErrorPage /> }])
);

ReactDOM.createRoot(document.getElementById('root')!).render(
	<React.StrictMode>
		<StyleProvider layer>
			<AppearanceProvider>
				<RouterProvider router={router} />
			</AppearanceProvider>
		</StyleProvider>
	</React.StrictMode>
);
