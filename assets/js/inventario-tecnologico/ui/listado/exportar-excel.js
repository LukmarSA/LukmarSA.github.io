import { cargarActivos, cargarTiposActivo, hayEmpresaCustodio } from "../../nucleo/datos.js";
import { state } from "../../nucleo/estado.js";
import { fmtFecha, fmtTag, hoyISO, valorActualActivo } from "../../nucleo/helpers.js";
import { colorTipo, columnaAplicaATipo, infoEstado, infoPropiedad } from "../../nucleo/opciones-configurables.js";
import { valorCrudo, valorParaExcel } from "../../nucleo/campos-personalizados.js";
import { empresaDelActivo, normalizarEmpresa } from "../../nucleo/empresa-custodio.js";
import * as X from "../../nucleo/excel-activos.js";
import { fechaEnPalabras } from "../detalle/acta.js";
import { columnasVisiblesOrdenadas, definicionColumnas, hayOrdenPropio } from "./columnas.js";
import { ordenarParaTodo } from "../../nucleo/columnas-tabla.js";
import { labelOpcionFiltro, listaOrdenadaFiltrada, tramoVigente } from "./filtros.js";
import { NOMBRE_COLUMNA_KPI } from "./resumen.js";
import { mostrarToast } from "../render-raiz.js";

// v22: dos maneras de exportar, las dos con un bloque por tipo (con el color
// del tipo y su propia Tabla de Excel), sobre la plantilla de siempre (logo,
// título y «F. Actualización»):
//   * "vista": lo que muestra la tabla en ese momento: las filas filtradas, en
//     su orden, con las columnas visibles y sus mismos nombres.
//   * "todo": todos los activos, sin filtros, con todas las columnas (también
//     el Gmail y la contraseña de los celulares), más la hoja del historial de
//     custodia. v23: si la tabla tiene un orden propio, primero van sus
//     columnas visibles en ese orden y después las demás en ORDEN_TODO.
// En cada bloque van solo las columnas que aplican a ese tipo (las que la
// tabla muestra como «n/a» no van).

export const PLANTILLA_ACTIVOS = "assets/plantillas/ActivosTecnologicos.xlsx";

export function etiquetaCustodioTipo(tipo){
  if(tipo==="area") return "Área / departamento";
  if(tipo==="mantenimiento") return "Mantenimiento";
  if(tipo==="persona") return "Persona";
  return "";
}

// El valor de cada columna de la tabla (las de los campos nuevos se arman aparte).
const VALOR = {
  "inventario-tecnologico-tag": a=>fmtTag(a),
  tipo: a=>a.tipo,
  marca: a=>a.marca,
  modelo: a=>a.modelo,
  nombre: a=>a.nombre_dispositivo,
  estado: a=>infoEstado(a.estado).label,
  custodio: a=>a.custodio ? a.custodio.nombre : "Disponible",
  cargo: a=>a.custodio ? a.custodio.cargo : null,
  empresacustodio: a=>empresaDelActivo(a),
  fechaentrega: a=>(tramoVigente(a) || {}).desde,
  propiedad: a=>infoPropiedad(a.propiedad).label,
  serie: a=>a.serie,
  so: a=>a.sistema_operativo,
  ram: a=>a.ram_gb,
  disco: a=>a.disco_gb,
  procesador: a=>a.procesador,
  macwifi: a=>a.mac_wifi,
  maceth: a=>a.mac_ethernet,
  fecha: a=>a.fecha_adquisicion,
  proveedor: a=>a.proveedor,
  valorcompra: a=>a.valor_compra,
  valoractual: a=>valorActualActivo(a),
  vidautil: a=>a.vida_util_anios,
  color: a=>a.color,
  longitud: a=>a.longitud_m,
};
const FORMATO = { fechaentrega: "fecha", fecha: "fecha", ram: "numero", disco: "numero", longitud: "numero", valorcompra: "moneda", valoractual: "moneda", vidautil: "anios" };

// Las que la tabla no tiene y van en «Todo».
const EXTRA_TODO = {
  empresa: { etiqueta: "Empresa", valor: a=>a.propiedad === "eq" ? "EQ Soluciones" : "Lukmar" },
  tipocustodio: { etiqueta: "Tipo de custodio", valor: a=>a.custodio ? etiquetaCustodioTipo(a.custodio.tipo_custodio) : "" },
  gmail: { etiqueta: "Gmail", valor: a=>a.celular ? a.celular.gmail : null, soloSiHay: true },
  password: { etiqueta: "Contraseña", valor: a=>a.celular ? a.celular.password : null, soloSiHay: true },
};
export const ORDEN_TODO = ["inventario-tecnologico-tag", "empresa", "tipo", "marca", "modelo", "serie", "nombre", "propiedad", "estado",
  "custodio", "tipocustodio", "cargo", "empresacustodio", "fechaentrega", "so", "ram", "disco", "procesador", "macwifi", "maceth",
  "proveedor", "fecha", "valorcompra", "valoractual", "vidautil", "color", "longitud", "*campos*", "gmail", "password"];

const formatoCampo = d=>d.tipo_dato === "numero" ? "numero" : (d.tipo_dato === "fecha" ? "fecha" : "texto");
const sinValor = v=>v === null || v === undefined || (typeof v === "string" && v.trim() === "");

function deDefinicion(c){
  if(c.campo) return { key: c.key, etiqueta: c.label, formato: formatoCampo(c.campo), valor: a=>valorParaExcel(c.campo, valorCrudo(a, c.campo)), aplica: tipo=>columnaAplicaATipo(c.key, tipo) };
  return { key: c.key, etiqueta: c.label, formato: FORMATO[c.key] || "texto", valor: VALOR[c.key], aplica: tipo=>columnaAplicaATipo(c.key, tipo) };
}

// Las columnas de cada modo, con su etiqueta (la de la tabla), formato, valor y si aplican a un tipo.
export function columnasParaExportar(modo){
  if(modo === "vista") return columnasVisiblesOrdenadas().filter(c=>c.key !== "acciones" && (c.campo || VALOR[c.key])).map(deDefinicion);
  const defs = definicionColumnas();
  const porKey = new Map(defs.map(c=>[c.key, c]));
  const out = [];
  for(const k of ORDEN_TODO){
    if(k === "*campos*"){ defs.filter(c=>c.campo).forEach(c=>out.push(deDefinicion(c))); continue; }
    if(EXTRA_TODO[k]){ const e = EXTRA_TODO[k]; out.push({ key: k, etiqueta: e.etiqueta, formato: "texto", valor: e.valor, aplica: ()=>true, soloSiHay: !!e.soloSiHay }); continue; }
    if(porKey.has(k) && VALOR[k]) out.push(deDefinicion(porKey.get(k)));
  }
  if(!hayOrdenPropio()) return out;
  const porClave = new Map(out.map(c=>[c.key, c]));
  return ordenarParaTodo(out.map(c=>c.key), columnasVisiblesOrdenadas().map(c=>c.key)).map(k=>porClave.get(k));
}

// Un bloque por tipo: título, color, nombre de Tabla, columnas (con «No.») y filas.
export function bloquesParaExportar(lista, columnas){
  const grupos = X.agruparPorTipo(lista, cargarTiposActivo().map(t=>t.nombre));
  const usados = new Set();
  return grupos.map(g=>{
    const cols = columnas.filter(c=>c.aplica(g.tipo) && (!c.soloSiHay || g.activos.some(a=>!sinValor(c.valor(a)))));
    return {
      tipo: g.tipo,
      titulo: X.tituloBloque(g.tipo, g.activos.length),
      color: X.colorArgb(g.tipo ? colorTipo(g.tipo) : null),
      nombreTabla: X.nombreTabla(g.tipo, usados),
      columnas: [{ etiqueta: "No.", formato: "centro" }, ...cols.map(c=>({ etiqueta: c.etiqueta, formato: c.formato }))],
      filas: g.activos.map((a, i)=>[i + 1, ...cols.map(c=>c.valor(a))]),
    };
  });
}

const resumirLista = (xs, max = 4)=>xs.length <= max ? xs.join(", ") : `${xs.slice(0, max).join(", ")} y ${xs.length - max} más`;

// Los filtros de la tabla en palabras, para la línea de arriba del Excel.
export function describirFiltros(){
  const f = state.filtros, partes = [];
  for(const campo of ["tipo", "marca", "propiedad", "estado", "custodioClase", "empresaCustodio"]){
    const sel = f[campo];
    if(sel === null || sel === undefined) continue;
    const etiquetas = [...sel].map(v=>labelOpcionFiltro(campo, v));
    partes.push(`${NOMBRE_COLUMNA_KPI[campo] || campo}: ${etiquetas.length ? resumirLista(etiquetas) : "ninguno"}`);
  }
  const defs = definicionColumnas();
  for(const c of defs){
    if(!c.campoTexto) continue;
    const v = f[c.campoTexto];
    if(typeof v === "string" && v.trim()) partes.push(`${c.label} contiene «${v.trim()}»`);
  }
  if(f.colFechaDesde || f.colFechaHasta){
    const etiqueta = (defs.find(c=>c.filtroFecha) || {}).label || "Adquisición";
    partes.push([etiqueta, f.colFechaDesde ? `desde ${fmtFecha(f.colFechaDesde)}` : "", f.colFechaHasta ? `hasta ${fmtFecha(f.colFechaHasta)}` : ""].filter(Boolean).join(" "));
  }
  if(f.texto && f.texto.trim()) partes.push(`Búsqueda: «${f.texto.trim()}»`);
  return partes.length ? partes.join("; ") : "sin filtros";
}

export function subtituloExportacion(modo, n){
  const activos = `${n} ${n === 1 ? "activo" : "activos"}`;
  return modo === "vista" ? `Como se ve en la tabla · ${activos} · ${describirFiltros()}` : `Todos los activos · ${activos} · todas las columnas${hayOrdenPropio() ? ", primero las de la tabla en su orden" : ""}`;
}

export function nombreArchivoExcel(modo, hoy = hoyISO()){
  return `Activos_${modo === "vista" ? "como_se_ve" : "todo"}_${hoy}.xlsx`;
}

// ---------------------------------------------------------------------------
// El libro
// ---------------------------------------------------------------------------

const reCelda = ref=>new RegExp(`<c r="${ref}"(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</c>)`);
// Los reemplazos con texto de los activos van siempre con una función: un «$»
// en el texto (por ejemplo «US$&») no debe tomarse como patrón de reemplazo.
const moverCelda = (xml, ref)=>xml.replace(/^<c r="[A-Z]+\d+"/, ()=>`<c r="${ref}"`);
const estiloCelda = xml=>((xml && /\ss="(\d+)"/.exec(xml)) || [])[1] || "0";

// Sin crear entradas de carpeta en el zip (la plantilla no las tiene).
function escribir(zip, ruta, contenido){ zip.file(ruta, contenido, { createFolders: false }); }

function quitarRelaciones(relsXml, tipos){
  return relsXml.replace(/<Relationship\b[^>]*\/>/g, r=>tipos.some(t=>new RegExp(`Type="[^"]*/${t}"`).test(r)) ? "" : r);
}
function quitarOverride(ct, parte){ return ct.replace(new RegExp(`<Override PartName="${parte.replace(/\./g, "\\.")}"[^>]*/>`), ""); }

function appXml(app, hojas, rangos){
  const pares = [`<vt:variant><vt:lpstr>Hojas de cálculo</vt:lpstr></vt:variant><vt:variant><vt:i4>${hojas.length}</vt:i4></vt:variant>`];
  if(rangos.length) pares.push(`<vt:variant><vt:lpstr>Rangos con nombre</vt:lpstr></vt:variant><vt:variant><vt:i4>${rangos.length}</vt:i4></vt:variant>`);
  const titulos = [...hojas, ...rangos];
  return app
    .replace(/<HeadingPairs>[\s\S]*?<\/HeadingPairs>/, ()=>`<HeadingPairs><vt:vector size="${pares.length * 2}" baseType="variant">${pares.join("")}</vt:vector></HeadingPairs>`)
    .replace(/<TitlesOfParts>[\s\S]*?<\/TitlesOfParts>/, ()=>`<TitlesOfParts><vt:vector size="${titulos.length}" baseType="lpstr">${titulos.map(t=>`<vt:lpstr>${X.textoXml(t)}</vt:lpstr>`).join("")}</vt:vector></TitlesOfParts>`);
}

// Arma el libro sobre la plantilla ya abierta con JSZip. Devuelve el zip.
export async function armarLibroActivos(zip, { modo, bloques, subtitulo, fecha, historial = null, conEmpresa = true }){
  const leer = async ruta=>{ const f = zip.file(ruta); if(!f) throw new Error(`La plantilla no tiene ${ruta}.`); return f.async("string"); };

  // Estilos: un relleno por color de tipo y los de las celdas de datos.
  const { xml: styles, estilos } = X.agregarEstilos(await leer("xl/styles.xml"), bloques.map(b=>b.color));
  escribir(zip, "xl/styles.xml", styles);

  // ---------- Hoja «Activos» (la «Computadores» de la plantilla)
  let hoja = await leer("xl/worksheets/sheet1.xml");
  const celda = ref=>{ const m = reCelda(ref).exec(hoja); return m ? m[0] : null; };
  const cTitulo = celda("B1"), cEtiquetaFecha = celda("F7"), cFecha = celda("G7");
  if(!cTitulo || !cEtiquetaFecha || !cFecha) throw new Error("La plantilla cambió: no encuentro el título (B1) o la fecha (F7 y G7).");
  const sBanda = estiloCelda(celda("A1"));

  const armado = X.armarBloques(bloques, estilos);
  const ultima = Math.max(armado.anchos.length, 7);
  const anchos = Array.from({ length: ultima }, (_, i)=>armado.anchos[i] || 12);
  // «F. Actualización:» en la antepenúltima columna y la fecha, en palabras,
  // en las dos últimas (combinadas).
  anchos[ultima - 3] = Math.max(anchos[ultima - 3], 17);
  if(anchos[ultima - 2] + anchos[ultima - 1] < 25) anchos[ultima - 1] = 25 - anchos[ultima - 2];

  // El título empieza después del logo (que ahora tiene tamaño fijo).
  let dibujo = zip.file("xl/drawings/drawing1.xml") ? await leer("xl/drawings/drawing1.xml") : null;
  let pixelesLogo = 0;
  if(dibujo){
    dibujo = X.logoConTamanoFijo(dibujo);
    escribir(zip, "xl/drawings/drawing1.xml", dibujo);
    const ext = /<xdr:ext cx="(\d+)" cy="(\d+)"\/>/.exec(dibujo), off = /<xdr:colOff>(\d+)<\/xdr:colOff>/.exec(dibujo);
    if(ext) pixelesLogo = Math.round((Number(ext[1]) + Number(off ? off[1] : 0)) / 9525) + 12;
  }
  const inicioTitulo = Math.max(2, Math.min(X.columnaDespuesDelLogo(anchos, pixelesLogo), ultima - 3));
  const L = X.letraColumna, fin = L(ultima);
  const banda = (fila, desde = 1)=>Array.from({ length: ultima - desde + 1 }, (_, i)=>`<c r="${L(desde + i)}${fila}" s="${sBanda}"/>`).join("");
  const filasArriba = [
    `<row r="1" spans="1:${ultima}" ht="22.2" customHeight="1">${banda(1).replace(new RegExp(`<c r="${L(inicioTitulo)}1" s="\\d+"/>`), ()=>moverCelda(cTitulo, `${L(inicioTitulo)}1`))}</row>`,
    `<row r="2" spans="1:${ultima}" ht="15" customHeight="1">${banda(2)}</row>`,
    `<row r="3" spans="1:${ultima}" ht="15" customHeight="1">${banda(3)}</row>`,
    `<row r="4" spans="1:${ultima}" ht="15" customHeight="1">${banda(4)}</row>`,
    `<row r="5" spans="1:${ultima}" ht="11.25" customHeight="1">${banda(5)}</row>`,
    `<row r="7" spans="1:${ultima}" ht="15.6" customHeight="1">${X.celdaTexto("A7", subtitulo, estilos.sub)}${moverCelda(cEtiquetaFecha, `${L(ultima - 2)}7`)}${moverCelda(cFecha, `${L(ultima - 1)}7`)}<c r="${fin}7" s="${estiloCelda(cFecha)}"/></row>`,
  ];
  const merges = [`A1:${L(inicioTitulo - 1)}5`, `${L(inicioTitulo)}1:${fin}5`, `${L(ultima - 1)}7:${fin}7`, ...armado.merges];
  const tablas = armado.tablas.map((t, i)=>({ ...t, id: 3 + i, archivo: `table${3 + i}.xml`, rid: `rIdT${i + 1}` }));
  hoja = hoja
    .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:${fin}${Math.max(7, armado.ultimaFila)}"/>`)
    .replace(/<selection\b[^>]*\/>/, `<selection activeCell="A1" sqref="A1"/>`)
    .replace(/<cols>[\s\S]*?<\/cols>/, ()=>X.xmlColumnas(anchos))
    .replace(/<sheetData>[\s\S]*?<\/sheetData>|<sheetData\/>/, ()=>`<sheetData>${filasArriba.join("")}${armado.filas.join("")}</sheetData>`)
    .replace(/<mergeCells\b[\s\S]*?<\/mergeCells>/, `<mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${m}"/>`).join("")}</mergeCells>`)
    .replace(/<legacyDrawing\b[^>]*\/>/, "")
    .replace(/<tableParts\b[\s\S]*?<\/tableParts>/, `<tableParts count="${tablas.length}">${tablas.map(t=>`<tablePart r:id="${t.rid}"/>`).join("")}</tableParts>`);
  escribir(zip, "xl/worksheets/sheet1.xml", hoja);

  let rels1 = quitarRelaciones(await leer("xl/worksheets/_rels/sheet1.xml.rels"), ["comments", "vmlDrawing", "table"]);
  rels1 = rels1.replace("</Relationships>", ()=>tablas.map(t=>`<Relationship Id="${t.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/${t.archivo}"/>`).join("") + "</Relationships>");
  escribir(zip, "xl/worksheets/_rels/sheet1.xml.rels", rels1);
  ["xl/tables/table1.xml", "xl/comments1.xml", "xl/drawings/vmlDrawing1.vml"].forEach(r=>zip.remove(r));
  tablas.forEach(t=>escribir(zip, `xl/tables/${t.archivo}`, X.xmlTabla(t)));

  let ct = await leer("[Content_Types].xml");
  ct = quitarOverride(ct, "/xl/tables/table1.xml");
  ct = quitarOverride(ct, "/xl/comments1.xml");
  ct = quitarOverride(ct, "/xl/comments2.xml");
  ct = ct.replace("</Types>", ()=>tablas.map(t=>`<Override PartName="/xl/tables/${t.archivo}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>`).join("") + "</Types>");

  // ---------- Libro: nombre de la hoja, títulos de impresión y la hoja del historial
  let libro = await leer("xl/workbook.xml");
  libro = libro.replace(/<sheet name="Computadores"/, `<sheet name="Activos"`)
    .replace(/<definedName name="_xlnm\.Print_Titles" localSheetId="0">[^<]*<\/definedName>/, "");
  let relsLibro = await leer("xl/_rels/workbook.xml.rels");
  if(historial){
    await armarHistorial(zip, historial, estilos, { conEmpresa });
  } else {
    libro = libro.replace(/<sheet name="historial_custodia"[^>]*\/>/, "")
      .replace(/<definedName name="_xlnm\.Print_Titles" localSheetId="1">[^<]*<\/definedName>/, "");
    relsLibro = relsLibro.replace(/<Relationship\b[^>]*Target="worksheets\/sheet2\.xml"[^>]*\/>/, "");
    ["xl/worksheets/sheet2.xml", "xl/worksheets/_rels/sheet2.xml.rels", "xl/tables/table2.xml", "xl/drawings/vmlDrawing2.vml", "xl/printerSettings/printerSettings2.bin"].forEach(r=>zip.remove(r));
    ct = quitarOverride(ct, "/xl/worksheets/sheet2.xml");
    ct = quitarOverride(ct, "/xl/tables/table2.xml");
  }
  zip.remove("xl/comments2.xml");
  libro = libro.replace(/<definedNames>\s*<\/definedNames>/, "");
  escribir(zip, "xl/workbook.xml", libro);
  escribir(zip, "xl/_rels/workbook.xml.rels", relsLibro);
  escribir(zip, "[Content_Types].xml", ct);
  if(zip.file("docProps/app.xml")){
    escribir(zip, "docProps/app.xml", appXml(await leer("docProps/app.xml"), historial ? ["Activos", "historial_custodia"] : ["Activos"], historial ? ["historial_custodia!Títulos_a_imprimir"] : []));
  }

  // {{FECHA_ACTUALIZACION}} es un marcador único (la G7 de la plantilla).
  let shared = await leer("xl/sharedStrings.xml");
  shared = shared.split("{{FECHA_ACTUALIZACION}}").join(X.textoXml(fecha));
  escribir(zip, "xl/sharedStrings.xml", shared);
  return zip;
}

// La hoja «historial_custodia»: un renglón por tramo, del más antiguo al más
// nuevo (1 = más antiguo), con la empresa del custodio después del cargo (si
// la columna existe en la base; si no, las 7 columnas de la plantilla).
export async function armarHistorial(zip, lista, estilos, { conEmpresa = true } = {}){
  let h = await zip.file("xl/worksheets/sheet2.xml").async("string");
  const celda = ref=>{ const m = reCelda(ref).exec(h); return m ? m[0] : null; };
  const fila = n=>{ const m = new RegExp(`<row r="${n}"[^>]*>([\\s\\S]*?)</row>`).exec(h); return m ? m[1] : ""; };
  const s1 = estiloCelda(celda("G1")), sEnc = estiloCelda(celda("D3"));
  const nCols = conEmpresa ? 8 : 7, ultimaCol = X.letraColumna(nCols);
  const enc = conEmpresa
    ? ["A3", "B3", "C3", "D3"].map(r=>celda(r) || "").join("")
      + X.celdaTexto("E3", "Custodio Empresa", sEnc)
      + [["E3", "F3"], ["F3", "G3"], ["G3", "H3"]].map(([de, a])=>celda(de) ? moverCelda(celda(de), a) : "").join("")
    : ["A3", "B3", "C3", "D3", "E3", "F3", "G3"].map(r=>celda(r) || "").join("");
  const filas = [];
  let n = 4;
  for(const a of lista){
    [...a.historial_custodia].reverse().forEach((t, i)=>{
      const v = [fmtTag(a), t.nombre, etiquetaCustodioTipo(t.tipo_custodio), t.cargo, ...(conEmpresa ? [normalizarEmpresa(t.empresa_custodio)] : []), t.desde, t.hasta, i + 1];
      const f = ["texto", "texto", "texto", "texto", ...(conEmpresa ? ["texto"] : []), "fecha", "fecha", "centro"];
      filas.push(`<row r="${n}" spans="1:${nCols}" ht="18" customHeight="1">${v.map((x, j)=>X.celdaXml(`${X.letraColumna(j + 1)}${n}`, x, f[j], estilos)).join("")}</row>`);
      n++;
    });
  }
  const ultimaFila = Math.max(4, n - 1);
  // La fila 2 de la plantilla es una nota para quien la edita: acá va qué hay en la hoja.
  const filasXml = `<row r="1" spans="1:${nCols}" ht="30" customHeight="1">${fila(1)}${conEmpresa ? `<c r="H1" s="${s1}"/>` : ""}</row>`
    + `<row r="2" spans="1:${nCols}" ht="22.05" customHeight="1">${X.celdaTexto("A2", `Un renglón por tramo de custodia: por activo, del más antiguo (1) al más reciente · ${filas.length} ${filas.length === 1 ? "tramo" : "tramos"}`, estilos.sub)}</row>`
    + `<row r="3" spans="1:${nCols}" ht="31.95" customHeight="1">${enc}</row>`
    + (filas.length ? filas.join("") : `<row r="4" spans="1:${nCols}"/>`);
  h = h.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:${ultimaCol}${ultimaFila}"/>`)
    .replace(/<cols>[\s\S]*?<\/cols>/, ()=>X.xmlColumnas(conEmpresa ? [23.3, 22, 19, 22, 18, 13, 13, 9] : [23.3, 22, 19, 22, 13, 13, 9]))
    .replace(/<sheetData>[\s\S]*?<\/sheetData>/, ()=>`<sheetData>${filasXml}</sheetData>`)
    .replace(/<mergeCell ref="A1:G1"\/>/, `<mergeCell ref="A1:${ultimaCol}1"/>`)
    .replace(/<legacyDrawing\b[^>]*\/>/, "");
  escribir(zip, "xl/worksheets/sheet2.xml", h);
  const rels = zip.file("xl/worksheets/_rels/sheet2.xml.rels");
  if(rels) escribir(zip, "xl/worksheets/_rels/sheet2.xml.rels", quitarRelaciones(await rels.async("string"), ["comments", "vmlDrawing"]));
  zip.remove("xl/drawings/vmlDrawing2.vml");

  let tabla = await zip.file("xl/tables/table2.xml").async("string");
  tabla = tabla.replace(/ref="A3:G\d+"/g, `ref="A3:${ultimaCol}${ultimaFila}"`);
  if(conEmpresa){
    tabla = tabla.replace(/<tableColumns count="7">/, `<tableColumns count="8">`)
      .replace(/(<tableColumn\b[^>]*name="Custodio Cargo"[^>]*\/>)/, `$1<tableColumn id="8" name="Custodio Empresa"/>`);
  }
  escribir(zip, "xl/tables/table2.xml", tabla);
}

export async function exportarActivosExcel(modo = "vista"){
  const datos = cargarActivos();
  const lista = modo === "vista" ? listaOrdenadaFiltrada(datos) : [...datos.activos].sort((a, b)=>a.id - b.id);
  if(lista.length === 0){ mostrarToast(modo === "vista" ? "No hay activos que coincidan con los filtros actuales." : "No hay activos para exportar.", "error"); return null; }
  const bloques = bloquesParaExportar(lista, columnasParaExportar(modo));

  const resp = await fetch(PLANTILLA_ACTIVOS);
  if(!resp.ok) throw new Error(`No se pudo cargar la plantilla (${PLANTILLA_ACTIVOS}).`);
  const zip = await JSZip.loadAsync(await resp.arrayBuffer());
  await armarLibroActivos(zip, {
    modo, bloques, subtitulo: subtituloExportacion(modo, lista.length),
    fecha: fechaEnPalabras(hoyISO()), historial: modo === "todo" ? lista : null, conEmpresa: hayEmpresaCustodio(),
  });

  // Comprimido (DEFLATE): sin esto JSZip guarda las partes tal cual y el archivo pesa unas cuatro veces más.
  const salida = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 }, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(salida);
  const link = document.createElement("a");
  link.href = url; link.download = nombreArchivoExcel(modo);
  document.body.appendChild(link); link.click(); document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { activos: lista.length, bloques: bloques.length };
}
