import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { isAuthorizedOrigin, initAppShield, UnauthorizedAlertScreen } from './utils/appShield';

initAppShield();

const rootElement = document.getElementById('root')!;
const root = createRoot(rootElement);

// Defense #10: Clickjacking protection (block unauthorized external iframes)
let isEmbeddedInUnauthorizedIframe = false;
try {
  if (window.top !== window.self) {
    const hostname = window.location.hostname;
    const isAllowedPreview =
      hostname.endsWith('.goog') ||
      hostname.endsWith('.usercontent.goog') ||
      hostname.endsWith('.run.app') ||
      hostname.endsWith('.preview.app') ||
      hostname.endsWith('.aistudio.google.com') ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1';
    if (!isAllowedPreview) {
      isEmbeddedInUnauthorizedIframe = true;
    }
  }
} catch {
  isEmbeddedInUnauthorizedIframe = true;
}

if (!isAuthorizedOrigin() || isEmbeddedInUnauthorizedIframe) {
  root.render(<UnauthorizedAlertScreen />);
} else {
  root.render(<App />);
}
