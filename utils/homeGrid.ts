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
