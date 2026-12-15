// v23: el orden y el ancho de las columnas de la tabla de activos (lógica pura,
// sin DOM ni almacenamiento).
//
// El orden propio se guarda como la lista de las columnas visibles, tal como
// quedaron. Una columna que no está en esa lista (oculta, nueva o de un campo
// nuevo) va justo después de la que tiene antes en el orden de fábrica: al
// mostrar «Cargo», aparece después de «Custodio» esté donde esté. «Acciones»
// va siempre al final y no se mueve.
//
// El ancho de cada columna es un peso (el mismo `weight` de DEFINICION_COLUMNAS)
// y la tabla reparte el 100 % entre los pesos de las visibles. Al arrastrar un
// borde, lo que gana una columna lo pierde la de al lado: la suma de los dos
// pesos no cambia, así que las demás quedan igual.

export const CLAVE_ACCIONES = "acciones";
export const CLAVE_PREFERENCIAS_COLUMNAS = "inventario-tecnologico-tabla-columnas";
export const VERSION_PREFERENCIAS = 1;
export const PESO_MINIMO = 0.05;
export const PESO_MAXIMO = 100;
export const ANCHO_MINIMO_PX = 56;
export const UMBRAL_ARRASTRE_PX = 5;
const MAXIMO_CLAVES = 300;
const LARGO_MAXIMO_CLAVE = 120;

const esClave = k=>typeof k === "string" && k.length > 0 && k.length <= LARGO_MAXIMO_CLAVE;

// El orden completo: primero el guardado (sin claves que ya no existen, sin
// repetidas y sin Acciones); después, cada columna que falta, justo detrás de
// la que tiene antes en el orden de fábrica; al final, Acciones.
export function mezclarOrden(fabrica, guardado){
  const existe = new Set(fabrica);
  const out = [];
  const ya = new Set();
  if(Array.isArray(guardado)){
    for(const k of guardado){
      if(!esClave(k) || k === CLAVE_ACCIONES || !existe.has(k) || ya.has(k)) continue;
      out.push(k);
      ya.add(k);
    }
  }
  fabrica.forEach((k, i)=>{
    if(k === CLAVE_ACCIONES || ya.has(k)) return;
    let pos = 0;
    for(let j = i - 1; j >= 0; j--){
      const p = out.indexOf(fabrica[j]);
      if(p >= 0){ pos = p + 1; break; }
    }
    out.splice(pos, 0, k);
    ya.add(k);
  });
  if(existe.has(CLAVE_ACCIONES)) out.push(CLAVE_ACCIONES);
  return out;
}

// Las visibles de un orden, en ese orden.
export function ordenVisible(orden, visibles){
  return orden.filter(k=>visibles.has(k));
}

const mismaLista = (a, b)=>a.length === b.length && a.every((k, i)=>k === b[i]);

// ¿Las visibles quedan en un orden distinto del de fábrica?
export function esOrdenPropio(fabrica, guardado, visibles){
  if(!Array.isArray(guardado) || !guardado.length) return false;
  return !mismaLista(ordenVisible(mezclarOrden(fabrica, guardado), visibles), ordenVisible(mezclarOrden(fabrica, null), visibles));
}

// Lo que se guarda del orden: las visibles en su orden (sin Acciones), o null
// si es el de fábrica.
export function ordenParaGuardar(fabrica, orden, visibles){
  const v = ordenVisible(mezclarOrden(fabrica, orden), visibles).filter(k=>k !== CLAVE_ACCIONES);
  return esOrdenPropio(fabrica, v, visibles) ? v : null;
}

// Pone «clave» justo antes de «destino» (null, o una clave que no está: al
// final, antes de Acciones). Acciones no se mueve.
export function moverAntesDe(orden, clave, destino){
  if(clave === CLAVE_ACCIONES || clave === destino || !orden.includes(clave)) return orden.slice();
  const sin = orden.filter(k=>k !== clave);
  let i = destino == null ? -1 : sin.indexOf(destino);
  if(i < 0){
    const a = sin.indexOf(CLAVE_ACCIONES);
    i = a < 0 ? sin.length : a;
  }
  sin.splice(i, 0, clave);
  return sin;
}

// Sube (delta < 0) o baja (delta > 0) una columna un lugar entre las visibles.
export function moverEntreVisibles(orden, visibles, clave, delta){
  const v = orden.filter(k=>visibles.has(k) && k !== CLAVE_ACCIONES);
  const i = v.indexOf(clave);
  const paso = Math.sign(delta);
  if(i < 0 || !paso) return orden.slice();
  const j = i + paso;
  if(j < 0 || j >= v.length) return orden.slice();
  const destino = paso < 0 ? v[j] : (j + 1 < v.length ? v[j + 1] : null);
  return moverAntesDe(orden, clave, destino);
}

// Al soltar una columna arrastrada: antes de qué columna queda, según la x del
// mouse. «columnas» son las visibles sin Acciones, de izquierda a derecha, con
// su borde izquierdo y su ancho en píxeles. null = al final (antes de Acciones).
export function destinoArrastre(columnas, x){
  for(const c of columnas) if(x < c.izq + c.ancho / 2) return c.key;
  return null;
}

// ¿Soltarla ahí la deja donde estaba? Con «visibles», se compara solo lo que
// se ve (las ocultas que haya en medio no cuentan).
export function mismoLugar(orden, clave, destino, visibles){
  const nuevo = moverAntesDe(orden, clave, destino);
  return visibles ? mismaLista(ordenVisible(nuevo, visibles), ordenVisible(orden, visibles)) : mismaLista(nuevo, orden);
}

export function pesoValido(v){
  return typeof v === "number" && Number.isFinite(v) && v >= PESO_MINIMO && v <= PESO_MAXIMO;
}

// El peso de cada columna: el propio si es válido; si no, el de fábrica.
export function pesosDe(columnas, anchos){
  return columnas.map(c=>{
    const v = anchos && Object.prototype.hasOwnProperty.call(anchos, c.key) ? anchos[c.key] : undefined;
    return pesoValido(v) ? v : c.weight;
  });
}

export function porcentajes(pesos){
  const total = pesos.reduce((s, p)=>s + p, 0);
  return pesos.map(p=>total > 0 ? p / total * 100 : 0);
}

const redondear = v=>Math.round(v * 10000) / 10000;

// Arrastrar el borde derecho de A, con B a su derecha: B cede lo que gana A
// (o al revés), sin bajar ninguna de su mínimo. Si una ya era más angosta que
// su mínimo, su mínimo es el ancho que tiene (no salta al empezar).
export function repartirAncho({ pesoA, pesoB, pxA, pxB, delta, minA = ANCHO_MINIMO_PX, minB = ANCHO_MINIMO_PX }){
  const total = pxA + pxB;
  const mA = Math.min(minA, pxA);
  const mB = Math.min(minB, pxB);
  const d = Math.max(mA - pxA, Math.min(pxB - mB, delta));
  const nuevoA = pxA + d;
  const suma = pesoA + pesoB;
  const pA = total > 0 ? redondear(suma * nuevoA / total) : pesoA;
  return { pesoA: pA, pesoB: redondear(suma - pA), pxA: nuevoA, pxB: total - nuevoA, delta: d };
}

// «Todo» con un orden propio: primero las columnas que se ven en la tabla, en
// ese orden; después, las demás en su orden de siempre.
export function ordenarParaTodo(clavesTodo, clavesVisibles){
  const enTodo = new Set(clavesTodo);
  const primero = [];
  for(const k of clavesVisibles) if(enTodo.has(k) && !primero.includes(k)) primero.push(k);
  const ya = new Set(primero);
  return [...primero, ...clavesTodo.filter(k=>!ya.has(k))];
}

// Lo guardado en el navegador. Lo que no tenga la forma esperada se descarta
// (todo, si no es de esta versión): nunca rompe la tabla.
export function leerPreferencias(texto){
  if(typeof texto !== "string" || !texto) return null;
  let o;
  try{ o = JSON.parse(texto); }catch(e){ return null; }
  if(!o || typeof o !== "object" || Array.isArray(o) || o.v !== VERSION_PREFERENCIAS) return null;
  const lista = v=>Array.isArray(v) ? [...new Set(v.filter(esClave))].slice(0, MAXIMO_CLAVES) : null;
  const anchos = {};
  if(o.anchos && typeof o.anchos === "object" && !Array.isArray(o.anchos)){
    for(const [k, v] of Object.entries(o.anchos).slice(0, MAXIMO_CLAVES)) if(esClave(k) && pesoValido(v)) anchos[k] = v;
  }
  const orden = lista(o.orden);
  return { visibles: lista(o.visibles), orden: orden && orden.length ? orden : null, anchos };
}

export function textoPreferencias({ visibles, orden, anchos }){
  const limpio = {};
  for(const [k, v] of Object.entries(anchos || {})) if(esClave(k) && pesoValido(v)) limpio[k] = v;
  return JSON.stringify({
    v: VERSION_PREFERENCIAS,
    visibles: Array.isArray(visibles) ? visibles.filter(esClave).slice(0, MAXIMO_CLAVES) : null,
    orden: Array.isArray(orden) && orden.length ? orden.filter(esClave).slice(0, MAXIMO_CLAVES) : null,
    anchos: limpio,
  });
}
