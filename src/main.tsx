import { createRoot } from 'react-dom/client';
import { App } from './App';
import { load } from './lib/storage';
import './style.css';

load().then((saved) => createRoot(document.getElementById('root')!).render(<App saved={saved} />));
