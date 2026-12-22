import { expect,it } from 'vitest';
import { homeGridPositions } from './homeGrid';
it('packs adjacent squares in one row without jumping ahead of full cards',()=>{
 const cards=[{id:'a',square:true,height:150},{id:'b',square:true,height:150},{id:'c',square:false,height:100},{id:'d',square:true,height:150},{id:'e',square:false,height:70}];
 expect([...homeGridPositions(cards,312,12)]).toEqual([['a',{x:0,y:0}],['b',{x:162,y:0}],['c',{x:0,y:162}],['d',{x:0,y:274}],['e',{x:0,y:436}]]);
});
