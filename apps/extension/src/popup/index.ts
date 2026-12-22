/** The switch between demo mode and strict mode. */
import { isStrict, setStrict } from '../shared/settings';

const strict = document.querySelector<HTMLInputElement>('#strict')!;
const mode = document.querySelector<HTMLElement>('#mode')!;

async function show(): Promise<void> {
  strict.checked = await isStrict(chrome.storage.local);
  strict.disabled = false;
  mode.textContent = strict.checked
    ? 'Strict mode is on.'
    : 'Demo mode is on: test documents and demo credentials are accepted.';
}
strict.addEventListener('change', () => {
  void setStrict(chrome.storage.local, strict.checked).then(show, show);
});
void show();
