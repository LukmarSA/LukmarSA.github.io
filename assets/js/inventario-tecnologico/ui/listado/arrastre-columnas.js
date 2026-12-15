// v23: mover y cambiar el ancho de las columnas de la tabla de activos con el
// mouse (o el dedo, en una tablet), con eventos de puntero.
//
//   * Mover: se arrastra el encabezado (desde la manija o desde el nombre). Una
//     raya marca dónde va a quedar. Hasta moverse 5 px es un clic, y el clic
//     sigue ordenando; después de soltar, ese clic no ordena.
//   * Ancho: se arrastra el borde derecho del encabezado. Lo que gana esa
//     columna lo pierde la de al lado; doble clic en el borde: su ancho de
//     siempre.
//   * Esc durante el arrastre: queda como estaba.
//   * En celular (tabla de dos columnas) no hace nada.
// Los cambios se guardan en el navegador (ver columnas.js).

import { state } from "../../nucleo/estado.js";
import * as CT from "../../nucleo/columnas-tabla.js";
import { columnasColapsadas, columnasVisiblesOrdenadas, fijarPesosColumnas, moverColumna, ordenColumnasActual, porcentajesVisibles, quitarPesoColumna } from "./columnas.js";
import { renderMain } from "../render-raiz.js";

const FILA = "#inventario-tecnologico-fila-encabezados";
const CLASE_MOVIENDO = "inventario-tecnologico-moviendo-columna";
const CLASE_AJUSTANDO = "inventario-tecnologico-ajustando-columna";

let gesto = null;           // el arrastre en curso: { tipo: "mover" | "ancho", … }
let ignorarClicHasta = 0;   // el clic que sigue a un arrastre no ordena
let esperandoSoltar = null; // el puntero de un arrastre cancelado con Esc, que sigue apretado

const encabezados = ()=>[...document.querySelectorAll(`${FILA} > th[data-col]`)];
const cerca = (el, sel)=>el && el.closest ? el.closest(sel) : null;
const pct = v=>v.toFixed(3) + "%";

// ---------------------------------------------------------------------------
// Mover
// ---------------------------------------------------------------------------

function empezarMover(){
  const g = gesto;
  g.arrastrando = true;
  try{ g.th.setPointerCapture(g.id); }catch(e){ /* sin captura: igual sigue por document */ }
  document.body.classList.add(CLASE_MOVIENDO);
  g.th.classList.add("inventario-tecnologico-th-arrastrada");
  g.fantasma = document.createElement("div");
  g.fantasma.className = "inventario-tecnologico-columna-fantasma";
  g.fantasma.textContent = (g.th.querySelector(".inventario-tecnologico-th-label-text") || {}).textContent || "";
  document.body.appendChild(g.fantasma);
  g.wrap = g.th.closest(".inventario-tecnologico-tablewrap") || g.th.closest("table").parentElement;
  g.raya = document.createElement("div");
  g.raya.className = "inventario-tecnologico-columna-destino";
  g.wrap.appendChild(g.raya);
  g.orden = ordenColumnasActual();
}

function seguirMover(e){
  const g = gesto;
  g.fantasma.style.left = (e.clientX + 14) + "px";
  g.fantasma.style.top = (e.clientY + 12) + "px";
  const columnas = encabezados().filter(th=>th.dataset.col !== CT.CLAVE_ACCIONES).map(th=>{
    const r = th.getBoundingClientRect();
    return { key: th.dataset.col, izq: r.left, ancho: r.width, der: r.right };
  });
  if(!columnas.length) return;
  g.destino = CT.destinoArrastre(columnas, e.clientX);
  const x = g.destino === null ? columnas[columnas.length - 1].der : columnas.find(c=>c.key === g.destino).izq;
  g.raya.style.left = (x - g.wrap.getBoundingClientRect().left) + "px";
  g.raya.classList.toggle("inventario-tecnologico-columna-destino-igual", CT.mismoLugar(g.orden, g.clave, g.destino, state.columnasVisibles));
}

function limpiarMover(g){
  document.body.classList.remove(CLASE_MOVIENDO);
  if(g.th) g.th.classList.remove("inventario-tecnologico-th-arrastrada");
  if(g.fantasma) g.fantasma.remove();
  if(g.raya) g.raya.remove();
  try{ g.th.releasePointerCapture(g.id); }catch(e){ /* ya no la tenía */ }
}

function redibujarSinSaltar(){
  const x = window.scrollX, y = window.scrollY;
  renderMain();
  if(window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
}

// ---------------------------------------------------------------------------
// Ancho
// ---------------------------------------------------------------------------

// Lo mínimo de una columna: Acciones, lo que ocupan sus botones en una línea;
// las demás, ANCHO_MINIMO_PX.
function minimoDe(th){
  if(th.dataset.col !== CT.CLAVE_ACCIONES) return CT.ANCHO_MINIMO_PX;
  let max = 0;
  [...document.querySelectorAll("#inventario-tecnologico-tbody-activos .inventario-tecnologico-cell-actions")].slice(0, 80).forEach(c=>{
    const hijos = [...c.children];
    if(!hijos.length) return;
    const gap = parseFloat(getComputedStyle(c).columnGap) || 0;
    const w = hijos.reduce((s, h)=>s + h.getBoundingClientRect().width, 0) + gap * (hijos.length - 1);
    if(w > max) max = w;
  });
  const td = document.querySelector("#inventario-tecnologico-tbody-activos td.inventario-tecnologico-col-acciones");
  const relleno = td ? parseFloat(getComputedStyle(td).paddingLeft) + parseFloat(getComputedStyle(td).paddingRight) : 28;
  return Math.max(CT.ANCHO_MINIMO_PX, Math.ceil(max + relleno + 2));
}

function empezarAncho(e, borde){
  const ths = encabezados();
  const i = ths.findIndex(th=>th.dataset.col === borde.dataset.bordeCol);
  if(i < 0 || i >= ths.length - 1) return;
  const thA = ths[i], thB = ths[i + 1];
  const cols = columnasVisiblesOrdenadas();
  const pesos = CT.pesosDe(cols, state.anchosColumnas);
  const iA = cols.findIndex(c=>c.key === thA.dataset.col);
  const iB = cols.findIndex(c=>c.key === thB.dataset.col);
  if(iA < 0 || iB < 0) return;
  e.preventDefault();
  gesto = {
    tipo: "ancho", id: e.pointerId, x0: e.clientX, borde, thA, thB,
    claveA: thA.dataset.col, claveB: thB.dataset.col, pesoA: pesos[iA], pesoB: pesos[iB],
    total: pesos.reduce((s, p)=>s + p, 0),
    pxA: thA.getBoundingClientRect().width, pxB: thB.getBoundingClientRect().width,
    minA: minimoDe(thA), minB: minimoDe(thB), movio: false, res: null,
  };
  try{ borde.setPointerCapture(e.pointerId); }catch(err){ /* sin captura: igual sigue por document */ }
  borde.classList.add("inventario-tecnologico-th-borde-activo");
  document.body.classList.add(CLASE_AJUSTANDO);
}

function seguirAncho(e){
  const g = gesto;
  const delta = e.clientX - g.x0;
  if(Math.abs(delta) >= 1) g.movio = true;
  g.res = CT.repartirAncho({ pesoA: g.pesoA, pesoB: g.pesoB, pxA: g.pxA, pxB: g.pxB, delta, minA: g.minA, minB: g.minB });
  g.thA.style.width = pct(g.res.pesoA / g.total * 100);
  g.thB.style.width = pct(g.res.pesoB / g.total * 100);
}

function terminarAncho(g, soltar){
  g.borde.classList.remove("inventario-tecnologico-th-borde-activo");
  document.body.classList.remove(CLASE_AJUSTANDO);
  try{ g.borde.releasePointerCapture(g.id); }catch(e){ /* ya no la tenía */ }
  if(!g.movio || !g.res) return;
  ignorarClicHasta = Date.now() + 600;
  if(!soltar){
    g.thA.style.width = pct(g.pesoA / g.total * 100);
    g.thB.style.width = pct(g.pesoB / g.total * 100);
    return;
  }
  fijarPesosColumnas({ [g.claveA]: g.res.pesoA, [g.claveB]: g.res.pesoB });
}

// Los anchos de todos los encabezados, desde lo guardado (sin redibujar).
function aplicarAnchos(){
  const pcts = porcentajesVisibles();
  encabezados().forEach(th=>{
    const p = pcts.get(th.dataset.col);
    if(p != null) th.style.width = pct(p);
  });
}

// ---------------------------------------------------------------------------
// Eventos (una sola vez, en document: la tabla se redibuja seguido)
// ---------------------------------------------------------------------------

// soltar: se aplica; si no, queda como estaba (Esc, o el navegador lo cortó).
// porEsc: el botón sigue apretado; el clic de cuando se suelte tampoco ordena.
function terminar(soltar, porEsc = false){
  const g = gesto;
  gesto = null;
  if(!g) return;
  const arrastraba = g.tipo === "ancho" ? g.movio : g.arrastrando;
  if(porEsc && arrastraba) esperandoSoltar = g.id;
  if(g.tipo === "ancho") return terminarAncho(g, soltar);
  if(!g.arrastrando) return; // fue un clic: lo atiende el de ordenar
  limpiarMover(g);
  ignorarClicHasta = Date.now() + 600;
  if(soltar && g.destino !== undefined && moverColumna(g.clave, g.destino)) setTimeout(redibujarSinSaltar, 0);
}

document.addEventListener("pointerdown", e=>{
  if(e.button !== 0) return;
  if(gesto){
    // Un clic cuyo «soltar» no llegó (por ejemplo, fuera de la ventana) no traba nada.
    if(gesto.tipo === "ancho" || gesto.arrastrando) return;
    gesto = null;
  }
  const borde = cerca(e.target, `${FILA} [data-borde-col]`);
  if(borde){
    if(!columnasColapsadas()) empezarAncho(e, borde);
    return;
  }
  const th = cerca(e.target, `${FILA} > th[data-col]`);
  if(!th || th.dataset.col === CT.CLAVE_ACCIONES || columnasColapsadas()) return;
  if(cerca(e.target, "input, select, textarea, button, a, .inventario-tecnologico-th-filter")) return;
  gesto = { tipo: "mover", clave: th.dataset.col, th, id: e.pointerId, x0: e.clientX, y0: e.clientY, arrastrando: false };
});

document.addEventListener("pointermove", e=>{
  if(!gesto || e.pointerId !== gesto.id) return;
  if(gesto.tipo === "ancho") return seguirAncho(e);
  if(!gesto.arrastrando){
    if(Math.hypot(e.clientX - gesto.x0, e.clientY - gesto.y0) < CT.UMBRAL_ARRASTRE_PX) return;
    empezarMover();
  }
  seguirMover(e);
});

document.addEventListener("pointerup", e=>{
  if(esperandoSoltar === e.pointerId){
    esperandoSoltar = null;
    ignorarClicHasta = Date.now() + 600;
    return;
  }
  if(gesto && e.pointerId === gesto.id) terminar(true);
});
document.addEventListener("pointercancel", e=>{
  if(esperandoSoltar === e.pointerId) esperandoSoltar = null;
  if(gesto && e.pointerId === gesto.id) terminar(false);
});
// Si la tabla se redibuja en medio de un arrastre, el encabezado capturado
// desaparece: el arrastre se corta sin cambiar nada (después de un «soltar»
// normal, gesto ya es null y esto no hace nada).
document.addEventListener("lostpointercapture", e=>{
  if(gesto && e.pointerId === gesto.id && (gesto.tipo === "ancho" || gesto.arrastrando)) terminar(false);
});

// Esc: el arrastre queda sin efecto (en captura, antes de que cierre otra cosa).
// Un clic que todavía no empezó a arrastrar no se queda con la tecla.
document.addEventListener("keydown", e=>{
  if(!gesto || e.key !== "Escape" || !(gesto.tipo === "ancho" || gesto.arrastrando)) return;
  e.preventDefault();
  e.stopPropagation();
  terminar(false, true);
}, true);

// El clic que llega al soltar un arrastre no ordena la tabla (solo se anula
// un clic en los encabezados: uno en otro lado sigue de largo).
document.addEventListener("click", e=>{
  if(Date.now() >= ignorarClicHasta || !cerca(e.target, FILA)) return;
  ignorarClicHasta = 0;
  e.preventDefault();
  e.stopPropagation();
}, true);

// Nada de arrastrar texto o imágenes desde los encabezados.
document.addEventListener("dragstart", e=>{
  if(cerca(e.target, FILA)) e.preventDefault();
});

// Doble clic en un borde: la columna vuelve a su ancho de fábrica.
document.addEventListener("dblclick", e=>{
  const borde = cerca(e.target, `${FILA} [data-borde-col]`);
  if(!borde || columnasColapsadas()) return;
  e.preventDefault();
  if(quitarPesoColumna(borde.dataset.bordeCol)) aplicarAnchos();
});
