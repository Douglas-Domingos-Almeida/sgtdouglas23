import { createRoot } from 'react-dom/client';
import { AssistenteUca } from './components/AssistenteUca';
import './assistente.css';

const container = document.getElementById('uca-assistente');

if (!container) {
  throw new Error('O elemento do Assistente UCA não foi encontrado.');
}

createRoot(container).render(<AssistenteUca />);
