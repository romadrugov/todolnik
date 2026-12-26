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
const open = async (period: string) => {
  await press('.fd-progress-open');
  await until('.sx-sheet .fd-group button');
  [...document.querySelectorAll<HTMLElement>('body .sx-sheet .fd-group button')].find(button => button.textContent === period)?.click();
};
const SCENES: { name: string; text: string; play: (mine: number) => Promise<void> }[] = [
  { name: 'Главный экран', text: 'Нажмите на плашку с пакманом, откроется статистика.', play: async () => {} },
  { name: 'Неделя', text: 'Тот же экран за неделю, стрелки листают назад.', play: () => open('week') },
  { name: 'Месяц', text: 'Каждый день это кружок, полный день становится печеньем. Нажмите на день, его можно открыть.', play: () => open('month') },
  { name: 'Год', text: 'Столбик это месяц, нажатие открывает его.', play: () => open('year') },
];

function Demo() {
  const [round, setRound] = useState(-1);
  const [scene, setScene] = useState(0);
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
      <div className="proto-tabs">{SCENES.map(({ name }, i) => <button key={name} type="button" aria-pressed={i === scene} onClick={event => { event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }); void start(i); }}>{name}</button>)}</div>
      <p>{`${SCENES[scene].text} Данные выдуманы.`}</p>
    </div>, document.getElementById('strip')!)}
    {round !== 0 && <App key={round} />}
  </>;
}
ReactDOM.createRoot(document.getElementById('root')!).render(<Demo />);
