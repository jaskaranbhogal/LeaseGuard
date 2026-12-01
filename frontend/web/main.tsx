import { createRoot } from 'react-dom/client';
import { Alert } from 'react-native';
import App from '../App';
import PwaControls from './PwaControls';
import './styles.css';
// RN Web has no native Alert presenter. Keep existing actions and explicit choices.
Alert.alert = (title, message, buttons) => {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', title || 'LeaseGuard');
  const heading = document.createElement('h2');
  heading.textContent = title || 'LeaseGuard';
  const body = document.createElement('p');
  body.textContent = message || '';
  dialog.append(heading, body);
  const close = () => {
    dialog.close();
    dialog.remove();
  };
  for (const action of buttons?.length ? buttons : [{ text: 'OK' }]) {
    const button = document.createElement('button');
    button.textContent = action.text || 'OK';
    button.onclick = () => {
      close();
      action.onPress?.();
    };
    dialog.append(button);
  }
  dialog.addEventListener('cancel', close, { once: true });
  document.body.append(dialog);
  dialog.showModal();
};
createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PwaControls />
  </>,
);
