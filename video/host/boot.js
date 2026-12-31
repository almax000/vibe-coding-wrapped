// Loads a film module and offers it to the renderer as window.film. Used for every film that has a film.js.
import { Stage, makeContext } from '/engine/stage.js';

const FACES = ['48px "Fusion Pixel"', '48px "Fusion Pixel Mono"', '800 48px "JetBrains Mono"', '500 48px "JetBrains Mono"', '900 48px "Fraunces"', 'italic 900 48px "Fraunces"', '600 48px "Bricolage Grotesque"', '800 48px "Bricolage Grotesque"'];
const ready = (async () => {
  const D = window.__FACTS__, src = `/${new URLSearchParams(location.search).get('film') || 'film'}/film.js`;
  await Promise.all(FACES.map(f => document.fonts.load(f, 'Ag09谁')));
  const mod = await import(src);
  if (!mod.default) throw new Error(`${src} must have a default export: a film object, or a function (ctx) => film object`);
  const spec = typeof mod.default === 'function' ? await mod.default(makeContext(D)) : mod.default;
  for (const f of spec.fonts || []) await document.fonts.load(f);   // faces the film adds itself, as CSS font strings
  const api = new Stage(spec, D, document.getElementById('out')).api();
  Object.assign(window.film, api);
  return api.info;
})();
window.film = { ready };
