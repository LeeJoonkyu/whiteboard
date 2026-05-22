import ReactDOM from 'react-dom/client';
import { App } from './App';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Root element not found');
}

// StrictMode disabled — interacts badly with Yjs/y-websocket lifecycle and the
// sticky-note edit-state flow. Components are not StrictMode-safe yet; would
// need refactor (e.g. derive doc from a stable singleton context) to re-enable.
ReactDOM.createRoot(root).render(<App />);
