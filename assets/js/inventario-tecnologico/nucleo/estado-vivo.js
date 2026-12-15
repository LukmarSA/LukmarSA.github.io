// Estado en vivo de la red (migración 016). Lógica pura, sin Supabase ni DOM.
//
// La sonda de la finca y Uptime Kuma le avisan al bot cada cambio; el bot lo
// guarda en estado_monitores (una fila por monitor, con su clave). Aquí:
//   * se empareja cada equipo del inventario con su monitor: por clave_monitor
//     si la tiene, si no por MAC y si no por IP;
//   * se separa la causa raíz del arrastre: si cae una antena y todo lo que
//     cuelga de ella, solo la antena cuenta como «caída»; lo de abajo queda
//     «sin conexión» (lo calcula simularFallas, con sus respaldos);
//   * se resume lo que no está en el mapa (alimentadores, Feedmon, Raspberry);
//   * se decide si los datos están al día: la sonda manda un latido cada minuto
//     minutos (monitor LATIDO_CLAVE). Sin latido reciente, nada se pinta verde.
import { simularFallas } from "./mapa-jerarquia.js";

export const LATIDO_CLAVE = "infraestructura_sonda_de_red";
export const MINUTOS_SIN_DATOS = 3; // la sonda late cada minuto: tolera dos latidos perdidos
export const ROLES_ALIMENTACION = ["alimentador", "feedmon", "raspberry"];
// Monitores viejos de Uptime Kuma del Sector Piscinas con la IP en la clave: la IP cambia por DHCP y apuntaban
// a otro equipo. La sonda los reemplaza con claves por MAC; mientras TI los pausa, no cuentan.
export const esMonitorViejoPorIp = m=>/^sector_piscinas_/.test(m.clave || "") && /_\d{1,3}_\d{1,3}_\d{1,3}_\d{1,3}$/.test(m.clave);

export function normalizarMac(v){
  const partes = String(v || "").trim().split(/[:\-.]/).filter(Boolean);
  if(partes.length === 6) return partes.map(p=>p.padStart(2, "0")).join(":").toUpperCase();
  const hex = String(v || "").replace(/[^0-9a-f]/gi, "");
  return hex.length === 12 ? hex.match(/../g).join(":").toUpperCase() : "";
}

const limpiarIp = v=>String(v || "").trim();

// equipoId → monitor. Un monitor sirve a un solo equipo (el primero por id
// que lo reclame); la clave explícita le gana a la MAC y la MAC a la IP.
export function emparejar(equipos = [], monitores = []){
  const porClave = new Map(), porMac = new Map(), porIp = new Map();
  for(const m of monitores){
    porClave.set(m.clave, m);
    const mac = normalizarMac(m.mac);
    if(mac) porMac.set(mac, m);
    const ip = limpiarIp(m.ip);
    if(ip) porIp.set(ip, m);
  }
  const out = new Map();
  const usados = new Set();
  const orden = [...equipos].sort((a, b)=>a.id - b.id);
  const tomar = (e, m)=>{ if(m && !usados.has(m.clave)){ out.set(e.id, m); usados.add(m.clave); return true; } return false; };
  for(const e of orden) if(e.clave_monitor) tomar(e, porClave.get(String(e.clave_monitor).trim()));
  for(const e of orden) if(!out.has(e.id) && normalizarMac(e.mac)) tomar(e, porMac.get(normalizarMac(e.mac)));
  for(const e of orden) if(!out.has(e.id) && limpiarIp(e.ip)) tomar(e, porIp.get(limpiarIp(e.ip)));
  return out;
}

// ¿Algún servidor de su cadena principal también está caído?
function tieneCaidoArriba(red, id, caidos){
  const vistos = new Set([id]);
  let e = red.equipoPorId.get(id);
  while(e && e.servidor_id !== null && e.servidor_id !== undefined && !vistos.has(e.servidor_id)){
    if(caidos.has(e.servidor_id)) return true;
    vistos.add(e.servidor_id);
    e = red.equipoPorId.get(e.servidor_id);
  }
  return false;
}

// Resultado:
//   vivo            false si no hay datos o están viejos (entonces sim = null)
//   ultimoDato      Date del dato más reciente (latido o cambio); «al día» lo decide solo el latido
//   motivo          texto cuando vivo = false
//   porEquipo       equipoId → { estado: "UP"|"DOWN"|"SIN_DATO", monitor }
//   caidosRaiz      ids caídos por sí mismos (causa raíz)
//   sim             simularFallas(red, caidosRaiz + caídos aunque tengan respaldo)
//   alimentacion    { total, conSenal, sinSenal: [monitor…] } de lo que no va en el mapa
//   sinVincular     equipos del inventario sin IP, MAC ni clave
export function calcularEstadoVivo(red, monitores = [], ahora = new Date(), { minutosSinDatos = MINUTOS_SIN_DATOS } = {}){
  const equipos = [...red.equipoPorId.values()];
  const latido = monitores.find(m=>m.clave === LATIDO_CLAVE) || null;
  const fechas = monitores.map(m=>new Date(m.actualizado_en).getTime()).filter(Number.isFinite);
  const ultimoDato = fechas.length ? new Date(Math.max(...fechas)) : null;
  // Sin latido no hay forma de saber si lo guardado sigue siendo cierto: los avisos llegan solo cuando algo cambia.
  const fechaLatido = latido ? new Date(latido.actualizado_en) : null;
  const viejo = !fechaLatido || !Number.isFinite(fechaLatido.getTime()) || (ahora.getTime() - fechaLatido.getTime()) > minutosSinDatos * 60000;
  const motivo = !monitores.length ? "Todavía no llegan datos de la sonda."
    : !latido ? "La sonda de red todavía no manda su latido."
    : viejo ? `Sin datos en vivo desde las ${fechaLatido.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" }).replace(/\.$/, "")}.` : "";

  const pares = emparejar(equipos, monitores.filter(m=>m.clave !== LATIDO_CLAVE));
  const porEquipo = new Map();
  for(const e of equipos){
    const m = pares.get(e.id) || null;
    porEquipo.set(e.id, { estado: m && !viejo ? m.estado : "SIN_DATO", monitor: m });
  }
  const sinVincular = equipos.filter(e=>!e.clave_monitor && !normalizarMac(e.mac) && !limpiarIp(e.ip)).map(e=>e.id);

  const emparejados = new Set([...pares.values()].map(m=>m.clave));
  const alim = monitores.filter(m=>m.clave !== LATIDO_CLAVE && !emparejados.has(m.clave) && ROLES_ALIMENTACION.includes(m.rol) && !esMonitorViejoPorIp(m));
  const sinSenal = alim.filter(m=>m.estado === "DOWN").sort((a, b)=>new Date(a.desde) - new Date(b.desde));
  const alimentacion = { total: alim.length, conSenal: alim.length - sinSenal.length, sinSenal };

  if(viejo) return { vivo: false, ultimoDato, motivo, porEquipo, caidosRaiz: [], sim: null, alimentacion, sinVincular };

  const caidos = new Set(equipos.filter(e=>porEquipo.get(e.id).estado === "DOWN").map(e=>e.id));
  const raiz = [...caidos].filter(id=>!tieneCaidoArriba(red, id, caidos));
  // Un equipo caído que la simulación daría por conectado (vía respaldo) también está caído de verdad.
  const prueba = simularFallas(red, raiz);
  const extra = [...caidos].filter(id=>!raiz.includes(id) && (prueba.estado.get(id) || {}).conectado);
  const caidosRaiz = [...raiz, ...extra].sort((a, b)=>a - b);
  return { vivo: true, ultimoDato, motivo: "", porEquipo, caidosRaiz, sim: simularFallas(red, caidosRaiz), alimentacion, sinVincular };
}

// «hace 5 min», «hace 2 h», «hace 3 d»
export function hace(desde, ahora = new Date()){
  const min = Math.max(0, Math.round((ahora - new Date(desde)) / 60000));
  if(min < 1) return "recién";
  if(min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
}
