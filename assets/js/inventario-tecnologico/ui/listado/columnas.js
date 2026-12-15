import { state } from "../../nucleo/estado.js";
import { esc } from "../../nucleo/helpers.js";
import { cargarCamposActivo, hayEmpresaCustodio } from "../../nucleo/datos.js";
import { CLAVE_CAMPO_POR_COLUMNA, LABEL_CAMPO, PREFIJO_COLUMNA_CAMPO, etiquetaConUnidad, ordenarCampos } from "../../nucleo/campos-personalizados.js";
import { contenidoBotonFiltro, flechaOrden, opcionesFiltroCache, panelFiltroHtml, seleccionActiva } from "./filtros.js";
import { abrirModal, cerrarModal, renderMain } from "../render-raiz.js";
import * as CT from "../../nucleo/columnas-tabla.js";

export const DEFINICION_COLUMNAS = [
  { key:"inventario-tecnologico-tag",        label:"Tag",             core:true,  weight:1.0, sortCampo:"id",       filterCampo:null,           campoTexto:"colTag",       placeholder:"Ej: 012" },
  { key:"tipo",       label:"Tipo",            core:false, weight:1.9, sortCampo:"tipo",     filterCampo:"tipo",         campoTexto:"colTipo",      placeholder:"Buscar tipo…" },
  { key:"marca",      label:"Marca",           core:false, weight:1.5, sortCampo:"marca",    filterCampo:"marca",        campoTexto:"colMarca",     placeholder:"Buscar marca…" },
  { key:"modelo",     label:"Modelo",          core:false, weight:1.6, sortCampo:"modelo",   filterCampo:null,           campoTexto:"colModelo",    placeholder:"Buscar modelo…" },
  { key:"nombre",     label:"Nombre equipo",   core:false, weight:1.6, sortCampo:"nombre",   filterCampo:null,           campoTexto:"colNombre",    placeholder:"Buscar nombre…" },
  { key:"estado",     label:"Estado",          core:false, weight:1.2, sortCampo:"estado",   filterCampo:"estado",       campoTexto:null,           placeholder:null },
  { key:"custodio",   label:"Custodio",        core:false, weight:2.4, sortCampo:"custodio", filterCampo:"custodioClase",campoTexto:"colCustodio",  placeholder:"Buscar nombre…" },
  { key:"cargo",      label:"Cargo",           core:false, weight:1.5, sortCampo:"cargo",    filterCampo:null,           campoTexto:"colCargo",     placeholder:"Buscar cargo…" },
  { key:"empresacustodio", label:"Empresa custodio", core:false, weight:1.4, sortCampo:"empresacustodio", filterCampo:"empresaCustodio", campoTexto:null, placeholder:null },
  { key:"fechaentrega",label:"Fecha entrega",  core:false, weight:1.3, sortCampo:"fechaentrega",filterCampo:null,        campoTexto:null,           placeholder:null },
  { key:"propiedad",  label:"Propiedad",       core:false, weight:1.1, sortCampo:"propiedad",filterCampo:"propiedad",    campoTexto:"colPropiedad", placeholder:"Buscar propiedad…" },
  { key:"serie",      label:"Serie",           core:false, weight:1.4, sortCampo:"serie",    filterCampo:null,           campoTexto:"colSerie",     placeholder:"Buscar serie…" },
  { key:"so",         label:"Sist. operativo", core:false, weight:1.3, sortCampo:"so",       filterCampo:null,           campoTexto:"colSo",        placeholder:"Buscar SO…" },
  { key:"ram",        label:"RAM (GB)",        core:false, weight:0.8, sortCampo:"ram",      filterCampo:null,           campoTexto:null,           placeholder:null },
  { key:"disco",      label:"Disco (GB)",      core:false, weight:0.8, sortCampo:"disco",    filterCampo:null,           campoTexto:null,           placeholder:null },
  { key:"procesador", label:"Procesador",      core:false, weight:1.5, sortCampo:"procesador",filterCampo:null,          campoTexto:null,           placeholder:null },
  { key:"macwifi",    label:"MAC WiFi",        core:false, weight:1.4, sortCampo:"macwifi",  filterCampo:null,           campoTexto:null,           placeholder:null },
  { key:"maceth",     label:"MAC Ethernet",    core:false, weight:1.4, sortCampo:"maceth",   filterCampo:null,           campoTexto:null,           placeholder:null },
  { key:"fecha",      label:"Adquisición",     core:false, weight:1.6, sortCampo:"fecha",    filterCampo:null,           campoTexto:null,           placeholder:null, filtroFecha:true },
  { key:"proveedor",  label:"Proveedor",       core:false, weight:1.3, sortCampo:"proveedor",filterCampo:null,           campoTexto:"colProveedor", placeholder:"Buscar proveedor…" },
  { key:"valorcompra",label:"Valor compra",    core:false, weight:1.1, sortCampo:"valorcompra",filterCampo:null,         campoTexto:null,           placeholder:null },
  { key:"valoractual",label:"Valor actual",    core:false, weight:1.3, sortCampo:"valoractual",filterCampo:null,         campoTexto:null,           placeholder:null },
  { key:"vidautil",   label:"Vida útil",       core:false, weight:0.8, sortCampo:"vidautil", filterCampo:null,           campoTexto:null,           placeholder:null },
  { key:"color",      label:"Color",           core:false, weight:0.8, sortCampo:"color",    filterCampo:null,           campoTexto:null,           placeholder:null },
  { key:"longitud",   label:"Longitud (m)",    core:false, weight:0.8, sortCampo:"longitud", filterCampo:null,           campoTexto:null,           placeholder:null },
  { key:"acciones",   label:"",                core:true,  weight:2.2, sortCampo:null,       filterCampo:null,           campoTexto:null,           placeholder:null },
];

export const COLUMNAS_VISIBLES_DEFAULT = ["inventario-tecnologico-tag","tipo","marca","estado","custodio","propiedad","acciones"];

// v10: las columnas de la tabla. Las de siempre, con la etiqueta que se le
// haya puesto al campo en Configuración (si cambió), y una columna opcional
// por cada campo nuevo activo (clave "campo:<clave>"), antes de Acciones.
export function definicionColumnas(){
  const defs = cargarCamposActivo();
  const porClave = new Map(defs.map(d=>[d.clave, d]));
  // v22: la columna de la empresa del custodio, solo si existe en la base.
  const fijas = DEFINICION_COLUMNAS.filter(c=>c.key !== "empresacustodio" || hayEmpresaCustodio()).map(c=>{
    const d = porClave.get(CLAVE_CAMPO_POR_COLUMNA[c.key]);
    if(!d || d.etiqueta === LABEL_CAMPO[d.clave]) return c;
    return { ...c, label: etiquetaConUnidad(d) };
  });
  const nuevas = ordenarCampos(defs.filter(d=>!d.fijo && d.activo)).map(d=>({
    key: PREFIJO_COLUMNA_CAMPO + d.clave, label: etiquetaConUnidad(d), core: false,
    weight: d.tipo_dato === "texto_largo" ? 2 : 1.3,
    sortCampo: PREFIJO_COLUMNA_CAMPO + d.clave, filterCampo: null,
    campoTexto: d.tipo_dato === "fecha" ? null : PREFIJO_COLUMNA_CAMPO + d.clave,
    placeholder: "Buscar…", campo: d,
  }));
  const i = fijas.findIndex(c=>c.key === "acciones");
  return [...fijas.slice(0, i), ...nuevas, ...fijas.slice(i)];
}

export const LIMITE_COLUMNAS_RECOMENDADO = 7;

export const MEDIA_COLAPSADA = "(max-width:720px)";

export function columnasColapsadas(){
  return window.matchMedia && window.matchMedia(MEDIA_COLAPSADA).matches;
}

// v23: las que siempre se ven (Tag y Acciones).
export const CLAVES_SIEMPRE_VISIBLES = DEFINICION_COLUMNAS.filter(c=>c.core).map(c=>c.key);

const SVG_SUBIR = `<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M6 2 2 6.6h2.6V10h2.8V6.6H10z" fill="currentColor"/></svg>`;
const SVG_BAJAR = `<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M6 10 2 5.4h2.6V2h2.8v3.4H10z" fill="currentColor"/></svg>`;
const SVG_MANIJA = `<svg viewBox="0 0 8 12" width="8" height="12" aria-hidden="true" focusable="false"><circle cx="2" cy="2" r="1.1"/><circle cx="6" cy="2" r="1.1"/><circle cx="2" cy="6" r="1.1"/><circle cx="6" cy="6" r="1.1"/><circle cx="2" cy="10" r="1.1"/><circle cx="6" cy="10" r="1.1"/></svg>`;
const selector = (atributo, valor)=>`[${atributo}="${String(valor).replace(/["\\]/g, "\\$&")}"]`;

// La lista del gestor: arriba las visibles, en el orden de la tabla, con ↑ ↓
// (Tag también se mueve; Acciones no aparece: va siempre al final); abajo, las
// ocultas en orden alfabético.
function htmlListaColumnas(){
  const visibles = columnasVisiblesOrdenadas().filter(c=>c.key !== CT.CLAVE_ACCIONES);
  const enTabla = new Set(visibles.map(c=>c.key));
  const ocultas = definicionColumnas().filter(c=>c.key !== CT.CLAVE_ACCIONES && !enTabla.has(c.key))
    .sort((a,b)=>a.label.localeCompare(b.label,'es'));
  const filaVisible = (c, i)=>`
        <div class="inventario-tecnologico-cols-fila" data-col-opt="${esc(c.key)}" data-col-opt-label="${esc(c.label.toLowerCase())}">
          <label class="inventario-tecnologico-filter-opt">
            <input type="checkbox" data-col-toggle="${esc(c.key)}" checked ${c.core ? "disabled" : ""}>
            <span class="inventario-tecnologico-filter-opt-label">${esc(c.label)}</span>
          </label>
          <span class="inventario-tecnologico-cols-mover">
            <button type="button" class="inventario-tecnologico-btn inventario-tecnologico-btn-sm" data-col-mover="${esc(c.key)}" data-col-delta="-1" aria-label="Subir ${esc(c.label)}" title="Subir" ${i === 0 ? "disabled" : ""}>${SVG_SUBIR}</button>
            <button type="button" class="inventario-tecnologico-btn inventario-tecnologico-btn-sm" data-col-mover="${esc(c.key)}" data-col-delta="1" aria-label="Bajar ${esc(c.label)}" title="Bajar" ${i === visibles.length - 1 ? "disabled" : ""}>${SVG_BAJAR}</button>
          </span>
        </div>`;
  const filaOculta = c=>`
        <label class="inventario-tecnologico-filter-opt" data-col-opt="${esc(c.key)}" data-col-opt-label="${esc(c.label.toLowerCase())}">
          <input type="checkbox" data-col-toggle="${esc(c.key)}">
          <span class="inventario-tecnologico-filter-opt-label">${esc(c.label)}</span>
        </label>`;
  return `
      <div class="inventario-tecnologico-cols-grupo" data-cols-grupo="visibles">
        <div class="inventario-tecnologico-cols-seccion">En la tabla, en este orden</div>${visibles.map(filaVisible).join("")}
      </div>
      ${ocultas.length ? `<div class="inventario-tecnologico-cols-grupo" data-cols-grupo="ocultas">
        <div class="inventario-tecnologico-cols-seccion">Ocultas</div>${ocultas.map(filaOculta).join("")}
      </div>` : ""}`;
}

// Task #30 — filtra la lista por el nombre mientras se escribe, sin tocar las
// columnas visibles (solo oculta filas; y el título de un grupo sin filas).
function aplicarFiltroLista(){
  const input = document.getElementById("inventario-tecnologico-filtro-cols-texto");
  const t = input ? input.value.trim().toLowerCase() : "";
  let visibles = 0;
  document.querySelectorAll("#inventario-tecnologico-lista-cols [data-col-opt]").forEach(fila=>{
    const coincide = fila.dataset.colOptLabel.includes(t);
    fila.style.display = coincide ? "" : "none";
    if(coincide) visibles++;
  });
  document.querySelectorAll("#inventario-tecnologico-lista-cols [data-cols-grupo]").forEach(g=>{
    g.style.display = [...g.querySelectorAll("[data-col-opt]")].some(f=>f.style.display !== "none") ? "" : "none";
  });
  const sin = document.getElementById("inventario-tecnologico-cols-sin-resultados");
  if(sin) sin.style.display = visibles === 0 ? "" : "none";
}

function repintarLista(foco, otroFoco){
  const lista = document.getElementById("inventario-tecnologico-lista-cols");
  if(!lista) return;
  lista.innerHTML = htmlListaColumnas();
  aplicarFiltroLista();
  const el = foco ? lista.querySelector(foco) : null;
  if(el && !el.disabled) return el.focus();
  const otro = otroFoco ? lista.querySelector(otroFoco) : null;
  if(otro) otro.focus();
}

export function abrirGestorColumnas(){
  const html = `<div class="inventario-tecnologico-modal">
    <div class="inventario-tecnologico-modal-header"><h3>Columnas visibles</h3><button class="inventario-tecnologico-modal-close">✕</button></div>
    <div class="inventario-tecnologico-modal-body">
      <div class="inventario-tecnologico-field inventario-tecnologico-hint" style="margin-bottom:10px;">Tag y Acciones siempre se muestran. Marca las columnas que quieres ver. Las visibles se ordenan con ↑ ↓ o arrastrando su encabezado en la tabla, y el ancho se cambia arrastrando el borde derecho del encabezado. En celular solo se muestran Tipo y Custodio.</div>
      <div id="inventario-tecnologico-aviso-columnas"></div>
      <input type="text" id="inventario-tecnologico-filtro-cols-texto" placeholder="Filtrar columnas por nombre…" style="margin-bottom:10px;" autocomplete="off">
      <div id="inventario-tecnologico-lista-cols" class="inventario-tecnologico-filter-panel-list" style="max-height:none;">${htmlListaColumnas()}</div>
      <div id="inventario-tecnologico-cols-sin-resultados" class="inventario-tecnologico-hint" style="display:none;">Ninguna columna coincide con esa búsqueda.</div>
    </div>
    <div class="inventario-tecnologico-modal-footer">
      <button class="inventario-tecnologico-btn" id="inventario-tecnologico-btn-restablecer-columnas" title="Vuelven las columnas, el orden y los anchos de fábrica">↺ Restablecer columnas por defecto</button>
      <button class="inventario-tecnologico-btn inventario-tecnologico-modal-close">Cerrar</button>
    </div>
  </div>`;
  abrirModal(html, ()=>{
    actualizarAvisoColumnas();
    const lista = document.getElementById("inventario-tecnologico-lista-cols");
    lista.addEventListener("change", e=>{
      const cb = e.target.closest("[data-col-toggle]");
      if(!cb || cb.disabled) return;
      const key = cb.dataset.colToggle;
      if(cb.checked) state.columnasVisibles.add(key); else state.columnasVisibles.delete(key);
      guardarPreferenciasColumnas();
      actualizarAvisoColumnas();
      renderMain(); // cambia el ancho de todas las columnas: hace falta rehacer el thead completo
      repintarLista(selector("data-col-toggle", key));
    });
    // v23: ↑ ↓ mueven la columna un lugar entre las visibles (con teclado o
    // en pantalla táctil, sin arrastrar).
    lista.addEventListener("click", e=>{
      const b = e.target.closest("[data-col-mover]");
      if(!b || b.disabled) return;
      const key = b.dataset.colMover;
      moverColumnaEntreVisibles(key, Number(b.dataset.colDelta));
      renderMain();
      repintarLista(`${selector("data-col-mover", key)}${selector("data-col-delta", b.dataset.colDelta)}`, `${selector("data-col-mover", key)}:not([disabled])`);
    });
    document.getElementById("inventario-tecnologico-btn-restablecer-columnas").addEventListener("click", ()=>{
      restablecerColumnasPorDefecto();
      cerrarModal(); renderMain(); abrirGestorColumnas();
    });
    document.getElementById("inventario-tecnologico-filtro-cols-texto").addEventListener("input", aplicarFiltroLista);
  });
}

// v23: también vuelven el orden y los anchos de fábrica, y se borra lo guardado.
export function restablecerColumnasPorDefecto(){
  definicionColumnas()
    .filter(c => state.columnasVisibles.has(c.key) && !COLUMNAS_VISIBLES_DEFAULT.includes(c.key))
    .forEach(c=>{
      if(c.filterCampo) state.filtros[c.filterCampo] = null;
      if(c.campoTexto) state.filtros[c.campoTexto] = "";
      if(c.filtroFecha){ state.filtros.colFechaDesde = ""; state.filtros.colFechaHasta = ""; }
    });
  state.columnasVisibles = new Set(COLUMNAS_VISIBLES_DEFAULT);
  state.ordenColumnas = null;
  state.anchosColumnas = {};
  preferenciasLeidas = true;
  try{ localStorage.removeItem(CT.CLAVE_PREFERENCIAS_COLUMNAS); }catch(e){ /* sin almacenamiento: no había nada guardado */ }
}

export function actualizarAvisoColumnas(){
  const holder = document.getElementById("inventario-tecnologico-aviso-columnas");
  if(!holder) return;
  const total = columnasVisiblesOrdenadas().length;
  holder.innerHTML = total > LIMITE_COLUMNAS_RECOMENDADO
    ? `<div class="inventario-tecnologico-alert inventario-tecnologico-alert-error" style="margin-bottom:10px;">Tienes ${total} columnas visibles. Recomendamos no pasar de ${LIMITE_COLUMNAS_RECOMENDADO} para que la tabla se siga leyendo bien en pantallas medianas — pero si te sirve así, puedes dejarlo.</div>`
    : "";
}

export function thColumna(o){
  const { sortCampo, filterCampo, label, ordenable, opcionesChecklist, campoTexto, placeholderTexto, filtroFecha, colClass, widthPct, dataCol, conBorde, primeraMovil } = o;
  const filaLabel = ordenable
    ? `<span class="inventario-tecnologico-th-label inventario-tecnologico-th-sortable" data-sort="${sortCampo}"><span class="inventario-tecnologico-th-label-text">${esc(label)}</span>${flechaOrden(sortCampo)}</span>`
    : `<span class="inventario-tecnologico-th-label"><span class="inventario-tecnologico-th-label-text">${esc(label)}</span></span>`;
  let filtroBtn = "";
  if(opcionesChecklist){
    const seleccion = seleccionActiva(filterCampo);
    const activo = seleccion.size < opcionesChecklist.length;
    const vacio = seleccion.size === 0;
    filtroBtn = `<div class="inventario-tecnologico-th-filter">
      <button type="button" class="inventario-tecnologico-th-filter-btn ${activo?'inventario-tecnologico-active':''} ${vacio?'inventario-tecnologico-empty':''}" data-filtro-btn="${filterCampo}" tabindex="0" aria-label="Filtrar ${esc(label)}">${contenidoBotonFiltro(filterCampo, opcionesChecklist)}</button>
      ${panelFiltroHtml(filterCampo, opcionesChecklist)}
    </div>`;
  }
  const filaTexto = filtroFecha
    ? `<div class="inventario-tecnologico-th-row2 inventario-tecnologico-th-row2-fecha">
        <input type="date" class="inventario-tecnologico-th-date-filter" data-col-fecha="colFechaDesde" title="Desde" value="${esc(state.filtros.colFechaDesde||'')}">
        <input type="date" class="inventario-tecnologico-th-date-filter" data-col-fecha="colFechaHasta" title="Hasta" value="${esc(state.filtros.colFechaHasta||'')}">
      </div>`
    : campoTexto
    ? `<div class="inventario-tecnologico-th-row2"><input type="text" class="inventario-tecnologico-th-text-filter" data-col-texto="${campoTexto}" placeholder="${esc(placeholderTexto||'Buscar…')}" value="${esc(state.filtros[campoTexto]||'')}"></div>`
    : "";
  const estilo = widthPct ? ` style="width:${widthPct}"` : "";
  // v23: con dataCol la columna se mueve arrastrando su encabezado (la manija
  // es solo una pista) y, con conBorde, cambia de ancho arrastrando su borde.
  const clases = [colClass || "", dataCol ? "inventario-tecnologico-th-movible" : "", primeraMovil ? "inventario-tecnologico-th-primera-movil" : ""].filter(Boolean).join(" ");
  const datos = dataCol ? ` data-col="${esc(dataCol)}"` : "";
  const manija = dataCol ? `<span class="inventario-tecnologico-th-grip" aria-hidden="true" title="Arrastra para mover la columna">${SVG_MANIJA}</span>` : "";
  const borde = dataCol && conBorde ? `<span class="inventario-tecnologico-th-borde" data-borde-col="${esc(dataCol)}" aria-hidden="true" title="Arrastra para cambiar el ancho · doble clic: su ancho de siempre"></span>` : "";
  return `<th class="${clases}"${datos}${estilo}><div class="inventario-tecnologico-th-inner"><div class="inventario-tecnologico-th-row1">${manija}${filaLabel}${filtroBtn}</div>${filaTexto}</div>${borde}</th>`;
}

// ---------------------------------------------------------------------------
// v23: el orden y los anchos (la lógica está en nucleo/columnas-tabla.js)
// ---------------------------------------------------------------------------

export function clavesDeFabrica(){
  return definicionColumnas().map(c=>c.key);
}

// Lo guardado se lee la primera vez que hace falta, no al cargar el módulo:
// estado.js y este módulo se importan en círculo (vía render-raiz.js) y, al
// evaluarse este, `state` todavía no existe.
let preferenciasLeidas = false;
function asegurarPreferencias(){
  if(preferenciasLeidas) return;
  preferenciasLeidas = true;
  cargarPreferenciasColumnas();
}

// Todas las columnas, en el orden de la tabla (las ocultas, junto a la que
// tienen antes de fábrica).
export function ordenColumnasActual(){
  asegurarPreferencias();
  return CT.mezclarOrden(clavesDeFabrica(), state.ordenColumnas);
}

export function columnasVisiblesOrdenadas(){
  asegurarPreferencias();
  const defs = definicionColumnas();
  const porKey = new Map(defs.map(c=>[c.key, c]));
  return CT.mezclarOrden(defs.map(c=>c.key), state.ordenColumnas).filter(k=>state.columnasVisibles.has(k)).map(k=>porKey.get(k));
}

export function hayOrdenPropio(){
  asegurarPreferencias();
  return CT.esOrdenPropio(clavesDeFabrica(), state.ordenColumnas, state.columnasVisibles);
}

// Se guarda en el navegador (no en la base): las visibles, el orden (solo si
// no es el de fábrica) y los anchos cambiados.
export function guardarPreferenciasColumnas(){
  asegurarPreferencias();
  state.ordenColumnas = CT.ordenParaGuardar(clavesDeFabrica(), state.ordenColumnas, state.columnasVisibles);
  try{
    localStorage.setItem(CT.CLAVE_PREFERENCIAS_COLUMNAS, CT.textoPreferencias({
      visibles: [...state.columnasVisibles], orden: state.ordenColumnas, anchos: state.anchosColumnas,
    }));
  }catch(e){ /* sin almacenamiento: solo no se recuerda */ }
}

export function cargarPreferenciasColumnas(){
  preferenciasLeidas = true;
  let p = null;
  try{ p = CT.leerPreferencias(localStorage.getItem(CT.CLAVE_PREFERENCIAS_COLUMNAS)); }catch(e){ p = null; }
  if(!p) return false;
  if(p.visibles) state.columnasVisibles = new Set([...p.visibles, ...CLAVES_SIEMPRE_VISIBLES]);
  state.ordenColumnas = p.orden;
  state.anchosColumnas = p.anchos;
  return true;
}

// Pone una columna justo antes de otra (null: al final, antes de Acciones).
// Devuelve si cambió algo de lo que se ve.
export function moverColumna(clave, destino){
  const actual = ordenColumnasActual();
  if(CT.mismoLugar(actual, clave, destino, state.columnasVisibles)) return false;
  state.ordenColumnas = CT.moverAntesDe(actual, clave, destino);
  guardarPreferenciasColumnas();
  return true;
}

export function moverColumnaEntreVisibles(clave, delta){
  state.ordenColumnas = CT.moverEntreVisibles(ordenColumnasActual(), state.columnasVisibles, clave, delta);
  guardarPreferenciasColumnas();
}

export function fijarPesosColumnas(pesos){
  asegurarPreferencias();
  state.anchosColumnas = { ...state.anchosColumnas, ...pesos };
  guardarPreferenciasColumnas();
}

export function quitarPesoColumna(clave){
  asegurarPreferencias();
  if(!state.anchosColumnas || !Object.prototype.hasOwnProperty.call(state.anchosColumnas, clave)) return false;
  const { [clave]: _, ...resto } = state.anchosColumnas;
  state.anchosColumnas = resto;
  guardarPreferenciasColumnas();
  return true;
}

// El ancho (en %) de cada columna visible, por clave.
export function porcentajesVisibles(){
  const cols = columnasVisiblesOrdenadas();
  const pcts = CT.porcentajes(CT.pesosDe(cols, state.anchosColumnas));
  return new Map(cols.map((c, i)=>[c.key, pcts[i]]));
}

export function filaEncabezados(){
  const cols = columnasVisiblesOrdenadas();
  const pcts = CT.porcentajes(CT.pesosDe(cols, state.anchosColumnas));
  // En celular solo quedan Tipo y Custodio: la primera de las dos abre su
  // filtro hacia la derecha (si no, se sale de la pantalla).
  const primeraMovil = (cols.find(c=>c.key === "tipo" || c.key === "custodio") || {}).key;
  return cols.map((c, i)=>{
    const widthPct = pcts[i].toFixed(3) + "%";
    if(c.key === CT.CLAVE_ACCIONES) return `<th class="inventario-tecnologico-col-acciones" data-col="acciones" style="width:${widthPct}"></th>`;
    return thColumna({
      sortCampo:c.sortCampo, filterCampo:c.filterCampo, label:c.label,
      ordenable:!!c.sortCampo,
      opcionesChecklist:c.filterCampo ? opcionesFiltroCache[c.filterCampo] : null,
      campoTexto:c.campoTexto, placeholderTexto:c.placeholder, filtroFecha:c.filtroFecha,
      colClass:`inventario-tecnologico-col-${c.key}`, widthPct,
      dataCol:c.key, conBorde: i < cols.length - 1, primeraMovil: c.key === primeraMovil,
    });
  }).join("");
}
