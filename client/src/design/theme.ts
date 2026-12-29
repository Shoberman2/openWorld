// White, or dark when that was chosen in Settings: for everything drawn in the look of Operations (studio.css). What is
// around the page (the bar of OpenWorld's own window, that of a browser on a phone) goes along with it.
import './studio.css';
import './operator.css';
import { onPrefs, prefs } from '../prefs.ts';

/** (`--so-shell` in studio.css.) */
const SHELL = { light: '#f3f3f2', dark: '#0e0e10' };
const wear = () => {
  const theme = prefs.chatTheme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SHELL[theme]);
};
wear();
onPrefs(wear);
