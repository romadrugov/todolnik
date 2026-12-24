import React, { useLayoutEffect } from 'react';
import { planBarColor } from '../utils/barColor';

/** Marks a layer that reaches the top of the screen. The status bar takes its `color`, any CSS color with variables;
 * a half-transparent one shades what is under it. `bottom` is for the navigation bar of the Android app, when it differs. */
export default function BarColor({ color, bottom = color }: { color: string; bottom?: string }) {
    // After every render: the variables may come from a class of a parent.
    useLayoutEffect(planBarColor);
    useLayoutEffect(() => planBarColor, []);
    return <i hidden data-bar-color="" style={{ backgroundColor: color, color: bottom }} />;
}
