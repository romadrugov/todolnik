/** Ordered two-column layout. Half-width widgets can share a row; full-width
 * cards always begin a new row. Never use dense packing (would reorder cards). */
export interface HomeGridCard { id:string; square:boolean; height:number; completed?:boolean }
export function homeGridPositions(cards: HomeGridCard[], width:number, gap:number) {
    const half = (width-gap)/2;
    const positions = new Map<string,{x:number;y:number}>();
    let y=0, column=0, rowHeight=0, previousCompleted=false;
    for (const card of cards) {
        if ((!card.square || !!card.completed !== previousCompleted) && column === 1) { y+=rowHeight+gap; column=0;rowHeight=0; }
        previousCompleted=!!card.completed;
        positions.set(card.id,{ x:column===1 ? half+gap:0,y });
        rowHeight=Math.max(rowHeight,card.height);
        if (!card.square || column===1) { y+=rowHeight+gap;column=0;rowHeight=0; }
        else column=1;
    }
    return positions;
}
