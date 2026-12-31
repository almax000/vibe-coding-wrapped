// Every act of the big top in one film. Left to itself the stock film takes only the strongest, so the gate would never see the rest.
import { stockFilm } from '/stock/index.js';
export default ctx => stockFilm(ctx, { order: ['plates', 'parade', 'trapeze', 'popcorn', 'striker', 'trunk', 'marquee'] });
