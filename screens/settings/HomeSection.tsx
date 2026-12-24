import React, { useState } from 'react';
import { ArrowDownToLine, CalendarDays, Check, CircleArrowRight, List as ListIcon } from 'lucide-react';
import { useStore } from '../../context/AppContext';
import { useSettings } from '../../context/HomePreferencesContext';
import { logger } from '../../utils/logger';
import { RowArrow, SettingsChoice, SettingsGroup, SettingsHeading, SettingsHint, SettingsRow, SettingsSwitch, SettingsTitle } from '../../components/settings/ui';

/** Tiny drawings of both layouts: [x, y, width, height, color role]. */
const FEED = [[0, 0, 120, 16, 'primary-container'], [0, 20, 58, 26, 'tertiary-container'], [62, 20, 58, 26, 'secondary-container'], [0, 50, 120, 26, 'surface-container-highest']] as const;
const TABS = [[0, 0, 120, 24, 'secondary-container'], [0, 28, 120, 24, 'surface-container-highest'], [0, 60, 36, 16, 'primary-container'], [42, 60, 36, 16, 'surface-container-highest'], [84, 60, 36, 16, 'surface-container-highest']] as const;
const LAYOUTS = [
    { unified: true, title: 'one feed', text: 'tasks and habits together', shapes: FEED },
    { unified: false, title: 'tabs', text: 'tasks, habits, lists', shapes: TABS },
];

const GROUPS = [{ value: 'lists', label: 'by list' }, { value: 'time', label: 'by time of day' }] as const;

export default function HomeSection() {
    const { lists, defaultListId, setDefaultListId } = useStore();
    const [settings, setSetting] = useSettings();
    const [choosing, setChoosing] = useState(false);
    const [failed, setFailed] = useState(false);
    const defaultList = lists.find(list => list.id === defaultListId);
    const pick = (id: string | null) => {
        setChoosing(false);
        setFailed(false);
        setDefaultListId(id).catch(error => {
            logger.error('Failed to update default list', error, 'HomeSection');
            setFailed(true);
        });
    };

    return <>
        <SettingsTitle>home & tasks</SettingsTitle>
        <SettingsHeading>layout</SettingsHeading>
        <div className="set-cards" role="group" aria-label="layout">
            {LAYOUTS.map(layout => <button key={layout.title} type="button" className="set-layout" aria-pressed={settings.unified === layout.unified}
                onClick={() => setSetting('unified', layout.unified)}>
                <svg viewBox="0 0 120 76" preserveAspectRatio="none" aria-hidden="true">
                    {layout.shapes.map(([x, y, width, height, role]) => <rect key={`${x}-${y}`} x={x} y={y} width={width} height={height} rx={6} fill={`var(--color-${role})`} />)}
                </svg>
                <span>{layout.title}</span><span className="set-sub">{layout.text}</span>
            </button>)}
        </div>
        {settings.unified && <>
            <SettingsHeading>tasks in the feed</SettingsHeading>
            <SettingsChoice label="tasks in the feed" value={settings.group} options={GROUPS} onChange={value => setSetting('group', value)} />
            <SettingsHint>{settings.group === 'time' ? 'tasks of all lists by their reminder: morning, afternoon, evening and any time.' : 'a card for every list.'}</SettingsHint>
        </>}
        <SettingsHeading>completed</SettingsHeading>
        <SettingsGroup>
            <SettingsRow icon={ArrowDownToLine} tone="primary" title="move to the bottom"
                subtitle={settings.unified ? 'completed lists and habits go under the open ones' : 'completed lists go under the open ones'}
                end={<SettingsSwitch label="move completed to the bottom" checked={settings.doneLast} onChange={value => setSetting('doneLast', value)} />} />
        </SettingsGroup>
        <SettingsHeading>calendar</SettingsHeading>
        <SettingsGroup>
            <SettingsRow icon={CalendarDays} tone="primary" title="week starts on" end={<SettingsChoice compact label="week starts on" value={settings.weekStart}
                options={[{ value: 'mon', label: 'mon' }, { value: 'sun', label: 'sun' }]} onChange={value => setSetting('weekStart', value)} />} />
        </SettingsGroup>
        <SettingsHeading>new tasks</SettingsHeading>
        <SettingsGroup>
            <SettingsRow icon={ListIcon} tone="primary" title="default list" aria-expanded={choosing} end={<RowArrow open={choosing} />}
                subtitle={defaultList ? <span className="user-text">{defaultList.name}</span> : 'none'} onClick={() => setChoosing(!choosing)} />
            {!choosing && <SettingsRow icon={CircleArrowRight} tone="primary" title="carry forward" subtitle="move unfinished tasks to the next day"
                end={<SettingsSwitch label="carry forward" checked={settings.carryForward} onChange={value => setSetting('carryForward', value)} />} />}
            {choosing && [null, ...lists].map(list => <SettingsRow key={list?.id ?? 'none'} selected={(list?.id ?? null) === (defaultList?.id ?? null)}
                title={list ? <span className="user-text">{list.name}</span> : 'none'} onClick={() => pick(list?.id ?? null)}
                end={(list?.id ?? null) === (defaultList?.id ?? null) && <Check size={20} aria-hidden="true" />} />)}
        </SettingsGroup>
        {failed && <SettingsHint error>could not save the default list. please try again.</SettingsHint>}
        <SettingsHint>carry forward is only the starting value: you can change it in every task.</SettingsHint>
    </>;
}
