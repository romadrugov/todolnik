import { expect,it } from 'vitest';
import { homeGridPositions, homeMasonryPositions } from './homeGrid';
it('packs adjacent squares in one row without jumping ahead of full cards',()=>{
 const cards=[{id:'a',square:true,height:150},{id:'b',square:true,height:150},{id:'c',square:false,height:100},{id:'d',square:true,height:150},{id:'e',square:false,height:70}];
 expect([...homeGridPositions(cards,312,12)]).toEqual([['a',{x:0,y:0}],['b',{x:162,y:0}],['c',{x:0,y:162}],['d',{x:0,y:274}],['e',{x:0,y:436}]]);
});
it('uses four tracks on desktop without filling past earlier cards or mixing completed rows',()=>{
 const cards=[{id:'a',square:false,height:120},{id:'b',square:true,height:100},{id:'c',square:true,height:100},{id:'d',square:false,height:80},{id:'e',square:false,height:70,completed:true},{id:'f',square:true,height:100,completed:true}];
 expect([...homeGridPositions(cards,424,8,4)]).toEqual([['a',{x:0,y:0}],['b',{x:216,y:0}],['c',{x:324,y:0}],['d',{x:0,y:128}],['e',{x:0,y:216}],['f',{x:216,y:216}]]);
});

it('stacks each desktop lane independently at the exact gap when a neighboring card is taller',()=>{
 const cards=[{id:'a',square:true,height:150},{id:'b',square:true,height:150},{id:'c',square:false,height:90},{id:'d',square:false,height:240},{id:'e',square:false,height:80},{id:'f',square:false,height:50}];
 const view=homeMasonryPositions(cards,424,8);
 expect([...view.positions]).toEqual([['a',{x:0,y:0,width:100}],['b',{x:108,y:0,width:100}],['c',{x:216,y:0,width:208}],['d',{x:0,y:158,width:208}],['e',{x:216,y:98,width:208}],['f',{x:0,y:406,width:208}]]);
 expect(view.height).toBe(456);
 // Collapsing the list affects only the cards below it in that lane.
 const collapsed=homeMasonryPositions(cards.map(c=>c.id==='d'?{...c,height:50}:c),424,8);
 expect(collapsed.positions.get('e')).toEqual(view.positions.get('e'));
 expect(collapsed.positions.get('f')?.y).toBe(216);
 expect(collapsed.positions.get('f')?.x).toBe(0);
});
it('never puts pending and completed square cards into the same pair',()=>{
 const cards=[{id:'a',square:true,height:100},{id:'b',square:true,height:100,completed:true},{id:'c',square:false,height:50,completed:true}];
 const {positions}=homeMasonryPositions(cards,424,8);
 expect(positions.get('a')).toEqual({x:0,y:0,width:100});
 expect(positions.get('b')).toEqual({x:216,y:0,width:100});
 expect(positions.get('c')).toEqual({x:0,y:108,width:208});
});
