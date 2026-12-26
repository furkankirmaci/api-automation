import { createRoot } from 'react-dom/client';
import { App } from './App';
import { flush, load } from './lib/storage';
import { claim, onRequest, takeOver } from './lib/tabs';
import './style.css';

const root = createRoot(document.getElementById('root')!);

async function start() {
  const saved = await load();
  // A new key, so that nothing of an earlier state stays
  root.render(<App key={Date.now()} saved={saved} />);
}

function elsewhere() {
  const here = async () => {
    await takeOver(elsewhere);
    await start();
  };
  root.render(
    <main className="welcome">
      <div>
        <h2>Open in another tab</h2>
        <p>The app works in one tab at a time, so that no edits get lost.</p>
        <div className="actions">
          <button type="button" className="primary" onClick={here}>
            Use it here
          </button>
        </div>
      </div>
    </main>,
  );
}

onRequest(async () => {
  await flush();
  elsewhere();
});
addEventListener('pagehide', flush);

claim(elsewhere).then((mine) => (mine ? start() : elsewhere()));
