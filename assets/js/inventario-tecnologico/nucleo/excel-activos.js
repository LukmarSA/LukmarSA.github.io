// v22: exportar los activos a Excel con un bloque por tipo, cada uno con el
// color de su tipo y su propia Tabla de Excel. Lógica pura (sin DOM, Supabase
// ni JSZip): grupos, colores, celdas, estilos y el XML de la hoja y de las
// tablas. La arma ui/listado/exportar-excel.js sobre la plantilla
// assets/plantillas/ActivosTecnologicos.xlsx (logo, título, fecha y la hoja del
// historial de custodia).

export const COLOR_GENERICO = "#57697C";
export const TEXTO_OSCURO = "FF1F2937";
export const TEXTO_CLARO = "FFFFFFFF";
export const BORDE_DATOS = "FFB9C2CE";
export const MAX_TEXTO_CELDA = 32767;

// Primera fila de los bloques (arriba van el logo, el título y la fecha).
export const FILA_PRIMER_BLOQUE = 9;

// ---------------------------------------------------------------------------
// Grupos
// ---------------------------------------------------------------------------

// Agrupa por tipo sin cambiar el orden de la lista dentro de cada grupo. Los
// grupos van en el orden de los tipos de Configuración (ordenTipos); después,
// los tipos que no están ahí (por nombre) y al final los activos sin tipo
// (tipo: null).
export function agruparPorTipo(activos, ordenTipos = []){
  const pos = new Map(ordenTipos.map((t, i)=>[t, i]));
  const grupos = new Map();
  for(const a of activos || []){
    const k = a && a.tipo ? a.tipo : null;
    if(!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(a);
  }
  const rango = t=>t === null ? [2, 0, ""] : (pos.has(t) ? [0, pos.get(t), ""] : [1, 0, t]);
  return [...grupos.entries()]
    .map(([tipo, lista])=>({ tipo, activos: lista }))
    .sort((x, y)=>{
      const [ax, bx, cx] = rango(x.tipo), [ay, by, cy] = rango(y.tipo);
      return ax - ay || bx - by || cx.localeCompare(cy, "es");
    });
}

// «LAPTOP · 52». Sin tipo: «SIN TIPO · 2».
export function tituloBloque(tipo, n){
  return `${String(tipo || "Sin tipo").toLocaleUpperCase("es")} · ${n}`;
}

// ---------------------------------------------------------------------------
// Colores
// ---------------------------------------------------------------------------

// "#57697c", "57697C" o "#abc" → "FF57697C". Lo que no es un color, el genérico.
export function colorArgb(hex, porDefecto = COLOR_GENERICO){
  let h = String(hex || "").trim().replace(/^#/, "");
  if(/^[0-9a-f]{3}$/i.test(h)) h = h.split("").map(c=>c + c).join("");
  if(!/^[0-9a-f]{6}$/i.test(h)) return porDefecto === null ? null : colorArgb(porDefecto, null) || "FF57697C";
  return "FF" + h.toUpperCase();
}

function luminancia(argb){
  const h = argb.slice(-6);
  const canal = i=>{
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4);
}

export function contraste(argbA, argbB){
  const a = luminancia(argbA), b = luminancia(argbB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// Blanco o gris oscuro, el que mejor se lea sobre el color del tipo.
export function colorTextoSobre(argbFondo){
  return contraste(argbFondo, TEXTO_CLARO) >= contraste(argbFondo, TEXTO_OSCURO) ? TEXTO_CLARO : TEXTO_OSCURO;
}

// ---------------------------------------------------------------------------
// Celdas
// ---------------------------------------------------------------------------

export function letraColumna(n){
  let s = "";
  for(let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

// Quita lo que no puede ir en un XML (caracteres de control y sustitutos
// sueltos) y escapa & < > ". Corta en el máximo de Excel por celda.
export function textoXml(valor){
  let t = String(valor ?? "");
  let limpio = "";
  for(let i = 0; i < t.length; i++){
    const c = t.charCodeAt(i);
    if(c >= 0xD800 && c <= 0xDBFF){
      const d = t.charCodeAt(i + 1);
      if(d >= 0xDC00 && d <= 0xDFFF){ limpio += t[i] + t[i + 1]; i++; }
      continue;
    }
    if(c >= 0xDC00 && c <= 0xDFFF) continue;
    if((c < 0x20 && c !== 0x09 && c !== 0x0A && c !== 0x0D) || c === 0xFFFE || c === 0xFFFF) continue;
    limpio += t[i];
  }
  if(limpio.length > MAX_TEXTO_CELDA) limpio = limpio.slice(0, MAX_TEXTO_CELDA);
  return limpio.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// "2025-03-01" → 45717 (días desde el 30-dic-1899, como Excel). null si no es una fecha.
export function fechaSerial(iso){
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? "").trim());
  if(!m) return null;
  const [an, me, di] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(an, me - 1, di);
  const d = new Date(t);
  if(Number.isNaN(t) || d.getUTCFullYear() !== an || d.getUTCMonth() !== me - 1 || d.getUTCDate() !== di) return null;
  return Math.round((t - Date.UTC(1899, 11, 30)) / 86400000);
}

const vacio = v=>v === null || v === undefined || (typeof v === "string" && v.trim() === "");

export function numeroDe(v){
  if(typeof v === "number") return Number.isFinite(v) ? v : null;
  if(typeof v === "string" && /^\s*-?\d+(\.\d+)?\s*$/.test(v)) return Number(v);
  return null;
}

// Una celda según el formato de su columna: texto, centro (el «No.»), numero,
// moneda, anios o fecha. Lo que no se puede leer como número o fecha va como
// texto, para no perderlo.
export function celdaXml(ref, valor, formato, estilos){
  if(vacio(valor)) return `<c r="${ref}" s="${estiloDe(formato, estilos)}"/>`;
  if(formato === "numero" || formato === "moneda" || formato === "anios" || formato === "centro"){
    const n = numeroDe(valor);
    if(n !== null) return `<c r="${ref}" s="${estiloDe(formato, estilos)}"><v>${n}</v></c>`;
    return celdaTexto(ref, valor, estilos.texto);
  }
  if(formato === "fecha"){
    const n = fechaSerial(valor);
    if(n !== null) return `<c r="${ref}" s="${estilos.fecha}"><v>${n}</v></c>`;
    return celdaTexto(ref, valor, estilos.texto);
  }
  return celdaTexto(ref, valor, estilos.texto);
}

export function celdaTexto(ref, valor, estilo){
  if(vacio(valor)) return `<c r="${ref}" s="${estilo}"/>`;
  return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${textoXml(valor)}</t></is></c>`;
}

function estiloDe(formato, estilos){
  return ({ centro: estilos.centro, numero: estilos.numero, moneda: estilos.moneda, anios: estilos.anios, fecha: estilos.fecha })[formato] ?? estilos.texto;
}

// ---------------------------------------------------------------------------
// Nombres de las Tablas y de sus columnas
// ---------------------------------------------------------------------------

// Nombre de Tabla válido en Excel y único (sin distinguir mayúsculas): letras
// sin tildes, números y «_», empieza con «tbl_» (así nunca parece una celda).
export function nombreTabla(tipo, usados){
  const base = "tbl_" + (String(tipo || "Sin tipo").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "Activos");
  let n = base.slice(0, 200), k = 2;
  while(usados.has(n.toLowerCase())) n = `${base.slice(0, 196)}_${k++}`;
  usados.add(n.toLowerCase());
  return n;
}

// Encabezados únicos dentro de una Tabla (Excel lo exige).
export function encabezadosUnicos(etiquetas){
  const usados = new Set();
  return etiquetas.map(e=>{
    const limpio = String(e ?? "").replace(/\s+/g, " ").trim() || "Columna";
    let n = limpio, k = 2;
    while(usados.has(n.toLowerCase())) n = `${limpio} (${k++})`;
    usados.add(n.toLowerCase());
    return n;
  });
}

// ---------------------------------------------------------------------------
// Anchos de columna
// ---------------------------------------------------------------------------

export function textoParaAncho(valor, formato){
  if(vacio(valor)) return "";
  if(formato === "fecha") return fechaSerial(valor) !== null ? "00/00/0000" : String(valor);
  if(formato === "moneda"){ const n = numeroDe(valor); return n !== null ? "$" + n.toFixed(2) + "000" : String(valor); }
  if(formato === "anios"){ const n = numeroDe(valor); return n !== null ? `${n} años` : String(valor); }
  return String(valor);
}

// Ancho en caracteres: el texto más largo (el encabezado puede ir en dos
// renglones), entre 6 y 48.
export function anchoColumna(encabezado, textos){
  const palabras = String(encabezado || "").split(/\s+/);
  const largoEnc = Math.max(Math.ceil(String(encabezado || "").length / 2), ...palabras.map(p=>p.length), 3);
  const largoDatos = Math.max(0, ...textos.map(t=>String(t).length));
  return Math.min(48, Math.max(6, Math.ceil(Math.max(largoEnc, largoDatos) * 1.1) + 2));
}

// ---------------------------------------------------------------------------
// Estilos (styles.xml)
// ---------------------------------------------------------------------------

const ELEMENTO = { numFmts: "numFmt", fonts: "font", fills: "fill", borders: "border", cellXfs: "xf" };

function agregarALista(xml, etiqueta, items){
  const re = new RegExp(`<${etiqueta}(\\s[^>]*)?>([\\s\\S]*?)</${etiqueta}>`);
  const m = re.exec(xml);
  if(!m) throw new Error(`La plantilla no tiene <${etiqueta}> en styles.xml.`);
  const atributos = m[1] || "";
  const cuenta = (/\bcount="(\d+)"/.exec(atributos) || [])[1];
  const actuales = cuenta !== undefined ? Number(cuenta) : (m[2].match(new RegExp(`<${ELEMENTO[etiqueta]}\\b`, "g")) || []).length;
  const nuevosAtributos = /\bcount="/.test(atributos) ? atributos.replace(/\bcount="\d+"/, `count="${actuales + items.length}"`) : `${atributos} count="${actuales + items.length}"`;
  // Con una función: un «$» del contenido no se toma como patrón de reemplazo.
  return { xml: xml.replace(re, ()=>`<${etiqueta}${nuevosAtributos}>${m[2]}${items.join("")}</${etiqueta}>`), primero: actuales };
}

const FORMATOS = {
  fecha: "dd/mm/yyyy",
  moneda: '"$"#,##0.00',
  anios: '[=1]0" año";0" años"',
};

// Agrega a styles.xml lo que usan los bloques: los formatos de fecha, moneda y
// años, las fuentes, un borde fino, un relleno por color y los estilos de
// celda. Devuelve el XML y los índices de cada estilo.
export function agregarEstilos(stylesXml, colores){
  let xml = stylesXml;
  // Formatos de número (ids desde 164, como pide Excel para los propios).
  const ids = [...xml.matchAll(/<numFmt\b[^>]*\bnumFmtId="(\d+)"/g)].map(m=>Number(m[1]));
  let siguiente = Math.max(163, ...ids) + 1;
  const numFmt = {};
  const nuevosFmt = Object.entries(FORMATOS).map(([k, codigo])=>{ numFmt[k] = siguiente++; return `<numFmt numFmtId="${numFmt[k]}" formatCode="${textoXml(codigo)}"/>`; });
  if(/<numFmts\b/.test(xml)) xml = agregarALista(xml, "numFmts", nuevosFmt).xml;
  else xml = xml.replace(/<fonts\b/, ()=>`<numFmts count="${nuevosFmt.length}">${nuevosFmt.join("")}</numFmts><fonts`);

  const fuente = ({ b = false, i = false, sz, color })=>`<font>${b ? "<b/>" : ""}${i ? "<i/>" : ""}<sz val="${sz}"/><color rgb="${color}"/><name val="Helvetica"/><family val="2"/></font>`;
  const f = agregarALista(xml, "fonts", [
    fuente({ sz: 10, color: TEXTO_OSCURO }),               // 0 datos
    fuente({ i: true, sz: 9, color: "FF5B6575" }),         // 1 la línea de lo exportado
    fuente({ b: true, sz: 11, color: TEXTO_CLARO }),       // 2 barra, texto claro
    fuente({ b: true, sz: 11, color: TEXTO_OSCURO }),      // 3 barra, texto oscuro
    fuente({ b: true, sz: 10, color: TEXTO_CLARO }),       // 4 encabezado, texto claro
    fuente({ b: true, sz: 10, color: TEXTO_OSCURO }),      // 5 encabezado, texto oscuro
  ]);
  xml = f.xml;
  const F = i=>f.primero + i;

  const lado = l=>`<${l} style="thin"><color rgb="${BORDE_DATOS}"/></${l}>`;
  const b = agregarALista(xml, "borders", [`<border>${lado("left")}${lado("right")}${lado("top")}${lado("bottom")}<diagonal/></border>`]);
  xml = b.xml;
  const BORDE = b.primero;

  const lista = [...new Set(colores)];
  const r = agregarALista(xml, "fills", lista.map(c=>`<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`));
  xml = r.xml;
  const relleno = new Map(lista.map((c, i)=>[c, r.primero + i]));

  const xf = ({ fmt = 0, font, fill = 0, border = 0, h = null, wrap = false, indent = 0 })=>
    `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">`
    + `<alignment${h ? ` horizontal="${h}"` : ""} vertical="center"${wrap ? ` wrapText="1"` : ""}${indent ? ` indent="${indent}"` : ""}/></xf>`;
  const fijos = [
    xf({ font: F(1), h: "left" }),                                       // sub
    xf({ font: F(0), border: BORDE, h: "left" }),                        // texto
    xf({ font: F(0), border: BORDE, h: "center" }),                      // centro
    xf({ font: F(0), border: BORDE, h: "right" }),                       // numero
    xf({ fmt: numFmt.fecha, font: F(0), border: BORDE, h: "center" }),   // fecha
    xf({ fmt: numFmt.moneda, font: F(0), border: BORDE, h: "right" }),   // moneda
    xf({ fmt: numFmt.anios, font: F(0), border: BORDE, h: "right" }),    // anios
  ];
  const porColor = lista.flatMap(c=>{
    const claro = colorTextoSobre(c) === TEXTO_CLARO;
    return [
      xf({ font: F(claro ? 2 : 3), fill: relleno.get(c), h: "left", indent: 1 }),                   // barra
      xf({ font: F(claro ? 4 : 5), fill: relleno.get(c), border: BORDE, h: "center", wrap: true }), // encabezado
    ];
  });
  const x = agregarALista(xml, "cellXfs", [...fijos, ...porColor]);
  xml = x.xml;
  const base = x.primero;
  const estilos = {
    sub: base, texto: base + 1, centro: base + 2, numero: base + 3, fecha: base + 4, moneda: base + 5, anios: base + 6,
    barra: new Map(lista.map((c, i)=>[c, base + fijos.length + 2 * i])),
    encabezado: new Map(lista.map((c, i)=>[c, base + fijos.length + 2 * i + 1])),
  };
  return { xml, estilos };
}

// ---------------------------------------------------------------------------
// La hoja de los activos
// ---------------------------------------------------------------------------

// bloques: [{ titulo, color (ARGB), nombreTabla, columnas: [{ etiqueta, formato }],
//             filas: [[valor, …], …] }]  (la primera columna, «No.», ya incluida)
// Devuelve las filas XML de los bloques, las combinaciones (barras), las
// Tablas (nombre, ref y encabezados) y los anchos por columna.
export function armarBloques(bloques, estilos, { filaInicio = FILA_PRIMER_BLOQUE } = {}){
  let fila = filaInicio;
  const filas = [], merges = [], tablas = [], anchos = [];
  const medir = (i, encabezado, textos)=>{ anchos[i] = Math.max(anchos[i] || 0, anchoColumna(encabezado, textos)); };
  bloques.forEach((b, nb)=>{
    const n = b.columnas.length;
    const ultima = letraColumna(n);
    const encabezados = encabezadosUnicos(b.columnas.map(c=>c.etiqueta));
    // Barra con el título del tipo (combinada a lo ancho del bloque).
    filas.push(`<row r="${fila}" spans="1:${n}" ht="22" customHeight="1">${celdaTexto(`A${fila}`, b.titulo, estilos.barra.get(b.color))}${Array.from({ length: n - 1 }, (_, i)=>`<c r="${letraColumna(i + 2)}${fila}" s="${estilos.barra.get(b.color)}"/>`).join("")}</row>`);
    if(n > 1) merges.push(`A${fila}:${ultima}${fila}`);
    fila++;
    const filaEnc = fila;
    filas.push(`<row r="${fila}" spans="1:${n}" ht="30" customHeight="1">${encabezados.map((e, i)=>celdaTexto(`${letraColumna(i + 1)}${fila}`, e, estilos.encabezado.get(b.color))).join("")}</row>`);
    fila++;
    b.filas.forEach(valores=>{
      filas.push(`<row r="${fila}" spans="1:${n}" ht="18" customHeight="1">${b.columnas.map((c, i)=>celdaXml(`${letraColumna(i + 1)}${fila}`, valores[i], c.formato, estilos)).join("")}</row>`);
      fila++;
    });
    b.columnas.forEach((c, i)=>medir(i, encabezados[i], b.filas.map(v=>textoParaAncho(v[i], c.formato))));
    tablas.push({ nombre: b.nombreTabla, ref: `A${filaEnc}:${ultima}${fila - 1}`, encabezados });
    if(nb < bloques.length - 1) fila++; // un renglón libre entre bloques
  });
  return { filas, merges, tablas, anchos, ultimaFila: fila - 1 };
}

// <cols> con un ancho por columna (rangos ordenados y sin encimarse).
export function xmlColumnas(anchos){
  return `<cols>${anchos.map((w, i)=>`<col min="${i + 1}" max="${i + 1}" width="${Number(w).toFixed(2)}" customWidth="1"/>`).join("")}</cols>`;
}

// Una Tabla de Excel sin estilo propio (los colores van en las celdas), con su filtro.
export function xmlTabla({ id, nombre, ref, encabezados }){
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
    + `<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${id}" name="${nombre}" displayName="${nombre}" ref="${ref}" totalsRowShown="0">`
    + `<autoFilter ref="${ref}"/>`
    + `<tableColumns count="${encabezados.length}">${encabezados.map((e, i)=>`<tableColumn id="${i + 1}" name="${textoXml(e)}"/>`).join("")}</tableColumns>`
    + `<tableStyleInfo showFirstColumn="0" showLastColumn="0" showRowStripes="0" showColumnStripes="0"/>`
    + `</table>`;
}

// El logo de la plantilla va anclado a dos celdas: si cambia el ancho de esas
// columnas, se deforma. Se pasa a un ancla de una celda con su tamaño fijo
// (el de la imagen, en la misma plantilla). El resto del dibujo no cambia.
export function logoConTamanoFijo(drawingXml){
  return drawingXml.replace(/<xdr:twoCellAnchor(\s[^>]*)?>\s*(<xdr:from>[\s\S]*?<\/xdr:from>)\s*<xdr:to>[\s\S]*?<\/xdr:to>([\s\S]*?)<\/xdr:twoCellAnchor>/g, (todo, _attr, desde, resto)=>{
    const ext = /<a:ext\s+cx="(\d+)"\s+cy="(\d+)"\s*\/>/.exec(resto);
    if(!ext || !/<xdr:pic>/.test(resto)) return todo;
    return `<xdr:oneCellAnchor>${desde}<xdr:ext cx="${ext[1]}" cy="${ext[2]}"/>${resto}</xdr:oneCellAnchor>`;
  });
}

// Ancho aproximado de una columna en píxeles (Excel: caracteres × 7 + 5).
export function pixelesColumna(ancho){ return Math.round(Number(ancho) * 7 + 5); }

// Primera columna (1…) que empieza después del logo, para que el título no lo tape.
export function columnaDespuesDelLogo(anchos, pixelesLogo){
  let x = 0;
  for(let i = 0; i < anchos.length; i++){
    if(x >= pixelesLogo) return i + 1;
    x += pixelesColumna(anchos[i]);
  }
  return anchos.length + 1;
}
