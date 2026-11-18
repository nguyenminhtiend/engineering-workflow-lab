import { TodosPage } from './todos/TodosPage.tsx';
import { WelcomePage } from './welcome/WelcomePage.tsx';

export function App() {
  const path = window.location.pathname.replace(/\/$/, '');
  return path === '/todos' ? <TodosPage /> : <WelcomePage />;
}
