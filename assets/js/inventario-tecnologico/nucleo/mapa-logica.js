// Lógica pura del mapa: índices, búsquedas, validaciones y traducción de
// errores. No toca el DOM ni Supabase (los datos llegan por parámetro), para
// poder probarla en Node sin navegador (tests/mapa-unit.mjs). Solo importa
// módulos igual de puros.
import { fmtTag, hoyISO } from "./helpers.js";
import { coordenadasValidas } from "./geo.js";
import { etiquetaModo } from "./modo-red.js";

export function normalizarTexto(s){
  return String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

// Misma regla que los índices únicos de la migración 002: lower(btrim(nombre)).
export function claveNombre(s){ return String(s ?? "").trim().toLowerCase(); }

// Fecha de HOY en Ecuador: la misma que hoyISO() del resto de la app (y que
// la base), para que los formularios del mapa y la base coincidan en "hoy".
export function hoyLocalISO(fecha = new Date()){ return hoyISO(fecha); }

export function infoTipoUbicacion(tipos, valor){
  const t = (tipos||[]).find(x=>x.valor===valor);
  return { etiqueta: t ? t.etiqueta : (valor || "—"), color: (t && t.color) || "#57697C", activo: !!t && t.activo !== false, icono: (t && t.icono_svg) || null };
}

// Índices para pintar el mapa y el panel sin recorrer listas en cada clic.
// Los tramos vigentes de activos que no están en `activos` (por ejemplo, uno
// que se acaba de dar de baja en otra pestaña) se ignoran. La jerarquía de
// radioenlaces (servidor → clientes, respaldos) va aparte: mapa-jerarquia.js.
export function indexarMapa({ ubicaciones = [], equipos = [], vigentes = [], activos = [] } = {}){
  const ubicacionPorId = new Map(ubicaciones.map(u=>[u.id, u]));
  const equipoPorId = new Map(equipos.map(e=>[e.id, e]));
  const activoPorId = new Map(activos.map(a=>[a.id, a]));
  const equiposPorUbicacion = new Map();
  const equipoPorActivo = new Map();
  for(const e of equipos){
    if(!equiposPorUbicacion.has(e.ubicacion_id)) equiposPorUbicacion.set(e.ubicacion_id, []);
    equiposPorUbicacion.get(e.ubicacion_id).push(e);
    if(e.activo_id !== null && e.activo_id !== undefined) equipoPorActivo.set(e.activo_id, e);
  }
  const vigentePorActivo = new Map();
  const activosPorUbicacion = new Map();
  for(const t of vigentes){
    const a = activoPorId.get(t.activo_id);
    if(!a) continue;
    vigentePorActivo.set(t.activo_id, t);
    if(!activosPorUbicacion.has(t.ubicacion_id)) activosPorUbicacion.set(t.ubicacion_id, []);
    activosPorUbicacion.get(t.ubicacion_id).push(a);
  }
  for(const lista of activosPorUbicacion.values()) lista.sort((a,b)=>a.id-b.id);
  for(const lista of equiposPorUbicacion.values()) lista.sort((a,b)=>String(a.nombre).localeCompare(String(b.nombre), "es"));
  return { ubicacionPorId, equipoPorId, activoPorId, equiposPorUbicacion, equipoPorActivo, vigentePorActivo, activosPorUbicacion };
}

export function ubicacionesVisibles(ubicaciones, { tiposOcultos = [], verArchivadas = false } = {}){
  return ubicaciones.filter(u=>(verArchivadas || u.activa !== false) && !tiposOcultos.includes(u.tipo));
}

export function ordenarUbicaciones(ubicaciones, tipos){
  const orden = new Map((tipos||[]).map(t=>[t.valor, t.orden ?? 0]));
  return [...ubicaciones].sort((a,b)=>(orden.get(a.tipo) ?? 999) - (orden.get(b.tipo) ?? 999) || String(a.nombre).localeCompare(String(b.nombre), "es"));
}

// enlaces = radioenlaces dibujables (equipo con su servidor en otra ubicación), de mapa-jerarquia.
export function resumenMapa(indices, { ubicaciones = [], equipos = [], activos = [], red = null } = {}){
  const activas = ubicaciones.filter(u=>u.activa !== false).length;
  return {
    ubicaciones: activas,
    archivadas: ubicaciones.length - activas,
    equipos: equipos.length,
    enlaces: red ? red.enlaces.length : 0,
    activosUbicados: indices.vigentePorActivo.size,
    activosSinUbicacion: Math.max(0, activos.length - indices.vigentePorActivo.size),
  };
}

export function textoBusquedaActivo(a){
  return normalizarTexto([fmtTag(a), a.tipo, a.marca, a.modelo, a.serie, a.nombre_dispositivo, a.custodio && a.custodio.nombre].filter(Boolean).join(" "));
}

// "45", "lkm-45", "LKM-045" o "EQS 45" → 45 (el número del tag es el id; el
// prefijo depende de la propiedad, así que no se exige que coincida).
export function idDeConsultaTag(consulta){
  const m = normalizarTexto(consulta).match(/^(?:(lkm|eqs)\s*-?\s*)?0*(\d+)$/);
  return m ? Number(m[2]) : null;
}

// Filtro de activos que usan el buscador y los formularios del mapa: por
// número de tag, o por texto (tag, tipo, marca, modelo, serie, nombre, custodio).
export function coincideActivo(a, consulta){
  const q = normalizarTexto(consulta);
  if(!q) return true;
  const id = idDeConsultaTag(q);
  if(id !== null && a.id === id) return true;
  return textoBusquedaActivo(a).includes(q);
}

// Buscador del mapa: ubicaciones, equipos y activos a la vez.
export function buscarEnMapa(texto, { indices, ubicaciones = [], equipos = [], activos = [], tipos = [] }, limitePorClase = 6){
  const q = normalizarTexto(texto);
  if(q.length < 2 && !/^\d+$/.test(q)) return [];
  const resultados = [];

  const us = ubicaciones.filter(u=>normalizarTexto(`${u.nombre} ${u.direccion||""} ${infoTipoUbicacion(tipos, u.tipo).etiqueta}`).includes(q)).slice(0, limitePorClase);
  for(const u of us) resultados.push({ clase:"ubicacion", id:u.id, titulo:u.nombre, detalle:infoTipoUbicacion(tipos, u.tipo).etiqueta + (u.activa === false ? " · archivada" : ""), ubicacionId:u.id });

  const es = equipos.filter(e=>normalizarTexto(`${e.nombre} ${e.modelo||""}`).includes(q)).slice(0, limitePorClase);
  for(const e of es){
    const u = indices.ubicacionPorId.get(e.ubicacion_id);
    resultados.push({ clase:"equipo", id:e.id, titulo:e.nombre, detalle:[e.modelo, u && u.nombre].filter(Boolean).join(" · "), ubicacionId:e.ubicacion_id });
  }

  const as = activos.filter(a=>coincideActivo(a, q)).slice(0, limitePorClase);
  for(const a of as){
    const t = indices.vigentePorActivo.get(a.id);
    const u = t ? indices.ubicacionPorId.get(t.ubicacion_id) : null;
    resultados.push({ clase:"activo", id:a.id, titulo:`${fmtTag(a)} · ${[a.marca, a.modelo].filter(Boolean).join(" ") || a.tipo || ""}`.trim(), detalle: u ? u.nombre : "Sin ubicación", ubicacionId: u ? u.id : null });
  }
  return resultados;
}

// ---------------------------------------------------------------------------
// Validaciones previas (las mismas reglas que la base; la base es la que manda,
// esto solo evita un viaje a Supabase para un error obvio).
// ---------------------------------------------------------------------------

function resultado(errores){ return { ok: Object.keys(errores).length === 0, errores }; }

export function validarUbicacion({ nombre, tipo, lat, lng } = {}, existentes = [], idActual = null){
  const errores = {};
  const n = String(nombre ?? "").trim();
  if(!n) errores.nombre = "El nombre no puede quedar vacío.";
  else if(existentes.some(u=>u.id !== idActual && claveNombre(u.nombre) === claveNombre(n))) errores.nombre = "Ya existe una ubicación con ese nombre.";
  if(!tipo) errores.tipo = "Elige un tipo.";
  if(!coordenadasValidas(Number(lat), Number(lng))) errores.coordenadas = "Faltan las coordenadas o no son válidas.";
  return resultado(errores);
}

// El chequeo de ciclos en la jerarquía está en mapa-jerarquia.js (validarServidor).
export function validarEquipo({ nombre, ubicacion_id, activo_id, servidor_id, frecuencia_mhz } = {}, equipos = [], idActual = null){
  const errores = {};
  const n = String(nombre ?? "").trim();
  if(!ubicacion_id) errores.ubicacion_id = "Falta la ubicación.";
  if(!n) errores.nombre = "El nombre no puede quedar vacío.";
  else if(equipos.some(e=>e.id !== idActual && e.ubicacion_id === ubicacion_id && claveNombre(e.nombre) === claveNombre(n))) errores.nombre = "Ya hay un equipo con ese nombre en esta ubicación.";
  if(activo_id !== null && activo_id !== undefined && equipos.some(e=>e.id !== idActual && e.activo_id === activo_id)) errores.activo_id = "Ese activo ya está vinculado a otro equipo de radioenlace.";
  if(idActual !== null && servidor_id !== null && servidor_id !== undefined && Number(servidor_id) === idActual) errores.servidor_id = "Un equipo no puede ser su propio servidor.";
  if(frecuencia_mhz !== null && frecuencia_mhz !== undefined && frecuencia_mhz !== "" && !(Number(frecuencia_mhz) > 0)) errores.frecuencia_mhz = "La frecuencia debe ser un número mayor que cero.";
  return resultado(errores);
}

export function validarTipoUbicacion(valor, etiqueta, existentes = []){
  const errores = {};
  if(!String(etiqueta ?? "").trim() || !valor) errores.etiqueta = "La etiqueta no puede quedar vacía.";
  else if(existentes.some(t=>t.valor === valor)) errores.etiqueta = "Ya existe un tipo equivalente a esa etiqueta.";
  return resultado(errores);
}

// Fecha de un movimiento de ubicación: obligatoria, no futura y no anterior a
// la llegada del activo a su ubicación actual (misma regla que el trigger).
export function validarFechaMovimiento(fecha, vigente, hoy = hoyLocalISO()){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || ""))) return "Elige la fecha del movimiento.";
  if(fecha > hoy) return "La fecha no puede ser futura.";
  if(vigente && vigente.desde && fecha < vigente.desde) return `La fecha no puede ser anterior a su llegada a la ubicación actual (${vigente.desde}).`;
  return null;
}

// ---------------------------------------------------------------------------
// Errores de Supabase → mensaje para una persona. Los mensajes que levantan
// los triggers de las migraciones 002/003 ya vienen en español y se muestran
// tal cual (ciclos en la jerarquía, respaldo = servidor principal, etc.).
// ---------------------------------------------------------------------------
const ERRORES_POR_RESTRICCION = [
  ["ubicaciones_nombre_unico", "Ya existe una ubicación con ese nombre."],
  ["ubicaciones_nombre_no_vacio", "El nombre de la ubicación no puede quedar vacío."],
  ["ubicaciones_lat_rango", "La latitud debe estar entre -90 y 90."],
  ["ubicaciones_lng_rango", "La longitud debe estar entre -180 y 180."],
  ["equipos_radioenlace_nombre_unico", "Ya hay un equipo con ese nombre en esta ubicación."],
  ["equipos_radioenlace_nombre_no_vacio", "El nombre del equipo no puede quedar vacío."],
  ["equipos_radioenlace_activo_unico", "Ese activo ya está vinculado a otro equipo de radioenlace."],
  ["equipos_radioenlace_no_es_su_servidor", "Un equipo no puede ser su propio servidor."],
  ["equipos_radioenlace_frecuencia_positiva", "La frecuencia debe ser mayor que cero."],
  ["enlaces_respaldo_par_unico", "Ese servidor ya está entre sus respaldos."],
  ["enlaces_respaldo_distintos", "Un equipo no puede ser su propio respaldo."],
  ["enlaces_respaldo_prioridad_positiva", "La prioridad es un número entero desde 1 (1 = primera opción)."],
  ["historial_ubicacion_un_vigente", "Ese activo ya tiene una ubicación vigente. Recarga el mapa e inténtalo de nuevo."],
  ["historial_ubicacion_fechas", "La fecha de fin no puede ser anterior a la de inicio."],
  ["tipos_ubicacion_pkey", "Ya existe un tipo equivalente a esa etiqueta."],
  // 007: tipos de equipo, redes y atajos
  ["tipos_equipo_red_etiqueta_unica", "Ya hay un tipo de equipo con ese nombre."],
  ["tipos_equipo_red_pkey", "Ya hay un tipo de equipo con ese nombre."],
  ["tipos_equipo_red_etiqueta_valida", "El nombre del tipo no puede quedar vacío (hasta 40 caracteres)."],
  ["redes_nombre_unico", "Ya hay una red con ese nombre."],
  ["redes_nombre_valido", "El nombre de la red no puede quedar vacío (hasta 60 caracteres)."],
  ["redes_color_valido", "Elige un color para la red."],
  ["equipos_radioenlace_tipo_fk", "Ese tipo de equipo ya no existe. Recarga el mapa e inténtalo de nuevo."],
  ["equipos_radioenlace_referencia_valida", "La referencia no puede quedar vacía ni pasar de 60 caracteres."],
  ["atajos_simulacion_nombre_unico", "Ya hay un atajo con ese nombre."],
  ["atajos_simulacion_nombre_valido", "Ponle un nombre al atajo (hasta 60 caracteres)."],
  ["atajos_simulacion_con_equipos", "El atajo necesita al menos un equipo."],
  // 008: medio del enlace
  ["equipos_radioenlace_medio_valido", "El medio tiene que ser cable, fibra óptica o inalámbrico."],
  // 015: SSID y puertos
  ["equipos_radioenlace_ssids_validos", "Revisa los SSID: hasta 8 por equipo, de 1 a 32 bytes cada uno y sin repetir."],
  ["equipos_radioenlace_puerto_unico", "Ese puerto del servidor ya lo usa otro equipo: recarga el mapa y elige otro."],
  ["equipos_radioenlace_puertos_validos", "Los puertos son un número de 1 a 512."],
  ["equipos_radioenlace_puerto_servidor_valido", "El puerto es un número de 1 a 512."],
  // 013: cobertura de los AP e íconos de los tipos de equipo
  ["equipos_radioenlace_radio_cobertura_valido", "El radio de cobertura va en metros, de más de 0 a 20 000."],
  ["equipos_radioenlace_azimut_cobertura_valido", "La dirección de la cobertura va en grados, de 0 a menos de 360."],
  ["equipos_radioenlace_apertura_cobertura_valida", "La apertura de la cobertura va en grados, de más de 0 a 360."],
  ["equipos_radioenlace_sector_con_radio", "Para guardar la dirección o la apertura hace falta el radio de cobertura."],
  ["equipos_radioenlace_sector_con_direccion", "Un sector (apertura menor que 360°) necesita hacia dónde apunta."],
  ["tipos_equipo_red_icono_valido", "El ícono del tipo de equipo tiene que ser un SVG sin scripts ni eventos (hasta 20 000 caracteres)."],
  // 014: modo de red y rangos IP
  ["tipos_equipo_red_modo_valido", "El modo de red del tipo tiene que ser router, bridge, «a elegir» o «no aplica»."],
  ["equipos_radioenlace_modo_valido", "El modo de red del equipo tiene que ser router o bridge (o el de su tipo)."],
  ["redes_rangos_ip_validos", "Una red lleva como mucho 20 rangos IP."],
  // 009: piscinas
  ["piscinas_nombre_unico", "Ya hay una piscina con ese nombre."],
  ["piscinas_nombre_valido", "El nombre de la piscina no puede quedar vacío (hasta 40 caracteres)."],
  ["piscinas_geom_valida", "La forma de la piscina no es válida: necesita al menos tres puntos dentro de rango."],
  ["piscinas_hectareas_validas", "Las hectáreas tienen que ser un número mayor que cero."],
];

export const TEXTO_FALTA_007 = "Falta la migración 007 en Supabase (tipos de equipo, redes y atajos): hay que correr db/migraciones/007_red_tipos_atajos.sql.";
export const TEXTO_FALTA_013 = "Falta la migración 013 en Supabase (íconos de los tipos de equipo y cobertura de los AP): hay que correr db/migraciones/013_iconos_equipo_y_cobertura.sql.";
export const TEXTO_FALTA_014 = "Falta la migración 014 en Supabase (modo de red de los equipos y rangos IP de las redes): hay que correr db/migraciones/014_modo_red_y_rangos_ip.sql.";
export const TEXTO_FALTA_015 = "Falta la migración 015 en Supabase (SSID y puertos de los equipos, eliminar tipos): hay que correr db/migraciones/015_ssid_puertos_y_eliminar_tipos.sql.";

export function traducirErrorMapa(error){
  if(!error) return "Error desconocido.";
  const msg = String(error.message || error);
  const code = String(error.code || "");
  // 014: solo los routers definen red (los triggers traen el equipo o el tipo).
  const soloRouters = msg.match(/equipos_radioenlace_red_solo_routers: «(.*?)» no define red/);
  if(soloRouters) return `«${soloRouters[1]}» no define red: trabaja como bridge (o su tipo no tiene modo de red) y va en la red de su servidor. Para darle otra red, ponlo en modo router.`;
  const modoConRedes = msg.match(/tipos_equipo_red_modo_con_redes: (\d+) equipo\(s\) de tipo «(.*?)» tienen red propia.*? a (\w+)\.?$/);
  if(modoConRedes){
    const [, n, tipo, modo] = modoConRedes;
    const uno = n === "1";
    return `${uno ? "1 equipo" : `${n} equipos`} de tipo «${tipo}» ${uno ? "tiene" : "tienen"} red propia: ${uno ? "ponlo en modo router o quítale" : "ponlos en modo router o quítales"} la red antes de pasar el tipo a «${etiquetaModo(modo) || modo}».`;
  }
  // 015 (v22): los puertos (los triggers traen el equipo) y borrar un tipo en uso sin la 015.
  const puerto = msg.match(/equipos_radioenlace_(?:puerto_fuera|puertos_en_uso): (.*)$/);
  if(puerto) return puerto[1].charAt(0).toUpperCase() + puerto[1].slice(1);
  if(code === "23503" && /update or delete on table "tipos_equipo_red"/i.test(msg)) return "Ese tipo lo usan equipos: para eliminarlo dejándolos sin tipo o pasándolos a otro hace falta la migración 015.";
  if(code === "23503" && /update or delete on table "tipos_ubicacion"/i.test(msg)) return "Ese tipo lo usan ubicaciones: pásalas a otro tipo antes de eliminarlo.";
  if((code === "PGRST204" || code === "42703") && /ssids|puerto_servidor|'puertos'|\.puertos\b|lleva_ssid|tiene_puertos/.test(msg)) return TEXTO_FALTA_015;
  if((code === "PGRST202" || code === "42883") && /eliminar_tipo_(equipo|ubicacion)/.test(msg)) return TEXTO_FALTA_015;
  for(const [restriccion, texto] of ERRORES_POR_RESTRICCION) if(msg.includes(restriccion)) return texto;
  // 014: un rango IP mal escrito (cidr) o, sin la migración, sus columnas.
  if(code === "22P02" && /cidr/i.test(msg)) return "Algún rango IP no es válido: escribe la dirección de la red con su máscara (por ejemplo 10.10.0.0/24).";
  if((code === "PGRST204" || code === "42703") && /modo_red|rangos_ip|hace_radio|lleva_cobertura/.test(msg)) return TEXTO_FALTA_014;
  // 013: sin la migración, PostgREST no conoce las columnas nuevas (antes que la 007, que también mira tipos_equipo_red).
  if((code === "PGRST204" || code === "42703") && /radio_cobertura_m|azimut_cobertura|apertura_cobertura|'icono_svg' column of 'tipos_equipo_red'|tipos_equipo_red\.icono_svg/.test(msg)) return TEXTO_FALTA_013;
  if(/tipos_equipo_red|atajos_simulacion|public\.redes|'redes'|"redes"/.test(msg) || (code === "PGRST204" && /tipo_equipo|red_id|referencia/.test(msg))){
    if(code === "PGRST205" || code === "PGRST204" || code === "42P01" || /Could not find the (table|'\w+' column)|does not exist/i.test(msg)) return TEXTO_FALTA_007;
    if(code === "42501" && /permission denied for (table|relation)/i.test(msg)) return `La base rechazó el acceso: falta el GRANT de la migración 007 (${msg}).`;
    if(code === "23503" && /atajo apunta/i.test(msg)) return "Algún equipo del atajo ya no existe: recarga el mapa e inténtalo de nuevo.";
  }
  if(/piscinas/.test(msg)){
    if(code === "PGRST205" || code === "42P01" || /Could not find the table|does not exist/i.test(msg)) return "Falta la tabla de piscinas en Supabase: hay que correr db/migraciones/009_piscinas.sql.";
    if(code === "42501" && /permission denied for (table|relation)/i.test(msg)) return `La base rechazó el acceso a la tabla de piscinas: falta el GRANT de la migración 009 (${msg}).`;
  }
  if(code === "PGRST204" && /'medio'/.test(msg)) return "Falta la migración 008 en Supabase (medio de los enlaces): hay que correr db/migraciones/008_medio_y_nombres.sql.";
  if(/planos_mapa/.test(msg)){
    if(code === "PGRST205" || code === "42P01" || /Could not find the table|does not exist/i.test(msg)) return "Falta la tabla del plano en Supabase: hay que correr db/migraciones/006_plano_mapa.sql. Mientras tanto la capa Plano funciona, pero el ajuste no se puede guardar.";
    if(code === "42501" && /permission denied for (table|relation)/i.test(msg)) return `La base rechazó el acceso a la tabla del plano: falta el GRANT de la migración 006 (${msg}).`;
    if(code === "23514" && /planos_mapa_esquinas_validas/.test(msg)) return "La posición del plano no es válida (esquinas fuera de rango o alineadas): vuelve a ajustarlo.";
  }
  if(code === "PGRST205" || code === "42P01" || /Could not find the table|does not exist/i.test(msg)){
    return /enlaces_respaldo|servidor_id/.test(msg)
      ? "Falta la jerarquía de radioenlaces en Supabase: hay que correr db/migraciones/003_jerarquia_radioenlaces.sql."
      : "Las tablas del mapa todavía no existen en Supabase: falta correr db/migraciones/002_mapa_ubicaciones_radioenlaces.sql.";
  }
  if(code === "PGRST204" && /servidor_id|banda|frecuencia_mhz/.test(msg)){
    return "Falta la jerarquía de radioenlaces en Supabase: hay que correr db/migraciones/003_jerarquia_radioenlaces.sql.";
  }
  if((code === "PGRST202" || code === "42883") && /equipo_radio_de_activo/.test(msg)){
    return "Falta una función en Supabase: hay que correr db/migraciones/004_permisos_y_fechas.sql.";
  }
  if(code === "23503"){
    if(/update or delete on table "ubicaciones"/i.test(msg)) return "No se puede eliminar: todavía hay equipos o historial de activos que apuntan a esta ubicación. Puedes archivarla.";
    if(/equipos_radioenlace_servidor_fk/.test(msg) && /update or delete/i.test(msg)) return "No se puede eliminar: otros equipos lo tienen como servidor. Asígnales otro servidor primero.";
    return "La operación apunta a un registro que ya no existe. Recarga el mapa e inténtalo de nuevo.";
  }
  if(code === "42501"){
    if(/row-level security/i.test(msg)) return "No tienes permiso para hacer esto (lo bloqueó la política de seguridad de la base).";
    if(/permission denied for (table|relation)/i.test(msg)){
      const migracion = /enlaces_respaldo/.test(msg) ? "003" : "002";
      return `La base rechazó el acceso a la tabla: falta el GRANT de la migración ${migracion} (${msg}).`;
    }
  }
  return msg;
}
