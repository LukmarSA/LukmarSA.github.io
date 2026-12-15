// Pruebas unitarias de nucleo/formulario-activo.js (modal «Nuevo activo» /
// «Editar»): campos según el tipo, qué se guarda y el orden/búsqueda de tipos.
// v10: también nucleo/campos-personalizados.js (campos configurables) y
// nucleo/svg-seguro.js (íconos limpios).
// Uso: cd tests && node activo-unit.mjs
import { CLAVE_GUARDADO, camposParaGuardar, camposVisibles, filtrarYOrdenar, normalizarBusqueda, ordenSiguiente } from "../assets/js/inventario-tecnologico/nucleo/formulario-activo.js";

let pruebas = 0, fallos = 0;
function ok(cond, msg){ pruebas++; if(cond) console.log("OK:", msg); else { fallos++; console.log("FALLO:", msg); } }
const lista = s=>[...s].sort().join(",");

// Mismas listas que nucleo/opciones-configurables.js
const BLOQ = ["serie","so","ram_gb","disco_gb","procesador","mac_wifi","mac_ethernet"];
const EXTRA = ["color","longitud_m"];

ok(lista(camposVisibles({ tipo:"Laptop", pertinentes: BLOQ, bloqueables: BLOQ, extras: EXTRA })) === "disco_gb,mac_ethernet,mac_wifi,procesador,ram_gb,serie,so", "Laptop: todos los de cómputo, sin extras ni celular");
ok(lista(camposVisibles({ tipo:"Antena", pertinentes: ["serie","mac_ethernet"], bloqueables: BLOQ, extras: EXTRA })) === "mac_ethernet,serie", "Antena: solo serie y MAC Ethernet");
ok(lista(camposVisibles({ tipo:"Cable", pertinentes: ["color","longitud_m"], bloqueables: BLOQ, extras: EXTRA })) === "color,longitud_m", "Cable: solo color y longitud");
ok(lista(camposVisibles({ tipo:"Celular", pertinentes: ["serie"], bloqueables: BLOQ, extras: EXTRA })) === "celular,serie", "Celular: agrega el bloque de celular");
ok(camposVisibles({ tipo:"X", pertinentes: ["inventado"], bloqueables: BLOQ, extras: EXTRA }).size === 0, "un campo pertinente desconocido no aparece");
ok(camposVisibles().size === 0, "sin parámetros no revienta");

const valores = { tipo:"Antena", propiedad:"lukmar", marca:"Cambium", modelo:"F300", nombre_dispositivo:"", proveedor:"", fecha_adquisicion:"", valor_compra:"", vida_util_anios:"3",
  serie:"SN-1", sistema_operativo:"Linux", ram_gb:"8", disco_gb:"", procesador:"", mac_wifi:"", mac_ethernet:"AA:BB", color:"rojo", longitud_m:"2", gmail:"x@gmail.com", password:"123" };
const COMUNES = ["tipo","propiedad","marca","modelo","nombre_dispositivo","proveedor","fecha_adquisicion","valor_compra","vida_util_anios"];
const g = camposParaGuardar(valores, new Set(["serie","mac_ethernet"]), { comunes: COMUNES });
ok(g.serie === "SN-1" && g.mac_ethernet === "AA:BB", "guarda los campos visibles del tipo");
ok(!("sistema_operativo" in g) && !("ram_gb" in g) && !("color" in g) && !("longitud_m" in g), "no envía los campos que el tipo oculta");
ok(!("gmail" in g) && !("password" in g), "sin el bloque de celular no envía gmail ni password");
ok(COMUNES.every(k=>k in g), "los comunes van siempre");
const gc = camposParaGuardar(valores, new Set(["celular"]), { comunes: COMUNES });
ok(gc.gmail === "x@gmail.com" && gc.password === "123", "con el bloque de celular envía gmail y password");
ok(Object.keys(CLAVE_GUARDADO).length === BLOQ.length + EXTRA.length && BLOQ.concat(EXTRA).every(c=>c in CLAVE_GUARDADO), "hay clave de guardado para cada campo opcional");
ok(CLAVE_GUARDADO.so === "sistema_operativo", "«so» se guarda como sistema_operativo");

ok(normalizarBusqueda("  Cámara IP ") === "camara ip", "normaliza tildes, mayúsculas y espacios");
ok(normalizarBusqueda(null) === "" && normalizarBusqueda(undefined) === "", "null/undefined → vacío");
ok(normalizarBusqueda("ÑANDÚ") === "nandu", "la ñ se busca como n");

const tipos = ["Switch 16 puertos","Laptop","Cámara IP","Antena","Cable","Switch 8 puertos","Celular","monitor"].map(e=>({ valor:e, etiqueta:e }));
ok(filtrarYOrdenar(tipos).map(o=>o.etiqueta).join("|") === "Antena|Cable|Cámara IP|Celular|Laptop|monitor|Switch 8 puertos|Switch 16 puertos", "A–Z: sin distinguir tildes ni mayúsculas, números en orden natural");
ok(filtrarYOrdenar(tipos, { orden:"desc" }).map(o=>o.etiqueta).join("|") === "Switch 16 puertos|Switch 8 puertos|monitor|Laptop|Celular|Cámara IP|Cable|Antena", "Z–A: exactamente al revés");
ok(filtrarYOrdenar(tipos, { texto:"CAM" }).map(o=>o.etiqueta).join("|") === "Cámara IP", "buscar «CAM» encuentra «Cámara IP»");
ok(filtrarYOrdenar(tipos, { texto:"switch" }).length === 2, "buscar «switch» encuentra los dos");
ok(filtrarYOrdenar(tipos, { texto:"zzz" }).length === 0, "sin coincidencias → lista vacía");
ok(filtrarYOrdenar(tipos).length === tipos.length && tipos[0].etiqueta === "Switch 16 puertos", "no modifica la lista original");
ok(ordenSiguiente("asc") === "desc" && ordenSiguiente("desc") === "asc" && ordenSiguiente(undefined) === "desc", "alterna el orden");

// ---------------------------------------------------------------------------
// v10: campos configurables (nucleo/campos-personalizados.js)
// ---------------------------------------------------------------------------
const C = await import("../assets/js/inventario-tecnologico/nucleo/campos-personalizados.js");
const S = await import("../assets/js/inventario-tecnologico/nucleo/svg-seguro.js");

ok(C.CAMPOS_FIJOS.length === 9 && C.CAMPOS_FIJOS.every(c=>c.fijo && c.columna), "9 campos fijos, cada uno con su columna");
ok(C.CAMPOS_BLOQUEABLES.join() === BLOQ.join() && C.CAMPOS_EXTRA.join() === EXTRA.join(), "los 7 de cómputo y los 2 extra son los de siempre");
ok(C.CAMPOS_FIJOS.find(c=>c.clave === "so").columna === "sistema_operativo", "«so» vive en la columna sistema_operativo");
ok(Object.values(C.CLAVE_CAMPO_POR_COLUMNA).every(k=>C.CAMPOS_FIJOS.some(c=>c.clave === k)), "cada columna de la tabla apunta a un campo fijo");

const sin012 = C.definicionesDeCampos([], { hay012: false });
ok(sin012.length === 9 && sin012.map(d=>d.clave).join() === "serie,so,ram_gb,disco_gb,procesador,mac_wifi,mac_ethernet,color,longitud_m", "sin la 012: los 9 de siempre, en su orden");
const filas = [
  ...C.CAMPOS_FIJOS.map(c=>({ ...c, etiqueta: c.clave === "serie" ? "Número de serie" : c.etiqueta })),
  { id: 20, clave: "imei", etiqueta: "IMEI", tipo_dato: "texto", fijo: false, unico: true, en_acta: true, orden: 15, activo: true },
  { id: 21, clave: "capacidad", etiqueta: "Capacidad", tipo_dato: "numero", unidad: "VA", fijo: false, orden: 95, activo: true },
  { id: 22, clave: "operadora", etiqueta: "Operadora", tipo_dato: "lista", opciones: [{ valor: "claro", etiqueta: "Claro" }, { valor: "cnt", etiqueta: "CNT", activo: false }], fijo: false, orden: 96, activo: true },
  { id: 23, clave: "garantia", etiqueta: "Garantía hasta", tipo_dato: "fecha", fijo: false, orden: 97, activo: true },
  { id: 24, clave: "propio", etiqueta: "¿Propio?", tipo_dato: "si_no", fijo: false, orden: 98, activo: true },
  { id: 25, clave: "viejo", etiqueta: "Viejo", tipo_dato: "texto", fijo: false, orden: 99, activo: false },
  { id: 26, clave: "Mal Formada", etiqueta: "X", tipo_dato: "texto", orden: 1 },
];
const defs = C.definicionesDeCampos(filas, { hay012: true });
ok(defs.length === 15 && !defs.some(d=>d.clave === "Mal Formada"), "con la 012: las filas válidas (una clave mal formada se ignora)");
ok(defs.map(d=>d.clave).slice(0, 3).join() === "serie,imei,so", "un solo orden: IMEI (15) queda entre la serie (10) y el SO (20)");
ok(defs.find(d=>d.clave === "serie").etiqueta === "Número de serie", "la etiqueta de un fijo se puede cambiar");
ok(C.definicionesDeCampos([filas[9]], { hay012: true }).length === 10, "si a la tabla le faltan fijos, se completan con los de fábrica");
const op = defs.find(d=>d.clave === "operadora");
ok(op.opciones.length === 2 && op.opciones[0].activo === true && op.opciones[1].activo === false, "las opciones de una lista se normalizan (activo por defecto)");

const celular = { nombre: "Celular", campos_pertinentes: ["serie", "imei", "operadora", "viejo"], campos_obligatorios: ["imei", "capacidad"] };
ok(C.camposDelTipo(defs, celular).map(d=>d.clave).join() === "serie,imei,operadora", "el tipo ve solo sus campos activos, en el orden global (el desactivado no)");
ok(C.camposDelTipo(defs, null).map(d=>d.clave).join() === "serie,so,ram_gb,disco_gb,procesador,mac_wifi,mac_ethernet", "un activo sin tipo configurado ve los 7 de cómputo");
ok([...C.obligatoriosDelTipo(celular)].join() === "imei", "obligatorio solo si el tipo también usa el campo");
ok(C.obligatoriosDelTipo(null).size === 0 && C.obligatoriosDelTipo({ campos_pertinentes: ["serie"] }).size === 0, "sin campos_obligatorios: ninguno");

const imei = defs.find(d=>d.clave === "imei"), cap = defs.find(d=>d.clave === "capacidad"), gar = defs.find(d=>d.clave === "garantia"), prop = defs.find(d=>d.clave === "propio");
const ram = defs.find(d=>d.clave === "ram_gb");
const a1 = { id: 1, tipo: "Celular", serie: "SN-1", ram_gb: 8, personalizados: { imei: "35-111", capacidad: 1500, operadora: "cnt", propio: false } };
ok(C.valorCrudo(a1, ram) === 8 && C.valorCrudo(a1, imei) === "35-111" && C.valorCrudo({}, imei) === null, "el valor sale de la columna (fijos) o de personalizados (nuevos)");
ok(C.normalizarValor(imei, "  35 - 111  ").valor === "35 - 111", "texto: sin espacios de más");
ok(C.normalizarValor(imei, "").valor === null && C.normalizarValor(imei, "   ").valor === null && C.normalizarValor(imei, null).valor === null, "vacío → null");
ok(C.normalizarValor(imei, "x".repeat(501)).ok === false, "texto: hasta 500 caracteres");
ok(C.normalizarValor(cap, "1,5").valor === 1.5 && C.normalizarValor(cap, "1.234,5").valor === 1234.5 && C.normalizarValor(cap, "1,234.5").valor === 1234.5 && C.normalizarValor(cap, " 2000 ").valor === 2000, "número: acepta coma o punto decimal y separador de miles");
ok(C.normalizarValor(cap, "mucho").ok === false && C.normalizarValor(cap, "1,2,3x").ok === false, "número: rechaza lo que no es número");
ok(C.normalizarValor(gar, "2027-01-31").valor === "2027-01-31" && C.normalizarValor(gar, "2027-02-30").ok === false && C.normalizarValor(gar, "31/01/2027").ok === false, "fecha: AAAA-MM-DD y que exista");
ok(C.normalizarValor(prop, "si").valor === true && C.normalizarValor(prop, "Sí").valor === true && C.normalizarValor(prop, "no").valor === false && C.normalizarValor(prop, "tal vez").ok === false, "sí/no");
ok(C.normalizarValor(op, "claro").valor === "claro" && C.normalizarValor(op, "movistar").ok === false, "lista: solo sus opciones");
ok(C.normalizarValor(op, "cnt").ok === false && C.normalizarValor(op, "cnt", { valorActual: "cnt" }).ok === true, "lista: una opción desactivada solo si ya era el valor del activo");
ok(C.textoValor(cap, 1500) === "1500 VA" && C.textoValor(ram, 16) === "16 GB" && C.textoValor(op, "cnt") === "CNT" && C.textoValor(prop, false) === "No" && C.textoValor(imei, null) === "", "texto para mostrar (unidad, etiqueta de la opción, Sí/No, vacío)");
ok(C.etiquetaConUnidad(cap) === "Capacidad (VA)" && C.etiquetaConUnidad(imei) === "IMEI", "etiqueta con la unidad");
ok(C.valorParaOrdenar(cap, 900) === 900 && C.valorParaOrdenar(cap, null) === 0 && C.valorParaOrdenar(gar, "2027-01-31") === "2027-01-31", "ordenar: números como números, fechas ISO");
ok(C.valorParaExcel(cap, 1500) === 1500 && C.valorParaExcel(op, "cnt") === "CNT" && C.valorParaExcel(prop, true) === "Sí" && C.valorParaExcel(imei, null) === "", "Excel: número como número, lista y sí/no con su texto");

const activos = [a1, { id: 2, serie: "sn-1 ", personalizados: { imei: " 35-111", capacidad: 1500.0 } }, { id: 3, personalizados: { imei: "35-222" } }];
ok(C.buscarRepetido(imei, "35-111", activos, 1)?.id === 2, "único: encuentra otro activo con el mismo valor (sin espacios ni mayúsculas)");
ok(C.buscarRepetido(imei, "35-111", [a1], 1) === null && C.buscarRepetido(imei, "", activos, null) === null, "único: el propio activo y los vacíos no cuentan");
ok(C.buscarRepetido(cap, "1500.00", activos, 3)?.id === 1, "único en números: 1500 y 1500.00 son lo mismo");
ok(C.buscarRepetido(defs.find(d=>d.clave === "serie"), "SN-1", activos, 1)?.id === 2, "único también en un fijo (la serie, en su columna)");
ok(C.repetidosActuales(imei, activos).length === 1 && C.repetidosActuales(gar, activos).length === 0, "repetidos que ya hay (antes de marcar «único»)");

const visibles = C.camposDelTipo(defs, { campos_pertinentes: ["serie", "imei", "capacidad"] });
const parche = C.parchePersonalizados(visibles, { serie: "X", imei: "35-9", capacidad: null });
ok(JSON.stringify(parche) === '{"imei":"35-9","capacidad":null}', "a personalizados van solo los campos nuevos que se ven (el vaciado, como null)");
ok(JSON.stringify(C.personalizadosIniciales(parche)) === '{"imei":"35-9"}', "al crear: solo los que tienen valor");
ok(C.partesActa(defs, a1, celular).join(" | ") === "IMEI: 35-111", "acta: los campos «en el acta» que usa el tipo (sin repetir la serie)");
ok(C.partesActa(defs, { ...a1, personalizados: {} }, celular).length === 0, "acta: sin valor, no sale");

ok(C.claveDesdeEtiqueta("Número de línea", defs) === "numero_de_linea", "clave desde la etiqueta: sin tildes, en minúsculas y con _");
ok(C.claveDesdeEtiqueta("IMEI", defs) === "imei_2" && C.claveDesdeEtiqueta("Serie", defs) === "serie_2", "clave: no choca con otra ni con un fijo");
ok(C.claveDesdeEtiqueta("Estado", []) === "estado_2" && C.claveDesdeEtiqueta("Celular", []) === "celular_2", "clave: no usa nombres reservados");
ok(C.claveDesdeEtiqueta("2 puertos", []) === "c_2_puertos" && C.claveDesdeEtiqueta("¿?", []) === "campo", "clave: empieza con letra; sin letras, «campo»");
ok(C.FORMATO_CLAVE.test(C.claveDesdeEtiqueta("x".repeat(80), [])), "clave: hasta 40 caracteres");
ok(C.valorDeOpcion("Claro Móvil", [{ valor: "claro_movil" }]) === "claro_movil_2", "valor de una opción: sin chocar");

let v = C.validarDefinicion({ etiqueta: "imei ", tipo_dato: "texto" }, defs);
ok(!v.ok && /Ya hay un campo/.test(v.errores[0]), "validar: etiqueta repetida (sin mayúsculas ni espacios)");
ok(C.validarDefinicion({ etiqueta: "IMEI", tipo_dato: "texto" }, defs, { claveActual: "imei" }).ok, "validar: al editar, su propia etiqueta vale");
ok(!C.validarDefinicion({ etiqueta: "", tipo_dato: "texto" }, defs).ok && !C.validarDefinicion({ etiqueta: "X", tipo_dato: "raro" }, defs).ok, "validar: etiqueta vacía o tipo de dato desconocido");
ok(!C.validarDefinicion({ etiqueta: "F", tipo_dato: "fecha", unico: true }, defs).ok, "validar: «único» solo en texto o número");
ok(!C.validarDefinicion({ etiqueta: "L", tipo_dato: "lista", opciones: [] }, defs).ok && !C.validarDefinicion({ etiqueta: "L", tipo_dato: "lista", opciones: [{ valor: "a", etiqueta: "A" }, { valor: "b", etiqueta: " a " }] }, defs).ok, "validar: lista sin opciones o con opciones repetidas");
ok(C.validarDefinicion({ etiqueta: "L", tipo_dato: "lista", opciones: [{ valor: "a", etiqueta: "A" }] }, defs).ok, "validar: lista con una opción");

const cambios = C.moverCampo(defs, "imei", "arriba");
ok(cambios.length === 2 && cambios.find(x=>x.clave === "imei").orden === 10 && cambios.find(x=>x.clave === "serie").orden === 15, "mover: intercambia el orden con el vecino");
ok(C.moverCampo(defs, "serie", "arriba").length === 0 && C.moverCampo(defs, "viejo", "abajo").length === 0, "mover: en el borde no hace nada");
const repetidos = [{ clave: "a", etiqueta: "A", orden: 10 }, { clave: "b", etiqueta: "B", orden: 10 }, { clave: "c", etiqueta: "C", orden: 10 }];
const ren = C.moverCampo(repetidos, "c", "arriba");
ok(ren.length >= 2 && ren.find(x=>x.clave === "c").orden === 20 && ren.find(x=>x.clave === "b").orden === 30, "mover: con órdenes repetidos renumera de 10 en 10");
ok(C.siguienteOrden(defs) === 109 && C.siguienteOrden([]) === 10, "orden de un campo nuevo: al final");

// ---------------------------------------------------------------------------
// v10: SVG limpios (nucleo/svg-seguro.js)
// ---------------------------------------------------------------------------
const BI = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" class="bi bi-laptop" viewBox="0 0 16 16"><path d="M13.5 3a.5.5 0 0 1 .5.5V11H2V3.5a.5.5 0 0 1 .5-.5z"/></svg>';
ok(S.limpiarSvg(BI) === BI, "un ícono normal (Bootstrap Icons) queda igual");
ok(S.limpiarSvg('<?xml version="1.0"?><!-- c --><svg viewBox="0 0 1 1"><path d="M0 0"/></svg>') === '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>', "se quitan la declaración XML y los comentarios");
const malo = '<svg viewBox="0 0 16 16" onload="alert(1)"><script>alert(2)</script><foreignObject><div>x</div></foreignObject><a href="javascript:alert(3)"><circle r="2" onclick=\'x()\'/></a><use href="https://mal.com/x.svg#a"/><use href="#b"/><rect style="fill:url(https://mal.com/a)"/><rect fill="url(#g)"/></svg>';
const limpio = S.limpiarSvg(malo);
ok(!/onload|onclick|<script|foreignObject|javascript|mal\.com|<a\b/i.test(limpio), "se quitan scripts, eventos, foreignObject, enlaces y url() hacia afuera: " + limpio);
ok(limpio.includes('<use href="#b"/>') && limpio.includes('url(#g)') && limpio.includes('<circle r="2"/>'), "se conservan las referencias internas y el dibujo");
ok(S.limpiarSvg("no es svg") === "" && S.limpiarSvg("<svg>sin cerrar") === "" && S.limpiarSvg("") === "" && S.limpiarSvg("<svg>" + "x".repeat(20001) + "</svg>") === "", "lo que no es un SVG completo (o es enorme) queda vacío");
ok(S.validarSvg("").ok && S.validarSvg("").svg === "", "validar: vacío = sin ícono");
ok(!S.validarSvg("hola").ok && /empezar con <svg/.test(S.validarSvg("hola").error), "validar: tiene que empezar con <svg");
ok(!S.validarSvg('<svg viewBox="0 0 16 16"></svg>', { exigir16: true }).ok && S.validarSvg(BI, { exigir16: true }).ok, "validar: los tipos de activo piden width=16 height=16");
ok(!S.validarSvg('<svg width="16" height="16"></svg>', { exigirViewBox: true }).ok && S.validarSvg(BI, { exigirViewBox: true }).ok, "validar: los de ubicación piden viewBox");
ok(S.validarSvg(malo).ok && S.validarSvg(malo).limpiado === true, "validar: uno con partes peligrosas se acepta limpio (y lo avisa)");
ok(S.svgConTamano(BI, 15).startsWith('<svg aria-hidden="true" width="15" height="15"') && !S.svgConTamano(BI, 15).includes('width="16"'), "a otro tamaño: cambia width y height de la raíz");
ok(S.svgConTamano('<svg viewBox="0 0 2 2"><rect width="16" height="16"/></svg>', 20).includes('<rect width="16" height="16"/>'), "a otro tamaño: no toca los width/height de adentro");
ok(S.svgConTamano('<svg viewBox="0 0 2 2"><path/></svg>', 15).includes(' fill="currentColor">') && !S.svgConTamano(BI, 15).includes('fill="currentColor" fill='), "a otro tamaño: sin fill en la raíz, rellena con el color del texto (y no duplica un fill que ya está)");
ok(S.svgConTamano('<svg viewBox="0 0 2 2" fill="none"><path/></svg>', 15).includes('fill="none"') && !S.svgConTamano('<svg viewBox="0 0 2 2" fill="none"><path/></svg>', 15).includes("currentColor"), "a otro tamaño: un fill propio se respeta");
// Trucos para que, al sacar una parte, lo de los lados forme otra peligrosa,
// y atributos pegados a una barra o a una comilla (el navegador los lee igual).
const trucos = {
  "evento pegado a una barra": '<svg viewBox="0 0 16 16"><path/onload="alert(1)" d="M0 0"/></svg>',
  "evento pegado a la comilla anterior": '<svg viewBox="0 0 16 16"><path d="M0 0"onload="alert(1)"/></svg>',
  "dos eventos seguidos sin espacio": '<svg viewBox="0 0 16 16"><path onclick="a"onload="b" d="M0 0"/></svg>',
  "script que se rearma al sacar otro": '<svg viewBox="0 0 16 16"><scr<script></script>ipt>alert(1)</scr<script></script>ipt><path d="M0 0"/></svg>',
  "javascript: que se rearma": '<svg viewBox="0 0 16 16"><use href="#a" style="x:javajavascript:script:1"/></svg>',
  "enlace externo pegado a uno interno": '<svg viewBox="0 0 16 16"><use href="#a"xlink:href="https://x.y/z.svg#a"/></svg>',
  "animaciones (set/animate)": '<svg viewBox="0 0 16 16"><set attributeName="onclick" to="alert(1)"/><animate onbegin="alert(1)" attributeName="x" dur="1s"/><path d="M0 0"/></svg>',
  "evento en mayúsculas y sin comillas": '<svg viewBox="0 0 16 16"><path ONLOAD=alert(1) d="M0 0"/></svg>',
};
for(const [nombre, svg] of Object.entries(trucos)){
  const r = S.limpiarSvg(svg);
  ok(r.startsWith("<svg") && !/[\s/"']on[a-z]+\s*=|<script|javascript:|https:|<set\b|<animate\b/i.test(r), `truco neutralizado (${nombre}): ${r}`);
}
ok(S.limpiarSvg('<svg viewBox="0 0 16 16"><path o onload="" nload="alert(1)" d="M0 0"/></svg>').includes(' o nload='), "al sacar un evento no se juntan las palabras de los lados");
ok(S.limpiarSvg('<svg viewBox="0 0 16 16"><path d=\'x>\'onload=alert(1)>t</path></svg>').startsWith('<svg viewBox="0 0 16 16"><path d x>'), "un «>» dentro de una comilla no deja un atributo sin revisar");

// ---------------------------------------------------------------------------
// v22: la empresa del custodio (nucleo/empresa-custodio.js)
// ---------------------------------------------------------------------------
const EC = await import("../assets/js/inventario-tecnologico/nucleo/empresa-custodio.js");
ok(EC.EMPRESAS_CUSTODIO.join("|") === "Lukmar|EQ Soluciones|Provexpo", "las tres empresas de la regla de la base, en su orden");
ok(EC.normalizarEmpresa("  EQ Soluciones ") === "EQ Soluciones" && EC.normalizarEmpresa("") === null && EC.normalizarEmpresa("   ") === null && EC.normalizarEmpresa(null) === null && EC.normalizarEmpresa(undefined) === null, "normalizar: sin espacios a los lados; vacía = null");
ok(EC.empresaValida("Lukmar") && EC.empresaValida(" Provexpo ") && EC.empresaValida("") && EC.empresaValida(null) && !EC.empresaValida("Otra") && !EC.empresaValida("lukmar"), "válidas: las de la regla (tal cual) o ninguna");
ok(EC.opcionesEmpresa(null).join("|") === "Lukmar|EQ Soluciones|Provexpo" && EC.opcionesEmpresa("Provexpo").length === 3, "las opciones del formulario son las de la regla");
ok(EC.opcionesEmpresa("Vieja S.A.").join("|") === "Lukmar|EQ Soluciones|Provexpo|Vieja S.A.", "una empresa que ya no está en la regla se ofrece igual, para no borrarla al guardar");
ok(EC.empresaDelActivo({ custodio: { empresa_custodio: " Lukmar " } }) === "Lukmar" && EC.empresaDelActivo({ custodio: null }) === null && EC.empresaDelActivo({ custodio: { empresa_custodio: "" } }) === null, "la empresa del custodio vigente (o null)");
ok(EC.claveEmpresaCustodio({ custodio: null }) === EC.SIN_EMPRESA && EC.claveEmpresaCustodio({ custodio: { empresa_custodio: "Provexpo" } }) === "Provexpo", "clave del filtro: la empresa o «sin empresa» (también sin custodio)");
ok(EC.etiquetaClaveEmpresa(EC.SIN_EMPRESA) === "Sin indicar" && EC.etiquetaClaveEmpresa("Lukmar") === "Lukmar", "etiqueta del filtro");
ok(EC.ordenarClavesEmpresa([EC.SIN_EMPRESA, "Provexpo", "Zeta", "Lukmar", "Alfa", "EQ Soluciones", "Lukmar"]).join("|") === `Lukmar|EQ Soluciones|Provexpo|Alfa|Zeta|${EC.SIN_EMPRESA}`, "orden del filtro: las de la regla, las demás por nombre y «Sin indicar» al final (sin repetir)");
ok(EC.cargoYEmpresa("Contadora", "Lukmar") === "Contadora · Lukmar" && EC.cargoYEmpresa(null, "Lukmar") === "Lukmar" && EC.cargoYEmpresa("Contadora", null) === "Contadora" && EC.cargoYEmpresa("", " ") === "", "«Cargo · Empresa» sin separadores de más");
ok(EC.esFuncionSinParametro({ code: "PGRST202", message: "Could not find the function" }) && EC.esFuncionSinParametro({ message: "Could not find the function public.f_cambiar_custodio(p_activo_id, p_empresa_custodio)" }) && !EC.esFuncionSinParametro({ code: "23514" }) && !EC.esFuncionSinParametro(null), "PGRST202 = la base no tiene la 016");
ok(EC.esColumnaEmpresaFaltante({ code: "42703", message: "column historial_custodia.empresa_custodio does not exist" }) && EC.esColumnaEmpresaFaltante({ code: "PGRST204", message: "Could not find the 'empresa_custodio' column" }) && !EC.esColumnaEmpresaFaltante({ code: "PGRST204", message: "Could not find the 'otra' column" }) && !EC.esColumnaEmpresaFaltante({ code: "23514" }), "la columna no existe (42703 / PGRST204)");
ok(/solo Lukmar, EQ Soluciones, Provexpo o sin indicar/.test(EC.textoErrorEmpresa({ code: "23514", message: 'violates check constraint "historial_custodia_empresa_custodio_check"' }) || "") && EC.textoErrorEmpresa({ code: "23514", message: "otra regla" }) === null, "el 23514 de la regla, en palabras");

// ---------------------------------------------------------------------------
// v22: exportar por tipo (nucleo/excel-activos.js)
// ---------------------------------------------------------------------------
const XA = await import("../assets/js/inventario-tecnologico/nucleo/excel-activos.js");
const grupos = XA.agruparPorTipo([{ id: 1, tipo: "Mouse" }, { id: 2, tipo: "Laptop" }, { id: 3, tipo: null }, { id: 4, tipo: "Zeta" }, { id: 5, tipo: "Laptop" }, { id: 6, tipo: "Alfa" }], ["Laptop", "Mouse"]);
ok(JSON.stringify(grupos.map(g=>[g.tipo, g.activos.map(a=>a.id)])) === '[["Laptop",[2,5]],["Mouse",[1]],["Alfa",[6]],["Zeta",[4]],[null,[3]]]', "grupos: en el orden de Configuración, después los que no están ahí (por nombre) y al final sin tipo; dentro, el orden de la lista");
ok(XA.agruparPorTipo([]).length === 0 && XA.agruparPorTipo(null).length === 0, "sin activos, sin grupos");
ok(XA.tituloBloque("Cable USB", 2) === "CABLE USB · 2" && XA.tituloBloque(null, 1) === "SIN TIPO · 1" && XA.tituloBloque("Biométrico", 1) === "BIOMÉTRICO · 1", "título del bloque, en mayúsculas con tildes");
ok(XA.colorArgb("#57697c") === "FF57697C" && XA.colorArgb("abc") === "FFAABBCC" && XA.colorArgb("rojo") === "FF57697C" && XA.colorArgb(null) === "FF57697C" && XA.colorArgb("#12345", "#004DAB") === "FF004DAB", "colores ARGB; lo que no es color, el de por defecto");
ok(XA.colorTextoSobre("FF000000") === XA.TEXTO_CLARO && XA.colorTextoSobre("FF004DAB") === XA.TEXTO_CLARO && XA.colorTextoSobre("FFD4A017") === XA.TEXTO_OSCURO && XA.colorTextoSobre("FFEC741D") === XA.TEXTO_OSCURO && XA.colorTextoSobre("FFFFFFFF") === XA.TEXTO_OSCURO, "texto blanco u oscuro, el que más contraste tenga");
ok(XA.contraste("FFFFFFFF", "FF000000") > 20.9 && Math.abs(XA.contraste("FF777777", "FF777777") - 1) < 1e-9, "contraste como el de WCAG");
ok(XA.letraColumna(1) === "A" && XA.letraColumna(26) === "Z" && XA.letraColumna(27) === "AA" && XA.letraColumna(52) === "AZ" && XA.letraColumna(703) === "AAA", "letras de columna");
ok(XA.fechaSerial("2025-03-01") === 45717 && XA.fechaSerial("2024-01-15") === 45306 && XA.fechaSerial("1900-03-01") === 61 && XA.fechaSerial("2024-02-29") === 45351, "fechas como número de Excel");
ok(XA.fechaSerial("2025-02-30") === null && XA.fechaSerial("15/01/2024") === null && XA.fechaSerial("") === null && XA.fechaSerial(null) === null, "lo que no es una fecha real, null");
ok(XA.textoXml('a<b>&"c') === "a&lt;b&gt;&amp;&quot;c" && XA.textoXml("x\u0001\u0008\u000By") === "xy" && XA.textoXml("tab\tsalto\n") === "tab\tsalto\n", "texto para XML: escapa y quita los caracteres de control (no el tab ni el salto)");
ok(XA.textoXml("a\uD800b") === "ab" && XA.textoXml("emoji 😀") === "emoji 😀" && XA.textoXml("x".repeat(40000)).length === XA.MAX_TEXTO_CELDA && XA.textoXml(null) === "", "sustitutos sueltos fuera, los pares quedan; corta en el máximo de Excel");
const EST = { texto: 1, centro: 2, numero: 3, fecha: 4, moneda: 5, anios: 6 };
ok(XA.celdaXml("B2", "Dell", "texto", EST) === '<c r="B2" s="1" t="inlineStr"><is><t xml:space="preserve">Dell</t></is></c>', "celda de texto en línea");
ok(XA.celdaXml("C2", 16, "numero", EST) === '<c r="C2" s="3"><v>16</v></c>' && XA.celdaXml("C3", "16", "numero", EST) === '<c r="C3" s="3"><v>16</v></c>' && XA.celdaXml("A2", 1, "centro", EST) === '<c r="A2" s="2"><v>1</v></c>', "números como números (también el «No.»)");
ok(XA.celdaXml("D2", "2024-01-15", "fecha", EST) === '<c r="D2" s="4"><v>45306</v></c>' && XA.celdaXml("E2", 850.5, "moneda", EST) === '<c r="E2" s="5"><v>850.5</v></c>' && XA.celdaXml("F2", 3, "anios", EST) === '<c r="F2" s="6"><v>3</v></c>', "fecha, moneda y años con su estilo");
ok(XA.celdaXml("D3", "pronto", "fecha", EST).includes('t="inlineStr"') && XA.celdaXml("C4", "8 GB", "numero", EST).includes(">8 GB<"), "lo que no se lee como fecha o número va como texto (no se pierde)");
ok(XA.celdaXml("G2", null, "texto", EST) === '<c r="G2" s="1"/>' && XA.celdaXml("G3", "  ", "fecha", EST) === '<c r="G3" s="4"/>', "vacías: solo el estilo (con los bordes)");
const usadas = new Set();
ok(XA.nombreTabla("Adaptador de corriente", usadas) === "tbl_Adaptador_de_corriente" && XA.nombreTabla("adaptador de corriente", usadas) === "tbl_adaptador_de_corriente_2" && XA.nombreTabla("Biométrico", usadas) === "tbl_Biometrico" && XA.nombreTabla(null, usadas) === "tbl_Sin_tipo" && XA.nombreTabla("¿?", usadas) === "tbl_Activos", "nombres de Tabla válidos y únicos (sin distinguir mayúsculas)");
ok(XA.encabezadosUnicos(["Serie", "serie", " ", "Serie", "Doble  espacio"]).join("|") === "Serie|serie (2)|Columna|Serie (3)|Doble espacio", "encabezados únicos dentro de la Tabla");
ok(XA.anchoColumna("No.", ["1", "2"]) === 6 && XA.anchoColumna("Modelo", ["Inspiron 15 3000"]) === 20 && XA.anchoColumna("Observación", ["x".repeat(200)]) === 48, "anchos entre 6 y 48 según lo más largo");
ok(XA.textoParaAncho("2024-01-15", "fecha") === "00/00/0000" && XA.textoParaAncho(1299.9, "moneda").startsWith("$1299.90") && XA.textoParaAncho(null, "texto") === "", "texto que se mide para el ancho");
const stylesMin = '<styleSheet xmlns="x"><fonts count="1"><font><sz val="11"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>';
const r = XA.agregarEstilos(stylesMin, ["FF004DAB", "FFD4A017", "FF004DAB"]);
ok(/<numFmts count="3"><numFmt numFmtId="164" formatCode="dd\/mm\/yyyy"\/><numFmt numFmtId="165" formatCode="&quot;\$&quot;#,##0.00"\/>/.test(r.xml) && r.xml.indexOf("<numFmts") < r.xml.indexOf("<fonts"), "formatos propios (desde el 164) antes de las fuentes, con el «$» intacto");
ok(/<fonts count="7">/.test(r.xml) && /<fills count="4">/.test(r.xml) && /<borders count="2">/.test(r.xml) && /<cellXfs count="12">/.test(r.xml), "cuentas al día: 6 fuentes, 2 rellenos (sin repetir colores), 1 borde y 7 + 2×2 estilos");
ok(r.estilos.texto === 2 && r.estilos.fecha === 5 && r.estilos.barra.get("FF004DAB") === 8 && r.estilos.encabezado.get("FFD4A017") === 11, "índices de los estilos nuevos");
const xfs = [...r.xml.matchAll(/<xf\b[^>]*>/g)].map(m=>m[0]);
ok(/numFmtId="164"/.test(xfs[r.estilos.fecha]) && /fillId="2"/.test(xfs[r.estilos.barra.get("FF004DAB")]) && /fillId="3"/.test(xfs[r.estilos.encabezado.get("FFD4A017")]), "el estilo de fecha usa su formato y cada color su relleno");
ok(/<font><b\/><sz val="10"\/><color rgb="FF1F2937"\/>/.test(r.xml), "fuente oscura para los encabezados sobre colores claros");
const conFmt = XA.agregarEstilos('<styleSheet><numFmts count="1"><numFmt numFmtId="170" formatCode="0.0"/></numFmts><fonts count="0"></fonts><fills count="0"></fills><borders count="0"></borders><cellXfs count="0"></cellXfs></styleSheet>', ["FF000000"]);
ok(/<numFmts count="4">/.test(conFmt.xml) && /numFmtId="171" formatCode="dd\/mm\/yyyy"/.test(conFmt.xml), "con formatos propios ya en la plantilla, sigue después del más alto");
const bloques = [
  { titulo: "LAPTOP · 2", color: "FF004DAB", nombreTabla: "tbl_Laptop", columnas: [{ etiqueta: "No.", formato: "centro" }, { etiqueta: "Tag", formato: "texto" }, { etiqueta: "Adquisición", formato: "fecha" }], filas: [[1, "LKM-001", "2024-01-15"], [2, "LKM-006", null]] },
  { titulo: "MOUSE · 1", color: "FF8A6D3B", nombreTabla: "tbl_Mouse", columnas: [{ etiqueta: "No.", formato: "centro" }, { etiqueta: "Tag", formato: "texto" }], filas: [[1, "LKM-009"]] },
];
const est = { ...EST, barra: new Map([["FF004DAB", 10], ["FF8A6D3B", 12]]), encabezado: new Map([["FF004DAB", 11], ["FF8A6D3B", 13]]) };
const a = XA.armarBloques(bloques, est);
ok(JSON.stringify(a.tablas.map(t=>[t.nombre, t.ref])) === '[["tbl_Laptop","A10:C12"],["tbl_Mouse","A15:B16"]]' && a.ultimaFila === 16, "Tablas: del encabezado a la última fila, con un renglón libre entre bloques");
ok(JSON.stringify(a.merges) === '["A9:C9","A14:B14"]', "la barra de cada bloque, combinada a su ancho");
ok(a.filas[0].startsWith('<row r="9"') && a.filas[0].includes('s="10" t="inlineStr"><is><t xml:space="preserve">LAPTOP · 2</t>') && a.filas[0].includes('<c r="C9" s="10"/>'), "la barra con el estilo del color en todas sus celdas");
ok(a.filas[1].includes('<c r="C10" s="11" t="inlineStr"><is><t xml:space="preserve">Adquisición</t>') && a.filas[2].includes('<c r="C11" s="4"><v>45306</v></c>') && a.filas[3].includes('<c r="C12" s="4"/>'), "encabezado con el estilo del color; fecha como número; vacía con estilo");
ok(a.anchos.length === 3 && a.anchos[0] === 6, "un ancho por columna (el más grande de todos los bloques)");
ok(XA.xmlColumnas([6, 12.5]) === '<cols><col min="1" max="1" width="6.00" customWidth="1"/><col min="2" max="2" width="12.50" customWidth="1"/></cols>', "<cols> ordenado, una columna por rango");
const tx = XA.xmlTabla({ id: 3, nombre: "tbl_Laptop", ref: "A10:C12", encabezados: ["No.", "Tag", "A&B"] });
ok(tx.includes('id="3" name="tbl_Laptop" displayName="tbl_Laptop" ref="A10:C12"') && tx.includes('<autoFilter ref="A10:C12"/>') && tx.includes('<tableColumns count="3">') && tx.includes('name="A&amp;B"') && !/tableStyleInfo name=/.test(tx), "Tabla con su filtro, sus columnas escapadas y sin estilo propio");
const dibujo = '<xdr:wsDr><xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>50800</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>1</xdr:rowOff></xdr:from><xdr:to><xdr:col>1</xdr:col></xdr:to><xdr:pic><a:ext cx="2356525" cy="482600"/></xdr:pic><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>';
const d2 = XA.logoConTamanoFijo(dibujo);
ok(d2 === '<xdr:wsDr><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>50800</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>1</xdr:rowOff></xdr:from><xdr:ext cx="2356525" cy="482600"/><xdr:pic><a:ext cx="2356525" cy="482600"/></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>', "el logo pasa a un ancla de una celda con su tamaño (el resto igual)");
ok(XA.logoConTamanoFijo("<xdr:wsDr></xdr:wsDr>") === "<xdr:wsDr></xdr:wsDr>", "sin logo, no cambia nada");
ok(XA.columnaDespuesDelLogo([6, 10, 20, 12], 200) === 4 && XA.columnaDespuesDelLogo([60], 10) === 2 && XA.columnaDespuesDelLogo([6, 6], 1000) === 3, "la primera columna que empieza después del logo");


// ---------------------------------------------------------------------------
// v23: el orden y el ancho de las columnas de la tabla (nucleo/columnas-tabla.js)
// ---------------------------------------------------------------------------
const CT = await import("../assets/js/inventario-tecnologico/nucleo/columnas-tabla.js");
const FAB = ["inventario-tecnologico-tag","tipo","marca","modelo","nombre","estado","custodio","cargo","empresacustodio","fechaentrega","propiedad","serie","so","ram","disco","procesador","macwifi","maceth","fecha","proveedor","valorcompra","valoractual","vidautil","color","longitud","acciones"];
const VIS = new Set(["inventario-tecnologico-tag","tipo","marca","estado","custodio","propiedad","acciones"]);
const TAG = "inventario-tecnologico-tag";
const igual = (a, b)=>JSON.stringify(a) === JSON.stringify(b);

ok(igual(CT.mezclarOrden(FAB, null), FAB) && igual(CT.mezclarOrden(FAB, []), FAB) && igual(CT.mezclarOrden(FAB, "x"), FAB), "sin orden guardado: el de fábrica");
const propio = [TAG, "custodio", "tipo", "marca", "estado", "propiedad"];
const m = CT.mezclarOrden(FAB, propio);
ok(m.length === FAB.length && new Set(m).size === FAB.length && m[m.length - 1] === "acciones", "mezclado: todas las columnas, una vez, y Acciones al final");
ok(igual(CT.ordenVisible(m, VIS), [...propio, "acciones"]), "las visibles quedan en el orden guardado");
ok(m.indexOf("cargo") === m.indexOf("custodio") + 1 && m.indexOf("empresacustodio") === m.indexOf("cargo") + 1 && m.indexOf("fechaentrega") === m.indexOf("empresacustodio") + 1, "una oculta va justo después de la que tiene antes de fábrica (Cargo tras Custodio, esté donde esté)");
ok(m.indexOf("modelo") === m.indexOf("marca") + 1 && m.indexOf("nombre") === m.indexOf("modelo") + 1 && m.indexOf("serie") === m.indexOf("propiedad") + 1, "lo mismo para Modelo, Nombre y Serie");
const sucio = CT.mezclarOrden(FAB, ["vieja", "tipo", "tipo", 3, "", "acciones", TAG, null]);
ok(sucio[0] === "tipo" && igual(CT.ordenVisible(sucio, new Set(["tipo", TAG])), ["tipo", TAG]) && sucio.length === FAB.length && !sucio.includes("vieja") && sucio[sucio.length - 1] === "acciones", "se descartan claves que ya no existen, repetidas, que no son texto y Acciones");
const conCampo = [...FAB.slice(0, -1), "campo:imei", "acciones"];
const mc = CT.mezclarOrden(conCampo, ["longitud", TAG]);
ok(mc[0] === "longitud" && mc[1] === "campo:imei" && mc[mc.length - 1] === "acciones", "una columna nueva (un campo nuevo) va después de la que tiene antes de fábrica");
ok(igual(CT.mezclarOrden(["a", "b"], ["b"]), ["a", "b"]) && igual(CT.mezclarOrden(["a", "b", "c"], ["c", "a"]), ["c", "a", "b"]), "casos chicos: la primera de fábrica que falta va al principio si no tiene anterior");

ok(!CT.esOrdenPropio(FAB, null, VIS) && !CT.esOrdenPropio(FAB, [], VIS), "sin orden guardado no hay orden propio");
ok(!CT.esOrdenPropio(FAB, [TAG, "tipo", "marca", "estado", "custodio", "propiedad"], VIS), "el orden de fábrica guardado no es propio");
ok(CT.esOrdenPropio(FAB, propio, VIS), "Custodio antes de Tipo es un orden propio");
ok(!CT.esOrdenPropio(FAB, [TAG, "tipo", "serie", "marca", "estado", "custodio", "propiedad"], VIS), "solo cuenta el orden de las visibles (una oculta en otro lugar no lo hace propio)");
ok(igual(CT.ordenParaGuardar(FAB, m, VIS), propio) && CT.ordenParaGuardar(FAB, FAB, VIS) === null && CT.ordenParaGuardar(FAB, null, VIS) === null, "se guarda la lista de las visibles (sin Acciones) o null si es la de fábrica");

const mv = CT.moverAntesDe(FAB, "custodio", "tipo");
ok(mv.indexOf("custodio") === mv.indexOf("tipo") - 1 && mv.length === FAB.length, "mover Custodio antes de Tipo");
const alFinal = CT.moverAntesDe(FAB, TAG, null);
ok(alFinal[alFinal.length - 2] === TAG && alFinal[alFinal.length - 1] === "acciones", "null: al final, antes de Acciones");
ok(igual(CT.moverAntesDe(FAB, TAG, "acciones"), alFinal) && igual(CT.moverAntesDe(FAB, TAG, "no-existe"), alFinal), "antes de Acciones o de una que no existe: al final");
ok(igual(CT.moverAntesDe(FAB, "acciones", TAG), FAB) && igual(CT.moverAntesDe(FAB, "tipo", "tipo"), FAB) && igual(CT.moverAntesDe(FAB, "inexistente", "tipo"), FAB), "Acciones no se mueve; antes de sí misma o una que no está: igual");

const ov = o=>CT.ordenVisible(o, VIS).filter(k=>k !== "acciones");
ok(igual(ov(CT.moverEntreVisibles(FAB, VIS, "estado", -1)), [TAG, "tipo", "estado", "marca", "custodio", "propiedad"]), "subir Estado: queda antes de Marca (las ocultas en medio no cuentan)");
ok(igual(ov(CT.moverEntreVisibles(FAB, VIS, "estado", 1)), [TAG, "tipo", "marca", "custodio", "estado", "propiedad"]), "bajar Estado: queda después de Custodio");
ok(igual(ov(CT.moverEntreVisibles(FAB, VIS, "propiedad", 1)), [TAG, "tipo", "marca", "estado", "custodio", "propiedad"]) && igual(CT.moverEntreVisibles(FAB, VIS, TAG, -1), FAB), "la última no baja y la primera no sube");
ok(igual(ov(CT.moverEntreVisibles(FAB, VIS, "custodio", 1)), [TAG, "tipo", "marca", "estado", "propiedad", "custodio"]), "bajar la penúltima la deja última (antes de Acciones)");
ok(igual(CT.moverEntreVisibles(FAB, VIS, "serie", -1), FAB) && igual(CT.moverEntreVisibles(FAB, VIS, "tipo", 0), FAB), "una oculta o sin paso: igual");

const cols3 = [{ key: "a", izq: 0, ancho: 100 }, { key: "b", izq: 100, ancho: 50 }, { key: "c", izq: 150, ancho: 200 }];
ok(CT.destinoArrastre(cols3, 10) === "a" && CT.destinoArrastre(cols3, 60) === "b" && CT.destinoArrastre(cols3, 130) === "c" && CT.destinoArrastre(cols3, 260) === null && CT.destinoArrastre([], 5) === null, "soltar: antes de la columna cuya mitad queda a la derecha del mouse; pasada la mitad de la última, al final");
ok(CT.mismoLugar(FAB, "tipo", "tipo", VIS) && CT.mismoLugar(FAB, "tipo", "marca", VIS) && !CT.mismoLugar(FAB, "tipo", "estado", VIS), "soltarla antes de sí misma o de la siguiente la deja donde estaba");
ok(CT.mismoLugar(FAB, "marca", "estado", VIS) && !CT.mismoLugar(FAB, "marca", "estado"), "con las visibles, las ocultas que hay en medio no cuentan");

ok(CT.pesoValido(1.5) && !CT.pesoValido("2") && !CT.pesoValido(NaN) && !CT.pesoValido(-1) && !CT.pesoValido(0) && !CT.pesoValido(1000) && !CT.pesoValido(Infinity), "peso válido: un número dentro del rango");
const defs3 = [{ key: "tipo", weight: 1.9 }, { key: "marca", weight: 1.5 }, { key: "constructor", weight: 1 }];
ok(igual(CT.pesosDe(defs3, { tipo: 3, marca: "2" }), [3, 1.5, 1]) && igual(CT.pesosDe(defs3, null), [1.9, 1.5, 1]), "pesos: el propio si es válido; si no, el de fábrica (tampoco toma nada heredado del objeto)");
const pc = CT.porcentajes([1, 1, 2]);
ok(pc[0] === 25 && pc[2] === 50 && Math.abs(pc.reduce((s, v)=>s + v, 0) - 100) < 1e-9 && igual(CT.porcentajes([0, 0]), [0, 0]), "porcentajes que suman 100 (y ceros si no hay pesos)");

const r1 = CT.repartirAncho({ pesoA: 2, pesoB: 2, pxA: 200, pxB: 200, delta: 50 });
ok(r1.pxA === 250 && r1.pxB === 150 && r1.pesoA === 2.5 && r1.pesoB === 1.5, "lo que gana una columna lo pierde la de al lado (y la suma de los pesos no cambia)");
const r2 = CT.repartirAncho({ pesoA: 2, pesoB: 2, pxA: 200, pxB: 200, delta: 500 });
ok(r2.pxB === CT.ANCHO_MINIMO_PX && r2.pxA === 400 - CT.ANCHO_MINIMO_PX && Math.abs(r2.pesoA + r2.pesoB - 4) < 1e-9, "la de al lado no baja de su mínimo");
const r3 = CT.repartirAncho({ pesoA: 2, pesoB: 2, pxA: 200, pxB: 200, delta: -500, minA: 80 });
ok(r3.pxA === 80 && r3.delta === -120, "la que se achica tampoco baja de su mínimo");
const r4 = CT.repartirAncho({ pesoA: 3, pesoB: 0.4, pxA: 300, pxB: 40, delta: 0, minB: 56 });
const r5 = CT.repartirAncho({ pesoA: 3, pesoB: 0.4, pxA: 300, pxB: 40, delta: 10, minB: 56 });
const r6 = CT.repartirAncho({ pesoA: 3, pesoB: 0.4, pxA: 300, pxB: 40, delta: -10, minB: 56 });
ok(r4.pxB === 40 && r4.pesoB === 0.4 && r4.pesoA === 3 && r5.pxB === 40 && r6.pxB === 50, "si ya era más angosta que su mínimo, no salta: solo puede crecer");

ok(igual(CT.ordenarParaTodo(["tag", "empresa", "tipo", "marca", "custodio", "tipocustodio", "gmail"], ["tag", "custodio", "tipo", "acciones", "custodio"]), ["tag", "custodio", "tipo", "empresa", "marca", "tipocustodio", "gmail"]), "«Todo»: primero las de la tabla en su orden; después, las demás en el suyo");
ok(igual(CT.ordenarParaTodo(["a", "b"], []), ["a", "b"]), "«Todo» sin visibles: igual");

ok(CT.leerPreferencias(null) === null && CT.leerPreferencias("") === null && CT.leerPreferencias("{") === null && CT.leerPreferencias("[]") === null && CT.leerPreferencias('{"v":2}') === null && CT.leerPreferencias("123") === null, "lo guardado que no sirve (o de otra versión) se descarta entero");
const lp = CT.leerPreferencias(JSON.stringify({ v: 1, visibles: ["tipo", 3, "", "tipo", "x".repeat(200)], orden: [], anchos: { tipo: 2, marca: "3", x: -1, y: 1e9, ["z".repeat(200)]: 1 } }));
ok(igual(lp.visibles, ["tipo"]) && lp.orden === null && igual(lp.anchos, { tipo: 2 }), "de lo guardado se toma solo lo que tiene la forma esperada");
const lp2 = CT.leerPreferencias(JSON.stringify({ v: 1, anchos: [] }));
ok(lp2.visibles === null && lp2.orden === null && igual(lp2.anchos, {}), "sin visibles ni orden: null (quedan los de siempre)");
const txt = CT.textoPreferencias({ visibles: [TAG, "tipo"], orden: propio, anchos: { tipo: 2.5, malo: "x" } });
const vuelta = CT.leerPreferencias(txt);
ok(igual(vuelta.visibles, [TAG, "tipo"]) && igual(vuelta.orden, propio) && igual(vuelta.anchos, { tipo: 2.5 }), "guardar y leer devuelve lo mismo (sin lo inválido)");
ok(JSON.parse(CT.textoPreferencias({ visibles: null, orden: [], anchos: null })).orden === null, "un orden vacío se guarda como null");

console.log(`\n=== ${pruebas - fallos}/${pruebas} pruebas OK ===`);
process.exit(fallos ? 1 : 0);
