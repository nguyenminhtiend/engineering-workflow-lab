import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TodosPage } from './TodosPage';
import { WelcomeMessage } from './WelcomeMessage';
import './styles.css';

const steps = [
  {
    title: 'Design in Figma',
    description: 'Sketch the screen and apply the shared color and spacing tokens.',
  },
  {
    title: 'Build locally',
    description: 'Implement the page in React and run pnpm dev to see it in the browser.',
  },
  {
    title: 'Preview the change',
    description: 'Run the checks, open a pull request, and review the Cloudflare preview.',
  },
];

const root = document.getElementById('root');

if (!root) {
  throw new Error('Missing root element');
}

createRoot(root).render(
  <StrictMode>
    {window.location.pathname.replace(/\/$/, '') === '/todos' ? (
      <TodosPage />
    ) : (
      <main className="welcome">
        <div className="welcome-layout">
          <header>
            <h1 className="welcome-title">
              Engineering
              <br />
              Workflow Lab
            </h1>
            <p className="welcome-intro">
              Take a small web change from a Figma sketch to a live Cloudflare preview.
            </p>
            <a className="workflow-link" href="#workflow">
              View the workflow
            </a>
            <a className="workflow-link" href="/todos">
              Open your todo list
            </a>
            <WelcomeMessage />
          </header>

          <section
            aria-labelledby="workflow-heading"
            className="workflow"
            id="workflow"
            tabIndex={-1}
          >
            <h2 id="workflow-heading">From design to preview</h2>
            <ol className="workflow-steps">
              {steps.map(({ title, description }) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </main>
    )}
  </StrictMode>,
);
