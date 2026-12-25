import React, { useId } from 'react';
import logo from '../theme/logo.json';

type Strip = keyof typeof logo.strips;
type Props = {
    palette: keyof typeof logo.palettes;
    /** Lays the ribbon out strip by strip, see .lg-roll in splash.css. */
    isUnrolling?: boolean;
    /** Sends a gleam along the ribbon again and again. */
    isShining?: boolean;
    className?: string;
};

/** The logo as a ribbon of three strips, drawn from the back to the front. */
export default function Logo({ palette, isUnrolling, isShining, className }: Props) {
    const id = useId().replace(/:/g, '');
    const strips = Object.entries(logo.strips) as [Strip, typeof logo.strips[Strip]][];
    return <svg viewBox={`0 0 ${logo.size} ${logo.size}`} className={className} aria-hidden="true">
        <defs>
            {strips.map(([name, { shape, line, gradient: { from, to, stops } }]) => <React.Fragment key={name}>
                <linearGradient id={`${id}-${name}`} gradientUnits="userSpaceOnUse" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}>
                    {stops.map((stop, i) => <stop key={stop} offset={stop} stopColor={logo.palettes[palette][name][i]} />)}
                </linearGradient>
                {isUnrolling && <mask id={`${id}-${name}-roll`} maskUnits="userSpaceOnUse" x="-40" y="-40" width="592" height="592">
                    <path className={`lg-roll is-${name}`} d={line} strokeWidth={logo.lineWidth} pathLength="100" />
                </mask>}
                {isShining && <clipPath id={`${id}-${name}-shape`}><path d={shape} /></clipPath>}
            </React.Fragment>)}
        </defs>
        {strips.map(([name, { shape, line }]) => <g key={name} mask={isUnrolling ? `url(#${id}-${name}-roll)` : undefined}>
            <path d={shape} fill={`url(#${id}-${name})`} />
            {isShining && <g clipPath={`url(#${id}-${name}-shape)`}><path className={`lg-shine is-${name}`} d={line} pathLength="100" /></g>}
        </g>)}
    </svg>;
}
