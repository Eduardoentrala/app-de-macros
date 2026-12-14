// UN BOTÓN COMO EL DE VERDAD: `<button><svg/>texto</button>`.
//
//  El botón real lleva el <svg> de la chispa DELANTE del texto, y
//  `textContent = x` reemplaza todos los hijos —se lo lleva por delante—.
//  Un doble que sea `{ textContent: '...' }` a secas no puede notar eso, y
//  por eso el icono se estuvo borrando desde que existe el botón sin que
//  ninguna prueba dijera nada.
//
//  Así que el doble imita al DOM: hijos de verdad, `lastChild`, y un
//  `textContent` que al escribirse ARRASA con todo, igual que el navegador.
export function botonFalso(txt) {
  const b = { hijos: [{ svg: true }, { nodeType: 3, nodeValue: txt }], disabled: false,
              appendChild(n) { b.hijos.push(n); } };
  Object.defineProperty(b, 'lastChild',
    { get: () => b.hijos[b.hijos.length - 1] || null });
  Object.defineProperty(b, 'textContent', {
    get: () => b.hijos.filter((h) => h.nodeType === 3).map((h) => h.nodeValue).join(''),
    set: (v) => { b.hijos = [{ nodeType: 3, nodeValue: String(v) }]; },
  });
  b.tieneIcono = () => b.hijos.some((h) => h.svg);
  return b;
}

export const documentoFalso = (campos) => ({
  getElementById: (id) => campos[id] || null,
  createTextNode: (v) => ({ nodeType: 3, nodeValue: String(v) }),
});
