import '../index.css';
import '../components/feed/generated.css';
import '../components/feed/feed.css';
import '../components/editor/editor.css';
import '../components/start/start.css';
import './proto.css';
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ReactDOM from 'react-dom/client';
import App from '../App';
import { setTheme, watchAppearance } from '../utils/appearance';
import { hideSnack } from '../components/feed/snackbar';
import { reset } from './store';
import { demoHistory } from './env';
import { saveLocalSetting } from '../utils/appSettings';

const followTheme = () => { const theme = document.documentElement.dataset.theme; setTheme(theme === 'dark' || theme === 'light' ? theme : 'system'); };
watchAppearance();
followTheme();
new MutationObserver(followTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(`body ${selector}`);
const until = async (selector: string) => { for (let i = 0; i < 40; i++) { const found = find(selector); if (found) return found; await wait(50); } return null; };
const press = async (selector: string) => { (await until(selector))?.click(); await wait(80); };
let run = 0;
const type = async (selector: string, text: string, mine: number) => {
  const field = await until(selector) as HTMLInputElement | HTMLTextAreaElement | null;
  if (!field) return;
  field.focus();
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  for (let i = 1; i <= text.length && mine === run; i++) {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, text.slice(0, i));
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(110);
  }
};
const openForm = async () => { await press('[aria-label="create task or habit"]'); const item = [...document.querySelectorAll<HTMLElement>('body button')].find(button => button.textContent?.trim().toLowerCase() === 'task'); item?.click(); await until('.ed-name'); await wait(350); };

const button = (text: RegExp) => [...document.querySelectorAll<HTMLElement>(find('.ed') ? 'body .ed button' : 'body button')].find(item => !item.closest('.proto') && text.test((item.getAttribute('aria-label') ?? item.textContent ?? '').trim()));
const tap = async (text: RegExp, pause = 450) => { for (let i = 0; i < 40 && !button(text); i++) await wait(50); button(text)?.click(); await wait(pause); };
const newTask = async (title: string, mine: number) => { await openForm(); await type('.ed-name', title, mine); (document.activeElement as HTMLElement | null)?.blur(); await wait(300); };

const SCENES: { name: string; text: string; play: (mine: number) => Promise<void> }[] = [
  { name: 'Список', text: 'Колокольчик: время с напоминанием, часы: без него. Флажок: дедлайн.', play: async () => {} },
  { name: 'Время', text: 'Одно поле «time» вместо «remind me». Когда напомнить, выбирается под ним.', play: async mine => { await newTask('Врач', mine); if (mine !== run) return; await tap(/^time:/, 600); await tap(/^12:00$/); [...document.querySelectorAll('.ed-body > h3')].pop()?.nextElementSibling?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } },
  { name: 'Дедлайн', text: 'Отдельная необязательная строка. День задачи: когда займусь. Дедлайн: когда будет поздно.', play: async mine => { await newTask('Подать заявление', mine); if (mine !== run) return; await tap(/^deadline:/, 600); await tap(/^in a week$/); } },
  { name: 'Перенос', text: 'Дни после дедлайна бледнее. Выберите такой: приложение предупредит.', play: async mine => { await press('[data-task-id="docs"] .fd-text > [role=button]'); await wait(500); if (mine === run) await tap(/^move$/); } },
  { name: 'День после дедлайна', text: 'День позже дедлайна: форма предупредит и предложит исправить.', play: async mine => {
    await press('[data-task-id="net"] .fd-text > [role=button]'); await wait(500); if (mine !== run) return;
    await tap(/^edit$/i, 700); await tap(/^tomorrow$/, 300);
    document.querySelector('.ed-reminder-note')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } },
  { name: 'По времени дня', text: 'Группировка «time of day» уже есть в настройках. Теперь она раскладывает задачи по их времени.', play: async () => {} },
];
const BY_TIME = SCENES.length - 1;

function Demo() {
  const [round, setRound] = useState(-1);
  const [scene, setScene] = useState(0);
  const [hasDeadline, setHasDeadline] = useState(true);
  document.documentElement.toggleAttribute('data-no-deadline', !hasDeadline);
  const strip = useRef<HTMLDivElement>(null);
  const start = async (index: number) => {
    const mine = ++run;
    setScene(index);
    // The field saves its text a moment after it goes away: that has to pass before the tasks start over.
    setRound(0);
    await wait(220);
    if (mine !== run) return;
    reset();
    hideSnack();
    saveLocalSetting('group', index === BY_TIME ? 'time' : 'lists');
    demoHistory.replaceState(null, '', '/');
    setRound(mine);
    await wait(120);
    if (index >= 0) await SCENES[index].play(mine);
  };
  return <>
    {createPortal(<div className="proto" ref={strip} lang="ru">
      <div className="proto-tabs">{SCENES.map(({ name }, i) => <button key={name} type="button" aria-pressed={i === scene} onClick={event => { event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }); void start(i); }}>{name}</button>)}
</div>
      <p>{SCENES[scene].text}</p>
      <label><input type="checkbox" role="switch" checked={hasDeadline} onChange={event => setHasDeadline(event.target.checked)} />{hasDeadline ? 'С дедлайном' : 'Без дедлайна, только время'}</label>
    </div>, document.getElementById('strip')!)}
    {round !== 0 && <App key={round} />}
  </>;
}
ReactDOM.createRoot(document.getElementById('root')!).render(<Demo />);
