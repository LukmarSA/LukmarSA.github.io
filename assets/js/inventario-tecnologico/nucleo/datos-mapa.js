// Datos del mapa (ubicaciones, radioenlaces e historial de ubicación).
//
// A diferencia de refrescarDatos() — que corre al iniciar sesión y después de
// cada guardado — esto se carga SOLO al abrir la pestaña Mapa (o el bloque
// "Ubicación" del detalle de un activo). Dos razones:
//   * si las tablas no existen o su RLS/GRANT falla, se rompe el mapa y nada
//     más: el listado de activos sigue funcionando;
//   * quien no tiene "ver_mapa" no paga cinco consultas extra en cada guardado.
// El patrón de acceso es el mismo que en datos.js: refrescar*() trae de
// Supabase y deja todo en state; cargar*() lo lee sin volver a consultar.
//
// La jerarquía (migración 003) viaja en equipos_radioenlace.servidor_id; los
// respaldos, en enlaces_respaldo. La simulación de fallas vive solo aquí, en
// memoria (state.mapa.simulacion): nunca se escribe en Supabase.
//
// Red de la finca (migración 007): tipos de equipo, redes y atajos de
// simulación. Se leen junto con lo demás, pero sin exigirlos: si la 007 no se
// corrió, m.red007.disponible queda en false y la app sigue como antes (nombre
// a mano, sin tipo, red ni atajos). Con la 007, cada equipo en memoria queda
// con nombre = el nombre automático y nombre_guardado = el de la base.
//
// Migración 008: medio de cada enlace (cable, fibra, inalámbrico) y nombres
// guardados al día (los recalcula la base). Se detecta pidiendo la columna
// "medio" (m.red008.disponible). Migración 009: piscinas de la camaronera
// (polígonos) para la capa "Piscinas" (m.piscinas009.disponible). Migración
// 010: la red entra en el nombre automático; se detecta llamando a
// version_nombres_equipos() (m.nombres010.disponible). Sin ella la app arma
// los nombres sin la red, igual que la base. Migración 011 (versión 3): la
// red se hereda del servidor (m.herencia011.disponible); cada equipo en
// memoria queda con red_efectiva y red_desde (de quién la hereda), que es lo
// que se muestra, colorea y filtra. red_id sigue siendo la red propia.
// Migración 013 (v15): el ícono de cada tipo de equipo de red (icono_svg, se
// limpia al cargar) y la cobertura de los equipos (radio, dirección y
// apertura); se detecta pidiendo la columna radio_cobertura_m
// (m.cobertura013.disponible). Migración 014 (v17): el modo de red de cada
// equipo (router o bridge; NULL = el de su tipo), el modo de fábrica de cada
// tipo, si hace radio y si lleva cobertura, y los rangos IP de cada red; se
// detecta pidiendo la columna modo_red (m.modoRed014.disponible). Sin ella
// todo sale de los valores de fábrica (nucleo/modo-red.js), como en la v16.
// Migración 015 (v22): los SSID y los puertos de los equipos, «Lleva SSID» y
// «Tiene puertos» de los tipos, y eliminar tipos; se detecta pidiendo la
// columna ssids (m.ssid015.disponible). Sin ella no hay SSID ni puertos, y
// solo se eliminan los tipos que nada usa.
import { sb } from "./config.js";
import { cargarActivos } from "./datos.js";
import { state } from "./estado.js";
import { indexarMapa } from "./mapa-logica.js";
import { analizarRed, anotarRedesEfectivas, simularFallas } from "./mapa-jerarquia.js";
import { aplicarNombres, caidosEfectivos } from "./mapa-nombres.js";
import { calcularEstadoVivo } from "./estado-vivo.js";
import { normalizarPlano } from "./plano-mapa.js";
import { limpiarSvg } from "./svg-seguro.js";

export function crearEstadoMapa(){
  return {
    cargado: false,
    error: null,
    tiposUbicacion: [],   // filas de tipos_ubicacion (valor, etiqueta, color, orden, activo)
    ubicaciones: [],      // filas de ubicaciones (incluye archivadas: activa=false)
    equipos: [],          // filas de equipos_radioenlace (servidor_id; con la 007: tipo_equipo, red_id, referencia, nombre_guardado)
    respaldos: [],        // filas de enlaces_respaldo
    vigentes: [],         // tramos de historial_ubicacion con hasta = null
    seleccion: { ubicacionId: null, equipoId: null, activoId: null },
    filtros: {
      tiposOcultos: [],   // tipos de ubicación ocultos
      verArchivadas: false,
      lineas: { backbone: true, p2mp: true, cable: true, respaldos: false }, // cable = cable y fibra entre sitios (008)
      rolesOcultos: [],   // raiz / backbone / distribucion / cliente
      redesOcultas: [],   // ids de redes (texto) y "sin" = equipos sin red (007)
      tiposEquipoOcultos: [], // v12: valores de tipos_equipo_red, "-sin-tipo" y "-sin-equipos" (ubicaciones vacías)
      colorPorRed: false, // colorear las líneas con el color de la red del cliente
      estadosOcultos: [], // servicio / respaldo / sin_conexion / caido (solo en simulación)
    },
    expandidos: [],       // servidores agrupados (muchos clientes) con sus líneas desplegadas
    vivo: { disponible: false, monitores: [], eventos: [], error: null }, // migración 016: estado en vivo (sonda / Uptime Kuma vía el bot)
    simulacion: { activa: false, caidos: [], atajos: [] }, // caidos = marcados a mano; atajos = ids de atajos encendidos
    tiposEquipo: [],      // tipos_equipo_red (007)
    redes: [],            // redes de la finca (007)
    atajos: [],           // atajos_simulacion (007)
    red007: { disponible: false, error: null },
    red008: { disponible: false },                 // columna equipos_radioenlace.medio (008)
    piscinas: [],                                  // piscinas de la camaronera (009)
    piscinas009: { disponible: false, error: null },
    nombres010: { disponible: false },             // la red va en el nombre automático (010)
    herencia011: { disponible: false },            // la red se hereda del servidor (011)
    cobertura013: { disponible: false },           // íconos de los tipos de equipo y cobertura de los AP (013)
    modoRed014: { disponible: false },             // modo de red (router/bridge), tipos configurables y rangos IP (014)
    ssid015: { disponible: false },                // SSID y puertos de los equipos y eliminar tipos (015)
    foco: null,           // { ubicacionId, activoId } pendiente de aplicar al abrir el mapa (p. ej. "Ver en mapa")
    plano: null,          // capa "Plano" (migración 006): normalizarPlano(fila) + error (null si se leyó bien)
  };
}

export function estadoMapa(){
  if(!state.mapa) state.mapa = crearEstadoMapa();
  return state.mapa;
}

// Una consulta que puede fallar sin romper el mapa (tablas de la 007).
const opcional = consulta=>Promise.resolve(consulta).then(r=>r, err=>({ data: null, error: err }));

export async function refrescarDatosMapa(){
  const m = estadoMapa();
  const [t, u, e, r, h, te, rd, at, me, pi, vn, co, mr, ss] = await Promise.all([
    sb.from("tipos_ubicacion").select("*").order("orden"),
    sb.from("ubicaciones").select("*").order("nombre"),
    sb.from("equipos_radioenlace").select("*").order("nombre"),
    sb.from("enlaces_respaldo").select("*").order("prioridad").order("id"),
    sb.from("historial_ubicacion").select("id, activo_id, ubicacion_id, desde, notas").is("hasta", null),
    opcional(sb.from("tipos_equipo_red").select("*").order("orden").order("etiqueta")),
    opcional(sb.from("redes").select("*").order("orden").order("nombre")),
    opcional(sb.from("atajos_simulacion").select("*").order("orden").order("nombre")),
    opcional(sb.from("equipos_radioenlace").select("id, medio").limit(1)),
    opcional(sb.from("piscinas").select("*").order("orden").order("nombre")),
    opcional(sb.rpc("version_nombres_equipos")),
    opcional(sb.from("equipos_radioenlace").select("id, radio_cobertura_m").limit(1)),
    opcional(sb.from("equipos_radioenlace").select("id, modo_red").limit(1)),
    opcional(sb.from("equipos_radioenlace").select("id, ssids").limit(1)),
  ]);
  const error = t.error || u.error || e.error || r.error || h.error;
  if(error){ m.error = error; throw error; }
  m.tiposUbicacion = limpiarIconosUbicacion(t.data || []);
  m.ubicaciones = u.data || [];
  m.equipos = e.data || [];
  m.respaldos = r.data || [];
  m.vigentes = h.data || [];
  m.red007 = { disponible: !te.error, error: te.error || rd.error || at.error || null };
  m.tiposEquipo = te.error ? [] : limpiarIconosUbicacion(te.data || []); // el ícono (013) se limpia igual que el de las ubicaciones
  m.redes = rd.error ? [] : (rd.data || []);
  m.atajos = at.error ? [] : (at.data || []);
  m.red008 = { disponible: !me.error };
  m.piscinas009 = { disponible: !pi.error, error: pi.error || null };
  m.piscinas = pi.error ? [] : (pi.data || []);
  m.nombres010 = { disponible: !vn.error && Number(vn.data) >= 2 };
  m.herencia011 = { disponible: !vn.error && Number(vn.data) >= 3 };
  m.cobertura013 = { disponible: !co.error && !te.error };
  m.modoRed014 = { disponible: !mr.error && !te.error };
  m.ssid015 = { disponible: !ss.error && !te.error && m.modoRed014.disponible };
  anotarRedesEfectivas(m.equipos, m.herencia011.disponible);
  aplicarNombres(m.equipos, { ubicaciones: m.ubicaciones, tipos: m.tiposEquipo, redes: m.redes, conRed: m.nombres010.disponible, herencia: m.herencia011.disponible });
  m.equipos.sort((a, b)=>String(a.nombre).localeCompare(String(b.nombre), "es"));
  m.cargado = true;
  m.error = null;
  // Lo que apunta a algo que ya no existe (lo borró otra persona) se suelta.
  const s = m.seleccion;
  const hayEquipo = id=>m.equipos.some(x=>x.id === id);
  if(s.ubicacionId && !m.ubicaciones.some(x=>x.id === s.ubicacionId)) Object.assign(s, { ubicacionId: null, equipoId: null, activoId: null });
  if(s.equipoId && !hayEquipo(s.equipoId)) s.equipoId = null;
  m.expandidos = m.expandidos.filter(hayEquipo);
  m.simulacion.caidos = m.simulacion.caidos.filter(hayEquipo);
  m.simulacion.atajos = (m.simulacion.atajos || []).filter(id=>m.atajos.some(a=>a.id === id));
}

// Plano de la capa "Plano" (migración 006). Va aparte de refrescarDatosMapa()
// y nunca lanza: si la tabla no existe o no se puede leer, la capa sigue con
// el plano que trae la app (PLANO_POR_DEFECTO) y solo no se puede guardar
// un ajuste. El error queda en m.plano.error para explicarlo al intentarlo.
export async function refrescarPlanoMapa(){
  const m = estadoMapa();
  try{
    const { data, error } = await sb.from("planos_mapa")
      .select("id, nombre, imagen, ancho_px, alto_px, esquinas, esquinas_originales, actualizado_en")
      .eq("activo", true).order("id").limit(1);
    if(error){ m.plano = { ...normalizarPlano(null), error }; return m.plano; }
    m.plano = { ...normalizarPlano((data || [])[0] || null), error: null };
  }catch(err){
    m.plano = { ...normalizarPlano(null), error: err };
  }
  return m.plano;
}

export function cargarPlanoMapa(){
  const m = estadoMapa();
  if(!m.plano) m.plano = { ...normalizarPlano(null), error: null, pendiente: true };
  return m.plano;
}

export function cargarTiposUbicacion(){ return estadoMapa().tiposUbicacion; }

// v10: solo los tipos de ubicación, para Configuración (sin abrir el mapa).
// Los íconos se limpian al cargarlos, igual que los de los tipos de activo.
export async function refrescarTiposUbicacion(){
  const { data, error } = await sb.from("tipos_ubicacion").select("*").order("orden");
  if(error) throw error;
  estadoMapa().tiposUbicacion = limpiarIconosUbicacion(data || []);
  return estadoMapa().tiposUbicacion;
}

// v22 (3.25): cuántas ubicaciones usan cada tipo (para Configuración, sin
// abrir el mapa). Map valor → cantidad.
export async function contarUbicacionesPorTipo(){
  const { data, error } = await sb.from("ubicaciones").select("tipo");
  if(error) throw error;
  const n = new Map();
  for(const u of data || []) n.set(u.tipo, (n.get(u.tipo) || 0) + 1);
  return n;
}

export function limpiarIconosUbicacion(tipos){
  return (tipos || []).map(t=>("icono_svg" in t) ? { ...t, icono_svg: limpiarSvg(t.icono_svg) || null } : t);
}

export function cargarUbicaciones(){ return estadoMapa().ubicaciones; }

export function cargarEquiposRadioenlace(){ return estadoMapa().equipos; }

export function cargarRespaldos(){ return estadoMapa().respaldos; }

export function cargarUbicacionesVigentes(){ return estadoMapa().vigentes; }

export function cargarTiposEquipo(){ return estadoMapa().tiposEquipo; }

export function cargarRedes(){ return estadoMapa().redes; }

export function cargarAtajos(){ return estadoMapa().atajos; }

// true si la migración 007 está corrida (tipo, red, atajos y nombre automático).
export function hayRedFinca(){ return !!estadoMapa().red007.disponible; }

// true si la migración 008 está corrida (medio del enlace; la base mantiene los nombres).
export function hayMedio(){ return !!(estadoMapa().red008 || {}).disponible; }

// true si la migración 009 está corrida (tabla de piscinas).
export function hayPiscinas(){ return !!(estadoMapa().piscinas009 || {}).disponible; }

export function cargarPiscinas(){ return estadoMapa().piscinas || []; }

// true si la migración 010 está corrida (la red entra en el nombre automático).
export function hayNombresConRed(){ return !!(estadoMapa().nombres010 || {}).disponible; }

// true si la migración 011 está corrida (la red se hereda del servidor).
export function hayHerenciaRed(){ return hayNombresConRed() && !!(estadoMapa().herencia011 || {}).disponible; }

// ¿Está la migración 013 (íconos de los tipos de equipo y cobertura de los AP)?
export function hayCobertura(){ return hayRedFinca() && !!(estadoMapa().cobertura013 || {}).disponible; }

// ¿Está la migración 014 (modo de red de los equipos, tipos configurables y rangos IP)?
export function hayModoRed(){ return hayRedFinca() && !!(estadoMapa().modoRed014 || {}).disponible; }

// ¿Está la migración 015 (SSID y puertos de los equipos, eliminar tipos)?
export function haySsidYPuertos(){ return hayModoRed() && !!(estadoMapa().ssid015 || {}).disponible; }

// Lo que necesitan nombreParaGuardar / nombresAutomaticos (mapa-nombres.js)
// para armar los nombres igual que la base.
export function datosNombres(equipos = estadoMapa().equipos){
  const m = estadoMapa();
  return { equipos, ubicaciones: m.ubicaciones, tipos: m.tiposEquipo, redes: m.redes, conRed: hayNombresConRed(), herencia: hayHerenciaRed() };
}

// Índices calculados sobre lo ya cargado + los activos del listado. Es barato
// (decenas de ubicaciones, ~100 activos), así que se recalcula cuando se pide
// en lugar de mantener una caché que habría que invalidar.
export function indicesMapa(){
  const m = estadoMapa();
  return indexarMapa({ ubicaciones: m.ubicaciones, equipos: m.equipos, vigentes: m.vigentes, activos: cargarActivos().activos });
}

export function redMapa(){
  const m = estadoMapa();
  return analizarRed({ equipos: m.equipos, ubicaciones: m.ubicaciones, respaldos: m.respaldos });
}

// Resultado de la simulación, o null si está apagada. Caen los marcados a
// mano y los de los atajos encendidos.
// ---------------------------------------------------------------------------
// Estado en vivo (migración 016). Se detecta pidiendo estado_monitores: sin la
// 016 (o sin permiso) el mapa sigue igual que antes. El bot escribe cada cambio
// de la sonda y de Uptime Kuma; aquí se lee y se escucha por Realtime.
// ---------------------------------------------------------------------------
export async function refrescarEstadoVivo(){
  const m = estadoMapa();
  const [mo, ev] = await Promise.all([
    opcional(sb.from("estado_monitores").select("*")),
    opcional(sb.from("eventos_red").select("*").order("ocurrido_en", { ascending: false }).limit(50)),
  ]);
  m.vivo = { disponible: !mo.error, monitores: mo.error ? [] : (mo.data || []), eventos: ev.error ? [] : (ev.data || []), error: mo.error || null };
  return m.vivo.disponible;
}

// Escucha cambios y llama a alCambiar(); devuelve la función para dejar de escuchar.
export function suscribirEstadoVivo(alCambiar){
  const m = estadoMapa();
  if(!m.vivo.disponible || typeof sb.channel !== "function") return ()=>{};
  const canal = sb.channel("mapa-estado-vivo")
    .on("postgres_changes", { event: "*", schema: "public", table: "estado_monitores" }, p=>{
      const fila = p.new && p.new.clave ? p.new : null;
      const lista = m.vivo.monitores.filter(x=>x.clave !== (fila ? fila.clave : (p.old || {}).clave));
      if(fila) lista.push(fila);
      m.vivo.monitores = lista;
      alCambiar();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "eventos_red" }, p=>{
      if(p.new) m.vivo.eventos = [p.new, ...m.vivo.eventos].slice(0, 50);
      alCambiar();
    })
    .subscribe();
  return ()=>{ try{ sb.removeChannel(canal); }catch(e){ /* ya cerrado */ } };
}

export function estadoVivoMapa(red = redMapa(), ahora = new Date()){
  const m = estadoMapa();
  return m.vivo.disponible ? calcularEstadoVivo(red, m.vivo.monitores, ahora) : null;
}

export function simulacionMapa(red = redMapa()){
  const m = estadoMapa();
  const s = m.simulacion;
  if(!s.activa) return null;
  return simularFallas(red, caidosEfectivos({ manuales: s.caidos, atajosActivos: s.atajos || [], atajos: m.atajos, existe: id=>red.equipoPorId.has(id) }));
}

// ---------------------------------------------------------------------------
// Consultas puntuales para el detalle de un activo (no dependen de haber
// abierto el mapa antes).
// ---------------------------------------------------------------------------

// El equipo de radio se pide a equipo_radio_de_activo() (migración 004) y no a
// la tabla: equipos_radioenlace (la red) solo la lee quien tiene «Ver mapa», y
// el detalle lo ve también quien solo tiene «Ver listado».
export async function obtenerUbicacionDeActivo(activoId){
  const [vig, eq, cuenta, tipos] = await Promise.all([
    sb.from("historial_ubicacion").select("id, desde, notas, ubicacion:ubicaciones(id, nombre, tipo, activa)").eq("activo_id", activoId).is("hasta", null).maybeSingle(),
    sb.rpc("equipo_radio_de_activo", { p_activo_id: activoId }).then(r=>({ data: Array.isArray(r.data) ? (r.data[0] || null) : (r.data || null), error: r.error })),
    sb.from("historial_ubicacion").select("id", { count: "exact", head: true }).eq("activo_id", activoId),
    estadoMapa().tiposUbicacion.length ? Promise.resolve({ data: estadoMapa().tiposUbicacion, error: null }) : sb.from("tipos_ubicacion").select("*").order("orden"),
  ]);
  const error = vig.error || eq.error || cuenta.error || tipos.error;
  if(error) throw error;
  return { vigente: vig.data || null, equipo: eq.data || null, totalTramos: cuenta.count || 0, tipos: tipos.data || [] };
}

export async function obtenerHistorialUbicacionActivo(activoId){
  const { data, error } = await sb.from("historial_ubicacion")
    .select("id, desde, hasta, notas, ubicacion:ubicaciones(id, nombre, tipo)")
    .eq("activo_id", activoId)
    .order("desde", { ascending: false })
    .order("id", { ascending: false });
  if(error) throw error;
  return data || [];
}
