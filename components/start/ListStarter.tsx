import React from 'react';
import { Check, Plus } from 'lucide-react';
import { feedTone } from '../../utils/listColors';
import { LIST_IDEAS } from './starters';

/** Ready-made lists to tap; the picked ones take their color and shape. */
export default function ListStarter({ picked, onToggle, onOwn, onCreate, isCreating, error, isLarge = false }: {
    picked: readonly string[]; onToggle: (name: string) => void;
    /** Opens the form of a list with any name. */
    onOwn: () => void;
    onCreate: () => void; isCreating: boolean; error?: string;
    /** Looks like the cards of the lists screen. */
    isLarge?: boolean;
}) {
    const count = picked.length;
    return <>
        <div className={`st-lists ${isLarge ? 'is-large' : ''}`} role="group" aria-label="list ideas">
            {LIST_IDEAS.map(({ name, icon: Icon, shape, color }, i) => {
                const isOn = picked.includes(name);
                return <button key={name} type="button" className={`${feedTone(color)} st-list ${isOn ? 'is-on' : ''}`} aria-pressed={isOn} disabled={isCreating}
                    style={{ animationDelay: `${i * 45}ms` }} onClick={() => onToggle(name)}>
                    <span className={`fd-shape ${isOn ? shape : 'shape-circle'}`} aria-hidden="true"><Icon size={isLarge ? 32 : 26} /></span>
                    <span>{name}</span>
                    <span className="st-tick" aria-hidden="true"><Check size={16} strokeWidth={3} /></span>
                </button>;
            })}
            <button type="button" className="st-list is-own" disabled={isCreating} style={{ animationDelay: `${LIST_IDEAS.length * 45}ms` }} onClick={onOwn}>
                <span className="fd-shape shape-circle" aria-hidden="true"><Plus size={22} /></span>
                <span>your own</span>
            </button>
        </div>
        {error && <p className="st-error" role="alert">{error}</p>}
        <div className="fd-tone tone-primary st-action">
            <button type="button" className={`fd-pill st-main ${count ? 'is-on' : ''}`} disabled={!count || isCreating} onClick={onCreate}>
                {isCreating ? 'creating…' : !count ? 'tap the ones you need' : `create ${count} ${count === 1 ? 'list' : 'lists'}`}
            </button>
        </div>
    </>;
}
