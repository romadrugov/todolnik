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
import { reset } from './store';
import { demoHistory } from './env';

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

const SCENES: { name: string; text: string; play: (mine: number) => Promise<void> }[] = [
  { name: 'Быстрое поле', text: 'Набрано «мол». Тап по строке вернёт старую задачу с заметкой, Enter создаст новую.', play: async mine => { await press('[data-home-id="list:buy"] .fd-head [aria-label*="add" i]'); await type('.fd-quick input', 'мол', mine); } },
  { name: 'Полная форма', text: 'Тап подставит старую задачу целиком. Поправьте что нужно и верните её кнопкой внизу.', play: async mine => { await openForm(); await type('.ed-name', 'всё', mine); } },
  { name: 'Сабтаски', text: 'Набрано «яй». Тап снимет галочку с готового сабтаска, Enter добавит новый.', play: async mine => { await press('[data-task-id="week"] .fd-text > [role=button]'); await wait(300); const add = [...document.querySelectorAll<HTMLElement>('body .fd-sheet button')].find(button => /subtask/i.test(button.textContent ?? '')); add?.click(); await wait(400); await type('.fd-quick input', 'яй', mine); } },
  { name: 'Сабтаски в форме', text: 'То же самое в полной форме задачи: тап по строке вернёт готовый сабтаск.', play: async mine => {
    await press('[data-task-id="week"] .fd-text > [role=button]'); await wait(300);
    [...document.querySelectorAll<HTMLElement>('body .fd-sheet button')].find(button => /^edit$/i.test(button.textContent?.trim() ?? ''))?.click();
    await until('.ed-subtask'); await wait(400); await type('[aria-label="add a subtask"]', 'яб', mine);
  } },
  { name: 'Ещё не сделано', text: '«Кофе» уже есть на завтра, подсказка об этом скажет. Enter создаст второй, без числа.', play: async mine => { await press('[data-home-id="list:buy"] .fd-head [aria-label*="add" i]'); await type('.fd-quick input', 'кофе', mine); } },
];

function Demo() {
  const [round, setRound] = useState(-1);
  const [scene, setScene] = useState(-1);
  const strip = useRef<HTMLDivElement>(null);
  const start = async (index: number) => {
    const mine = ++run;
    setScene(index);
    // The field saves its text a moment after it goes away: that has to pass before the tasks start over.
    setRound(0);
    await wait(220);
    if (mine !== run) return;
    reset();
    demoHistory.replaceState(null, '', '/');
    setRound(mine);
    await wait(120);
    if (index >= 0) await SCENES[index].play(mine);
  };
  return <>
    {createPortal(<div className="proto" ref={strip} lang="ru">
      <div className="proto-tabs">{SCENES.map(({ name }, i) => <button key={name} type="button" aria-pressed={i === scene} onClick={event => { event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }); void start(i); }}>{name}</button>)}
        <button type="button" onClick={() => void start(-1)}>Сначала</button></div>
      <p>{scene < 0 ? 'Выберите пример или пробуйте сами. Это макет: данные выдуманы, ваши задачи не тронуты.' : SCENES[scene].text}</p>
    </div>, document.getElementById('strip')!)}
    {round !== 0 && <App key={round} />}
  </>;
}
ReactDOM.createRoot(document.getElementById('root')!).render(<Demo />);
