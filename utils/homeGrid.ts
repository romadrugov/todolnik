/** Ordered layout: two mobile tracks or four desktop tracks. Never use dense
 * packing (would reorder cards). Each ordinary desktop card spans two tracks. */
export interface HomeGridCard { id:string; square:boolean; height:number; completed?:boolean }
export function homeGridPositions(cards: HomeGridCard[], width:number, gap:number, columns: 2|4 = 2) {
    const track = (width-gap*(columns-1))/columns;
    const positions = new Map<string,{x:number;y:number}>();
    let y=0, column=0, rowHeight=0, previousCompleted=false;
    for (const card of cards) {
        const span = card.square ? 1 : 2;
        if (column > 0 && (column + span > columns || !!card.completed !== previousCompleted)) {
            y += rowHeight+gap; column=0; rowHeight=0;
        }
        previousCompleted=!!card.completed;
        positions.set(card.id,{x:column*(track+gap), y});
        rowHeight=Math.max(rowHeight,card.height);
        column+=span;
        if (column === columns) { y+=rowHeight+gap;column=0;rowHeight=0; }
    }
    return positions;
}

/** Stable two-lane desktop masonry. Normal cards occupy a whole lane, consecutive
 * same-status square cards share a lane. Lane assignment uses the ordered units,
 * not their height, so expanding a list never moves another card horizontally.
 * Completed units follow pending units within each lane. */
export function homeMasonryPositions(cards: HomeGridCard[], width: number, gap: number) {
    const laneWidth = (width - gap) / 2;
    const squareWidth = (laneWidth - gap) / 2;
    const bottoms = [0, 0];
    const positions = new Map<string, { x: number; y: number; width: number }>();
    let unit = 0;
    for (let i = 0; i < cards.length; i++, unit++) {
        const card = cards[i];
        const lane = unit % 2;
        const x = lane * (laneWidth + gap);
        const y = bottoms[lane];
        positions.set(card.id, { x, y, width: card.square ? squareWidth : laneWidth });
        let height = card.height;
        const next = cards[i + 1];
        if (card.square && next?.square && !!card.completed === !!next.completed) {
            positions.set(next.id, { x: x + squareWidth + gap, y, width: squareWidth });
            height = Math.max(height, next.height);
            i++;
        }
        bottoms[lane] = y + height + gap;
    }
    return { positions, height: cards.length ? Math.max(...bottoms) - gap : 0 };
}
