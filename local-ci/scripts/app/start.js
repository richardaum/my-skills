import { follow } from './live.js';

follow({
  document,
  location,
  sessionStorage,
  fetch: (path) => fetch(path, { cache: 'no-store' }),
  EventSource,
  parse: (html) => new DOMParser().parseFromString(html, 'text/html'),
});

document.addEventListener('click', async (event) => {
  const button = event.target.closest('button.copy');
  if (!button) return;
  const label = button.querySelector('span');
  const { prompt, label: usual, copied, failed } = button.dataset;
  try {
    await navigator.clipboard.writeText(prompt);
    label.textContent = copied;
  } catch {
    label.textContent = failed;
  }
  setTimeout(() => (label.textContent = usual), 2000);
});
