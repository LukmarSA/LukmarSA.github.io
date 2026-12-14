// v22 (3.24 y 3.26, migración 015, pedidos y decididos el 7-oct): los SSID
// de un equipo (las redes WiFi que emite) y sus puertos.
//   * SSID: de 0 a 8 por equipo, de 1 a 32 bytes, sin repetir. En el
//     formulario se escriben uno por renglón. Los pide el tipo que «Lleva
//     SSID» (de fábrica, el AP).
//   * Puertos: cuántos tiene un equipo cuyo tipo «Tiene puertos» (de
//     fábrica, el Switch), y en cada equipo, el puerto de su servidor al que
//     se conecta. Un puerto no se repite en el mismo servidor.
// La base revisa lo mismo (equipos_radioenlace_ssids_validos, el índice
// equipos_radioenlace_puerto_unico y el trigger de los puertos).

export const MAX_SSIDS = 8;
export const MAX_BYTES_SSID = 32;
export const MAX_PUERTOS = 512;

const bytes = s=>new TextEncoder().encode(s).length;
const recortar = (s, n = 24)=>s.length > n ? `${s.slice(0, n - 1)}…` : s;

export const llevaSsidTipo = tipo=>!!(tipo && tipo.lleva_ssid);
export const tienePuertosTipo = tipo=>!!(tipo && tipo.tiene_puertos);

// Los SSID guardados de un equipo (siempre una lista).
export function ssidsDe(e){
  return e && Array.isArray(e.ssids) ? e.ssids.filter(x=>typeof x === "string" && x !== "") : [];
}

export function textoSsids(lista){ return (lista || []).join(" · "); }

// Lo escrito en el formulario (uno por renglón; también una lista) → la lista
// para guardar, sin renglones vacíos ni espacios a los lados.
export function parsearSsids(entrada){
  const texto = Array.isArray(entrada) ? entrada.join("\n") : String(entrada ?? "");
  const errores = [];
  const ssids = [];
  for(const x of texto.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
    if(bytes(x) > MAX_BYTES_SSID){ errores.push(`«${recortar(x)}» pasa de ${MAX_BYTES_SSID} bytes (una tilde o una ñ cuentan 2).`); continue; }
    if(ssids.includes(x)){ errores.push(`«${recortar(x)}» está repetido.`); continue; }
    ssids.push(x);
  }
  if(ssids.length > MAX_SSIDS) errores.push(`Son ${ssids.length}: hasta ${MAX_SSIDS} SSID por equipo.`);
  return { ok: errores.length === 0, ssids, errores };
}

function entero(valor){
  const s = String(valor ?? "").trim();
  if(!s) return { vacio: true };
  return /^\d+$/.test(s) ? { n: Number(s) } : { malo: true };
}

// Cuántos puertos tiene (vacío = no se sabe).
export function validarPuertos(valor){
  const v = entero(valor);
  if(v.vacio) return { ok: true, valor: null };
  if(v.malo || v.n < 1 || v.n > MAX_PUERTOS) return { ok: false, error: `Escribe cuántos puertos tiene: un número de 1 a ${MAX_PUERTOS}.` };
  return { ok: true, valor: v.n };
}

// El puerto del servidor al que se conecta (vacío = sin indicar). maximo:
// los puertos del servidor, si se saben.
export function validarPuertoServidor(valor, { maximo = null } = {}){
  const v = entero(valor);
  if(v.vacio) return { ok: true, valor: null };
  if(v.malo || v.n < 1 || v.n > MAX_PUERTOS) return { ok: false, error: `El puerto es un número de 1 a ${MAX_PUERTOS}.` };
  if(Number.isInteger(maximo) && v.n > maximo) return { ok: false, error: `El servidor tiene ${maximo} puertos: no hay puerto ${v.n}.` };
  return { ok: true, valor: v.n };
}

// Quién usa cada puerto de un servidor: Map puerto → equipo.
export function puertosUsados(servidorId, equipos = [], { excluirId = null } = {}){
  const m = new Map();
  for(const e of equipos){
    if(e.id === excluirId || e.servidor_id !== servidorId || !Number.isInteger(e.puerto_servidor)) continue;
    if(!m.has(e.puerto_servidor)) m.set(e.puerto_servidor, e);
  }
  return m;
}

// Números en rangos cortos: [1,2,3,5,8,9] → «1–3, 5, 8–9».
export function textoNumeros(numeros){
  const n = [...new Set(numeros)].filter(Number.isInteger).sort((a, b)=>a - b);
  const partes = [];
  for(let i = 0; i < n.length; i++){
    let j = i;
    while(j + 1 < n.length && n[j + 1] === n[j] + 1) j++;
    partes.push(j > i ? `${n[i]}–${n[j]}` : String(n[i]));
    i = j;
  }
  return partes.join(", ");
}

// Ayuda del campo «Puerto del servidor»: cuántos tiene y cuáles están libres.
export function ayudaPuertoServidor(servidor, equipos = [], { excluirId = null } = {}){
  if(!servidor) return "";
  const usados = puertosUsados(servidor.id, equipos, { excluirId });
  const total = Number.isInteger(servidor.puertos) ? servidor.puertos : null;
  if(total === null){
    return `No se sabe cuántos puertos tiene «${servidor.nombre}»${usados.size ? `; en uso: ${textoNumeros([...usados.keys()])}` : ""}.`;
  }
  const libres = [];
  for(let p = 1; p <= total; p++) if(!usados.has(p)) libres.push(p);
  return libres.length ? `De ${total}. Libres: ${textoNumeros(libres)}.` : `De ${total}: están todos en uso.`;
}

// La cuadrícula del panel: del 1 al N (los que tiene o, si no se sabe, hasta
// el más alto en uso), con el equipo de cada puerto.
export function cuadriculaPuertos(servidor, equipos = []){
  const usados = puertosUsados(servidor.id, equipos);
  const maxUsado = usados.size ? Math.max(...usados.keys()) : 0;
  const conocido = Number.isInteger(servidor.puertos);
  const total = conocido ? Math.max(servidor.puertos, maxUsado) : maxUsado;
  const puertos = Array.from({ length: total }, (_, i)=>({ n: i + 1, equipo: usados.get(i + 1) || null }));
  return { total, conocido, usados: usados.size, puertos };
}

export function textoUsoPuertos({ total, conocido, usados }){
  if(conocido) return `${usados} de ${total} en uso`;
  return usados === 1 ? "1 en uso" : `${usados} en uso`;
}
