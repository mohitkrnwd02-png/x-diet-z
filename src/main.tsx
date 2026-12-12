import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { isAuthorizedOrigin, initAppShield, UnauthorizedAlertScreen } from './utils/appShield';

initAppShield();

const rootElement = document.getElementById('root')!;
const root = createRoot(rootElement);

if (!isAuthorizedOrigin()) {
  root.render(<UnauthorizedAlertScreen />);
} else {
  root.render(<App />);
}
