// Escrituras del mapa en Supabase. Cada función valida antes (mismas reglas
// que la base, para no gastar un viaje en un error obvio), escribe, y
// recarga los datos del mapa. Los errores de Supabase se traducen a un
// mensaje legible (traducirErrorMapa); el original queda en error.original.
//
// Quién puede qué lo decide la RLS de las migraciones 002/003 (ubicaciones,
// equipos, respaldos y tipos: solo administrador; historial_ubicacion: acción
// "asignar_ubicacion" de la matriz). La UI solo esconde los botones.
import { sb } from "../nucleo/config.js";
import { cargarAtajos, cargarPiscinas, cargarRedes, cargarTiposEquipo, cargarTiposUbicacion, cargarUbicaciones, cargarEquiposRadioenlace, datosNombres, estadoMapa, hayCobertura, hayMedio, hayModoRed, haySsidYPuertos, indicesMapa, redMapa, refrescarDatosMapa, refrescarPlanoMapa, refrescarTiposUbicacion } from "../nucleo/datos-mapa.js";
import { parsearSsids, puertosUsados, validarPuertoServidor, validarPuertos } from "../nucleo/ssid-puertos.js";
import { motivoProtegido } from "../nucleo/eliminar-tipos.js";
import { validarCobertura } from "../nucleo/cobertura.js";
import { defineRed, esModoEquipo, esModoTipo, etiquetaModo, modoEfectivo, planLote, validarRangos } from "../nucleo/modo-red.js";
import { hayCamposConfigurables } from "../nucleo/datos.js";
import { validarSvg } from "../nucleo/svg-seguro.js";
import { numeroHectareas, redondearPunto, validarPiscina } from "../nucleo/piscinas.js";
import { nombreParaGuardar, nombresAutomaticos, slugTipo, validarAtajo, validarRed, validarTipoEquipo } from "../nucleo/mapa-nombres.js";
import { copiarEsquinas, esquinasValidas } from "../nucleo/plano-mapa.js";
import { hoyLocalISO, traducirErrorMapa, validarEquipo, validarFechaMovimiento, validarTipoUbicacion, validarUbicacion } from "../nucleo/mapa-logica.js";
import { esMedio, validarRespaldo, validarServidor } from "../nucleo/mapa-jerarquia.js";
import { slugify } from "../nucleo/opciones-configurables.js";
import { redimensionarImagen } from "./operaciones.js";

// Las fotos de ubicaciones van al mismo bucket público que las de activos
// (sus políticas de Storage ya permiten subir/borrar a cualquier usuario
// autenticado), bajo la carpeta ubicaciones/<id>/ para no mezclarse con las
// carpetas <id>/ de los activos.
export const BUCKET_FOTOS = "fotos-activos";

export class ErrorValidacion extends Error {
  constructor(errores){
    super(Object.values(errores)[0] || "Revisa los datos.");
    this.name = "ErrorValidacion";
    this.errores = errores;
  }
}

function errorAmigable(error){
  const e = new Error(traducirErrorMapa(error));
  e.original = error;
  return e;
}

function exigir(res){
  if(res.error) throw errorAmigable(res.error);
  return res.data;
}

// update/delete bloqueados por RLS no dan error: afectan 0 filas. Con
// .select("id") se sabe si de verdad se aplicaron.
function exigirFilas(res, que){
  const filas = exigir(res) || [];
  if(!filas.length) throw new Error(`No se ${que}: la base no aplicó el cambio (¿sin permiso, o alguien lo borró?). Recarga el mapa.`);
  return filas;
}

function textoOpcional(v){
  const s = String(v ?? "").trim();
  return s ? s : null;
}

// ---------------------------------------------------------------------------
// Tipos de ubicación (mismo mecanismo que crearEstadoOpcion: valor = slug
// inmutable de la etiqueta, orden = máximo + 10)
// ---------------------------------------------------------------------------
// v10: el ícono (icono_svg) existe desde la 012; sin ella no se envía.
// Desde Configuración (sin el mapa abierto) solo se recargan los tipos.
async function recargarTiposUbicacion(){
  if(estadoMapa().cargado) await refrescarDatosMapa();
  else await refrescarTiposUbicacion();
}

function iconoUbicacionParaGuardar(icono_svg){
  const v = validarSvg(icono_svg, { exigirViewBox: true });
  if(!v.ok) throw new ErrorValidacion({ icono_svg: v.error });
  return v.svg || null;
}

export async function crearTipoUbicacion(etiqueta, color, icono_svg = ""){
  const etq = String(etiqueta ?? "").trim();
  const valor = slugify(etq);
  const existentes = cargarTiposUbicacion();
  const v = validarTipoUbicacion(valor, etq, existentes);
  if(!v.ok) throw new ErrorValidacion(v.errores);
  const orden = existentes.length ? Math.max(...existentes.map(t=>t.orden || 0)) + 10 : 10;
  const fila = { valor, etiqueta: etq, color: color || "#57697C", orden };
  const icono = iconoUbicacionParaGuardar(icono_svg);
  if(hayCamposConfigurables()) fila.icono_svg = icono;
  else if(icono) throw new ErrorValidacion({ icono_svg: "Para guardar el ícono de un tipo de ubicación hace falta la migración 012." });
  exigir(await sb.from("tipos_ubicacion").insert(fila));
  await recargarTiposUbicacion();
  return valor;
}

// v10: la etiqueta, el color, el ícono y si se ofrece (activo). El valor
// (la clave) no cambia: lo usan las ubicaciones y el glifo de fábrica.
export async function editarTipoUbicacion(valor, { etiqueta, color, icono_svg, activo } = {}){
  const actual = cargarTiposUbicacion().find(t=>t.valor === valor);
  if(!actual) throw new Error("Ese tipo de ubicación ya no existe. Recarga la página.");
  const parche = {};
  if(etiqueta !== undefined){
    const etq = String(etiqueta ?? "").trim();
    if(!etq) throw new ErrorValidacion({ etiqueta: "La etiqueta no puede quedar vacía." });
    if(cargarTiposUbicacion().some(t=>t.valor !== valor && t.etiqueta.trim().toLowerCase() === etq.toLowerCase())) throw new ErrorValidacion({ etiqueta: "Ya hay otro tipo de ubicación con esa etiqueta." });
    parche.etiqueta = etq;
  }
  if(color !== undefined) parche.color = color || "#57697C";
  if(icono_svg !== undefined){
    const icono = iconoUbicacionParaGuardar(icono_svg);
    if(hayCamposConfigurables()) parche.icono_svg = icono;
    else if(icono) throw new ErrorValidacion({ icono_svg: "Para guardar el ícono de un tipo de ubicación hace falta la migración 012." });
  }
  if(activo !== undefined) parche.activo = !!activo;
  if(!Object.keys(parche).length) return;
  exigirFilas(await sb.from("tipos_ubicacion").update(parche).eq("valor", valor).select("valor"), "guardó el tipo de ubicación");
  await recargarTiposUbicacion();
}

// ---------------------------------------------------------------------------
// Ubicaciones
// ---------------------------------------------------------------------------
function filaUbicacion(c){
  return {
    nombre: String(c.nombre ?? "").trim(),
    tipo: c.tipo,
    lat: Number(c.lat),
    lng: Number(c.lng),
    direccion: textoOpcional(c.direccion),
    notas: textoOpcional(c.notas),
  };
}

export async function crearUbicacion(campos, fotosNuevas = []){
  const fila = filaUbicacion(campos);
  const v = validarUbicacion(fila, cargarUbicaciones(), null);
  if(!v.ok) throw new ErrorValidacion(v.errores);
  const { id } = exigir(await sb.from("ubicaciones").insert(fila).select("id").single());
  const erroresFotos = fotosNuevas.length ? await subirFotos(id, [], fotosNuevas) : [];
  await refrescarDatosMapa();
  return { id, erroresFotos };
}

export async function editarUbicacion(id, campos, { fotosNuevas = [], fotosABorrar = [] } = {}){
  const fila = filaUbicacion(campos);
  const v = validarUbicacion(fila, cargarUbicaciones(), id);
  if(!v.ok) throw new ErrorValidacion(v.errores);
  const actual = cargarUbicaciones().find(u=>u.id === id);
  const fotos = (actual && actual.fotos || []).filter(r=>!fotosABorrar.includes(r));
  exigirFilas(await sb.from("ubicaciones").update(fotosABorrar.length ? { ...fila, fotos } : fila).eq("id", id).select("id"), "guardó la ubicación");
  // Si borrar el archivo falla, queda huérfano en Storage pero la ficha ya no lo muestra.
  if(fotosABorrar.length) await sb.storage.from(BUCKET_FOTOS).remove(fotosABorrar);
  const erroresFotos = fotosNuevas.length ? await subirFotos(id, fotos, fotosNuevas) : [];
  await refrescarDatosMapa();
  return { erroresFotos };
}

async function subirFotos(id, fotosActuales, archivos){
  const fotos = [...fotosActuales];
  const errores = [];
  for(const archivo of archivos){
    try{
      const blob = await redimensionarImagen(archivo, 1600, 0.82);
      const ruta = `ubicaciones/${id}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.jpg`;
      const { error } = await sb.storage.from(BUCKET_FOTOS).upload(ruta, blob, { contentType: "image/jpeg" });
      if(error) throw error;
      fotos.push(ruta);
    }catch(err){
      errores.push(`${archivo.name || "foto"}: ${err.message}`);
    }
  }
  if(fotos.length !== fotosActuales.length) exigir(await sb.from("ubicaciones").update({ fotos }).eq("id", id));
  return errores;
}

export async function establecerUbicacionActiva(id, activa){
  exigirFilas(await sb.from("ubicaciones").update({ activa: !!activa }).eq("id", id).select("id"), activa ? "reactivó la ubicación" : "archivó la ubicación");
  await refrescarDatosMapa();
}

// Una ubicación solo se borra si nunca se usó: sin equipos y sin ningún tramo
// de historial (la FK es RESTRICT a propósito). Si ya se usó, se archiva.
export async function eliminarUbicacion(id){
  const equipos = cargarEquiposRadioenlace().filter(e=>e.ubicacion_id === id).length;
  if(equipos) throw new Error(`No se puede eliminar: tiene ${equipos} equipo(s) de radioenlace. Elimínalos o muévelos primero, o archiva la ubicación.`);
  const { count, error } = await sb.from("historial_ubicacion").select("id", { count: "exact", head: true }).eq("ubicacion_id", id);
  if(error) throw errorAmigable(error);
  if(count) throw new Error(`No se puede eliminar: ${count} registro(s) del historial de activos pasan por esta ubicación. Archívala para ocultarla sin perder ese historial.`);
  const fotos = (cargarUbicaciones().find(u=>u.id === id) || {}).fotos || [];
  exigirFilas(await sb.from("ubicaciones").delete().eq("id", id).select("id"), "eliminó la ubicación");
  if(fotos.length) await sb.storage.from(BUCKET_FOTOS).remove(fotos);
  const s = estadoMapa().seleccion;
  if(s.ubicacionId === id) Object.assign(s, { ubicacionId: null, equipoId: null, activoId: null });
  await refrescarDatosMapa();
}

// ---------------------------------------------------------------------------
// Equipos de radioenlace. Vincular un activo lo mueve solo a la ubicación
// del equipo (trigger de la base), con su tramo en historial_ubicacion.
// servidor_id = servidor activo (NULL = raíz). Banda y frecuencia ya no se
// piden en el formulario: solo se escriben si vienen en los campos (así un
// equipo editado conserva lo que tenía). La base rechaza los ciclos (trigger
// de la 003); aquí se avisa antes para no gastar el viaje.
// ---------------------------------------------------------------------------
function numeroOpcional(v){
  if(v === "" || v === null || v === undefined) return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

function filaEquipo(c){
  const fila = {
    ubicacion_id: Number(c.ubicacion_id),
    nombre: String(c.nombre ?? "").trim(),
    modelo: textoOpcional(c.modelo),
    activo_id: (c.activo_id === "" || c.activo_id === null || c.activo_id === undefined) ? null : Number(c.activo_id),
    notas: textoOpcional(c.notas),
    servidor_id: (c.servidor_id === "" || c.servidor_id === null || c.servidor_id === undefined) ? null : Number(c.servidor_id),
  };
  if("banda" in c) fila.banda = textoOpcional(c.banda);
  if("frecuencia_mhz" in c) fila.frecuencia_mhz = numeroOpcional(c.frecuencia_mhz);
  // 007: solo si el formulario los trae (sin la migración no se envían).
  if("tipo_equipo" in c) fila.tipo_equipo = textoOpcional(c.tipo_equipo);
  if("red_id" in c) fila.red_id = (c.red_id === "" || c.red_id === null || c.red_id === undefined) ? null : Number(c.red_id);
  if("referencia" in c) fila.referencia = textoOpcional(c.referencia);
  // 008: medio del enlace con el servidor (sin servidor no aplica).
  if("medio" in c) fila.medio = fila.servidor_id !== null && esMedio(c.medio) ? c.medio : null;
  // 014 (v17): el modo de red propio (router o bridge; vacío = el de su tipo).
  if("modo_red" in c) fila.modo_red = esModoEquipo(c.modo_red) ? c.modo_red : null;
  // 013 (v15): la cobertura (radio, dirección y apertura), si el formulario la
  // trae; lo escrito se valida en validarFilaEquipo.
  if("radio_cobertura_m" in c){
    const v = validarCobertura({ radio: c.radio_cobertura_m, azimut: c.azimut_cobertura, apertura: c.apertura_cobertura });
    if(v.ok) Object.assign(fila, v.valores);
    else Object.defineProperty(fila, "erroresCobertura", { value: v.errores, enumerable: false }); // no viaja a la base
  }
  // 015 (v22): los SSID (uno por renglón o una lista), cuántos puertos tiene
  // y el puerto de su servidor al que se conecta, si el formulario los trae.
  const errores015 = {};
  if("ssids" in c){
    const v = parsearSsids(c.ssids);
    if(v.ok) fila.ssids = v.ssids; else errores015.ssids = v.errores[0];
  }
  if("puertos" in c){
    const v = validarPuertos(c.puertos);
    if(v.ok) fila.puertos = v.valor; else errores015.puertos = v.error;
  }
  if("puerto_servidor" in c){
    const v = validarPuertoServidor(c.puerto_servidor);
    if(v.ok) fila.puerto_servidor = fila.servidor_id === null ? null : v.valor; else errores015.puerto_servidor = v.error;
  }
  if(Object.keys(errores015).length) Object.defineProperty(fila, "errores015", { value: errores015, enumerable: false }); // no viaja a la base
  return fila;
}

function validarFilaEquipo(fila, idActual){
  const v = validarEquipo(fila, cargarEquiposRadioenlace(), idActual);
  const errores = { ...v.errores, ...(fila.erroresCobertura || {}) };
  if(("radio_cobertura_m" in fila || fila.erroresCobertura) && !hayCobertura()) errores.radio_cobertura_m = "Para guardar la cobertura hace falta la migración 013.";
  if("modo_red" in fila && !hayModoRed()) errores.modo_red = "Para guardar el modo de red hace falta la migración 014.";
  // 015: los SSID y los puertos (la base también los revisa).
  Object.assign(errores, fila.errores015 || {});
  for(const k of ["ssids", "puertos", "puerto_servidor"]){
    if((k in fila || (fila.errores015 && fila.errores015[k])) && !haySsidYPuertos()) errores[k] = "Para guardar los SSID y los puertos hace falta la migración 015.";
  }
  if(haySsidYPuertos() && Number.isInteger(fila.puerto_servidor) && !errores.puerto_servidor){
    const servidor = cargarEquiposRadioenlace().find(e=>e.id === fila.servidor_id);
    const ocupa = puertosUsados(fila.servidor_id, cargarEquiposRadioenlace(), { excluirId: idActual }).get(fila.puerto_servidor);
    if(servidor && Number.isInteger(servidor.puertos) && fila.puerto_servidor > servidor.puertos) errores.puerto_servidor = `«${servidor.nombre}» tiene ${servidor.puertos} puertos: no hay puerto ${fila.puerto_servidor}.`;
    else if(ocupa) errores.puerto_servidor = `El puerto ${fila.puerto_servidor} de «${servidor ? servidor.nombre : "su servidor"}» ya lo usa «${ocupa.nombre}».`;
  }
  if(haySsidYPuertos() && idActual && Number.isInteger(fila.puertos) && !errores.puertos){
    const usados = puertosUsados(idActual, cargarEquiposRadioenlace());
    const mayor = usados.size ? Math.max(...usados.keys()) : 0;
    if(mayor > fila.puertos) errores.puertos = `Se usa el puerto ${mayor} («${usados.get(mayor).nombre}»): no puede quedar con ${fila.puertos} puertos.`;
  }
  // 014: solo los routers definen red (la base también lo revisa).
  if(hayModoRed() && fila.red_id !== null && fila.red_id !== undefined && !errores.red_id){
    const actual = idActual ? cargarEquiposRadioenlace().find(e=>e.id === idActual) : null;
    const valorTipo = "tipo_equipo" in fila ? fila.tipo_equipo : (actual ? actual.tipo_equipo : null);
    const tipo = valorTipo ? (cargarTiposEquipo().find(t=>t.valor === valorTipo) || { valor: valorTipo }) : null;
    const modo = modoEfectivo({ modo_red: "modo_red" in fila ? fila.modo_red : (actual ? actual.modo_red : null) }, tipo);
    if(!defineRed(modo)) errores.red_id = modo === "bridge"
      ? "Un bridge va en la red de su servidor: para darle otra red, ponlo en modo router."
      : "Su tipo no tiene modo de red: va en la red de su servidor. Para darle otra red, ponlo en modo router.";
  }
  const errorServidor = validarServidor(redMapa(), idActual, fila.servidor_id);
  if(errorServidor && !errores.servidor_id) errores.servidor_id = errorServidor;
  if(Number.isNaN(fila.frecuencia_mhz)) errores.frecuencia_mhz = "La frecuencia debe ser un número mayor que cero.";
  if(Object.keys(errores).length) throw new ErrorValidacion(errores);
}

export async function crearEquipo(campos){
  const fila = filaEquipo(campos);
  validarFilaEquipo(fila, null);
  const { id } = exigir(await sb.from("equipos_radioenlace").insert(fila).select("id").single());
  await refrescarDatosMapa();
  return id;
}

// Si el servidor nuevo era uno de sus respaldos, la base quita esa fila de
// respaldo (quedó promovido a principal).
export async function editarEquipo(id, campos){
  const fila = filaEquipo(campos);
  validarFilaEquipo(fila, id);
  exigirFilas(await sb.from("equipos_radioenlace").update(fila).eq("id", id).select("id"), "guardó el equipo");
  await refrescarDatosMapa();
}

// No se puede borrar un equipo que todavía es servidor de otros (la FK es NO
// ACTION): hay que reasignar sus clientes antes. Sus respaldos (los suyos y
// los que otros tenían apuntando a él) se borran con él. Si tenía un activo
// vinculado, el activo se queda en esta ubicación hasta que alguien lo mueva.
export async function eliminarEquipo(id){
  const clientes = cargarEquiposRadioenlace().filter(e=>e.servidor_id === id);
  if(clientes.length) throw new Error(`No se puede eliminar: ${clientes.length === 1 ? `«${clientes[0].nombre}» lo tiene` : `${clientes.length} equipos lo tienen`} como servidor. Asígnales otro servidor primero.`);
  exigirFilas(await sb.from("equipos_radioenlace").delete().eq("id", id).select("id"), "eliminó el equipo");
  const m = estadoMapa();
  if(m.seleccion.equipoId === id) m.seleccion.equipoId = null;
  m.simulacion.caidos = m.simulacion.caidos.filter(x=>x !== id);
  m.expandidos = m.expandidos.filter(x=>x !== id);
  await refrescarDatosMapa();
}

// ---------------------------------------------------------------------------
// Respaldos (enlaces_respaldo): a qué servidores puede conmutar un equipo si
// pierde el suyo, por prioridad (1 = primera opción).
// ---------------------------------------------------------------------------
function filaRespaldo(c){
  return {
    equipo_id: Number(c.equipo_id),
    servidor_alternativo_id: (c.servidor_alternativo_id === "" || c.servidor_alternativo_id === null || c.servidor_alternativo_id === undefined) ? null : Number(c.servidor_alternativo_id),
    prioridad: Number(c.prioridad),
    notas: textoOpcional(c.notas),
  };
}

export async function crearRespaldo(campos){
  const fila = filaRespaldo(campos);
  const v = validarRespaldo(fila, redMapa(), null);
  if(!v.ok) throw new ErrorValidacion(v.errores);
  const { id } = exigir(await sb.from("enlaces_respaldo").insert(fila).select("id").single());
  await refrescarDatosMapa();
  return id;
}

export async function editarRespaldo(id, campos){
  const fila = filaRespaldo(campos);
  const v = validarRespaldo(fila, redMapa(), id);
  if(!v.ok) throw new ErrorValidacion(v.errores);
  exigirFilas(await sb.from("enlaces_respaldo").update({ servidor_alternativo_id: fila.servidor_alternativo_id, prioridad: fila.prioridad, notas: fila.notas }).eq("id", id).select("id"), "guardó el respaldo");
  await refrescarDatosMapa();
}

export async function eliminarRespaldo(id){
  exigirFilas(await sb.from("enlaces_respaldo").delete().eq("id", id).select("id"), "quitó el respaldo");
  await refrescarDatosMapa();
}

// ---------------------------------------------------------------------------
// Activos ↔ ubicaciones (historial_ubicacion). Mover = un INSERT: el trigger
// cierra el tramo vigente con la fecha del nuevo.
// ---------------------------------------------------------------------------

// Asigna (o mueve) varios activos a una ubicación en una sola inserción.
// Los que no pueden moverse por aquí se omiten con su motivo, en vez de hacer
// fallar a todos: los que ya están ahí, los que son un equipo de radioenlace
// instalado en otra ubicación (se mueven editando el equipo) y los que
// llegaron a su ubicación actual después de la fecha elegida.
export async function asignarActivosAUbicacion(activoIds, ubicacionId, { fecha = hoyLocalISO(), notas = null } = {}){
  if(!estadoMapa().cargado) await refrescarDatosMapa();
  const indices = indicesMapa();
  const filas = [];
  const omitidos = [];
  for(const id of activoIds){
    const vigente = indices.vigentePorActivo.get(id);
    const equipo = indices.equipoPorActivo.get(id);
    if(vigente && vigente.ubicacion_id === ubicacionId){ omitidos.push({ id, motivo: "ya está en esta ubicación" }); continue; }
    if(equipo && equipo.ubicacion_id !== ubicacionId){ omitidos.push({ id, motivo: `es el equipo de radioenlace «${equipo.nombre}»; se mueve editando ese equipo` }); continue; }
    const errorFecha = validarFechaMovimiento(fecha, vigente);
    if(errorFecha){ omitidos.push({ id, motivo: errorFecha }); continue; }
    filas.push({ activo_id: id, ubicacion_id: ubicacionId, desde: fecha, notas: textoOpcional(notas) });
  }
  if(filas.length) exigir(await sb.from("historial_ubicacion").insert(filas));
  await refrescarDatosMapa();
  return { asignados: filas.length, omitidos };
}

// Deja al activo sin ubicación: cierra su tramo vigente con esa fecha.
export async function quitarActivoDeUbicacion(activoId, fecha = hoyLocalISO()){
  if(!estadoMapa().cargado) await refrescarDatosMapa();
  const indices = indicesMapa();
  const vigente = indices.vigentePorActivo.get(activoId);
  if(!vigente) throw new Error("Ese activo no tiene una ubicación vigente.");
  const equipo = indices.equipoPorActivo.get(activoId);
  if(equipo && equipo.ubicacion_id === vigente.ubicacion_id) throw new Error(`Es el equipo de radioenlace «${equipo.nombre}»: desvincúlalo del equipo antes de sacarlo de esta ubicación.`);
  const errorFecha = validarFechaMovimiento(fecha, vigente);
  if(errorFecha) throw new Error(errorFecha);
  exigirFilas(await sb.from("historial_ubicacion").update({ hasta: fecha }).eq("id", vigente.id).is("hasta", null).select("id"), "quitó la ubicación");
  await refrescarDatosMapa();
}

// ---------------------------------------------------------------------------
// Capa "Plano" (migración 006): guardar dónde va el plano sobre el mapa. Solo
// administrador (RLS). Si no hay fila (tabla vacía), se crea con la imagen y
// el calce original del plano que trae la app.
// ---------------------------------------------------------------------------
export async function guardarAjustePlano(plano, esquinas){
  if(!esquinasValidas(esquinas)) throw new Error("La posición del plano no es válida: vuelve a ajustarlo.");
  if(plano && plano.error) throw errorAmigable(plano.error);
  const columnas = "id, esquinas, actualizado_en";
  const res = plano && plano.id
    ? await sb.from("planos_mapa").update({ esquinas: copiarEsquinas(esquinas) }).eq("id", plano.id).select(columnas)
    : await sb.from("planos_mapa").insert({
        nombre: plano.nombre,
        imagen: plano.imagen,
        ancho_px: plano.ancho_px,
        alto_px: plano.alto_px,
        esquinas: copiarEsquinas(esquinas),
        esquinas_originales: copiarEsquinas(plano.esquinasOriginales || esquinas),
        activo: true,
      }).select(columnas);
  exigirFilas(res, "guardó el ajuste del plano");
  return refrescarPlanoMapa();
}

// ---------------------------------------------------------------------------
// Red de la finca (migración 007): redes, tipos de equipo y atajos. Solo el
// administrador (RLS). Cada escritura recarga los datos del mapa (los nombres
// automáticos dependen de los tipos).
// ---------------------------------------------------------------------------
function exigirValido(v){ if(!v.ok) throw new ErrorValidacion(v.errores); }
const siguienteOrden = filas=>filas.length ? Math.max(...filas.map(f=>Number(f.orden) || 0)) + 10 : 10;

// 014 (v17): los rangos IP de una red (texto con comas o espacios, o una
// lista). undefined = no se tocan. Sin la 014 no se pueden guardar.
function rangosParaGuardar(rangos){
  if(rangos === undefined) return undefined;
  const v = validarRangos(Array.isArray(rangos) ? rangos.join(", ") : rangos);
  if(!v.ok) throw new ErrorValidacion({ rangos_ip: v.errores[0] });
  if(!hayModoRed()){
    if(!v.rangos.length) return undefined;
    throw new ErrorValidacion({ rangos_ip: "Para guardar los rangos IP hace falta la migración 014." });
  }
  return v.rangos;
}

export async function crearRed({ nombre, color, rangos }){
  exigirValido(validarRed({ nombre, color }, cargarRedes()));
  const rangos_ip = rangosParaGuardar(rangos);
  const { id } = exigir(await sb.from("redes").insert({ nombre: nombre.trim(), color, orden: siguienteOrden(cargarRedes()), ...(rangos_ip && rangos_ip.length ? { rangos_ip } : {}) }).select("id").single());
  await refrescarDatosMapa();
  return id;
}

export async function editarRed(id, { nombre, color, activa, rangos }){
  exigirValido(validarRed({ nombre, color }, cargarRedes(), id));
  const parche = { nombre: nombre.trim(), color };
  if(activa !== undefined) parche.activa = !!activa;
  const rangos_ip = rangosParaGuardar(rangos);
  if(rangos_ip !== undefined) parche.rangos_ip = rangos_ip;
  exigirFilas(await sb.from("redes").update(parche).eq("id", id).select("id"), "guardó la red");
  await refrescarDatosMapa();
}

export async function eliminarRed(id){
  exigirFilas(await sb.from("redes").delete().eq("id", id).select("id"), "eliminó la red");
  await refrescarDatosMapa();
}

export async function crearTipoEquipo({ etiqueta, genero }){
  const v = validarTipoEquipo({ etiqueta, genero }, cargarTiposEquipo());
  exigirValido(v);
  exigir(await sb.from("tipos_equipo_red").insert({ valor: v.valor || slugTipo(etiqueta), etiqueta: etiqueta.trim(), genero, orden: siguienteOrden(cargarTiposEquipo()) }).select("valor").single());
  await refrescarDatosMapa();
  return v.valor;
}

export async function editarTipoEquipo(valor, { etiqueta, genero, activo, icono_svg, modo_red, hace_radio, lleva_cobertura, lleva_ssid, tiene_puertos }){
  const actual = cargarTiposEquipo().find(t=>t.valor === valor);
  if(!actual) throw new Error("Ese tipo de equipo ya no existe. Recarga el mapa.");
  const parche = {};
  if(etiqueta !== undefined || genero !== undefined){
    const etq = etiqueta !== undefined ? etiqueta : actual.etiqueta;
    const gen = genero !== undefined ? genero : actual.genero;
    exigirValido(validarTipoEquipo({ etiqueta: etq, genero: gen }, cargarTiposEquipo(), valor));
    parche.etiqueta = String(etq).trim(); parche.genero = gen;
  }
  if(activo !== undefined) parche.activo = !!activo;
  // 013 (v15): el ícono del tipo (vacío = el de fábrica). Con viewBox, como
  // los de las ubicaciones: se dibuja a otro tamaño en el tooltip.
  if(icono_svg !== undefined){
    const v = validarSvg(icono_svg, { exigirViewBox: true });
    if(!v.ok) throw new ErrorValidacion({ icono_svg: v.error });
    if(!hayCobertura()) throw new ErrorValidacion({ icono_svg: "Para guardar el ícono de un tipo de equipo hace falta la migración 013." });
    parche.icono_svg = v.svg || null;
  }
  // 014 (v17): el modo de red de fábrica del tipo, si hace radio y si lleva
  // cobertura. Solo viaja lo que cambia.
  if(modo_red !== undefined || hace_radio !== undefined || lleva_cobertura !== undefined){
    if(!hayModoRed()) throw new ErrorValidacion({ modo_red: "Para guardar el modo de red de un tipo hace falta la migración 014." });
  }
  if(modo_red !== undefined && modo_red !== actual.modo_red){
    if(!esModoTipo(modo_red)) throw new ErrorValidacion({ modo_red: "Elige el modo de red del tipo." });
    // Pasar a bridge o «no aplica» no puede dejar equipos de este tipo (sin modo propio) con red propia (la base también lo revisa).
    if(modo_red === "bridge" || modo_red === "no_aplica"){
      const conRed = cargarEquiposRadioenlace().filter(e=>e.tipo_equipo === valor && !esModoEquipo(e.modo_red) && e.red_id !== null && e.red_id !== undefined);
      if(conRed.length) throw new ErrorValidacion({ modo_red: `${conRed.length === 1 ? `«${conRed[0].nombre}» tiene` : `${conRed.length} equipos de este tipo tienen`} red propia: ${conRed.length === 1 ? "ponlo en modo router o quítale" : "ponlos en modo router o quítales"} la red antes de pasar el tipo a «${etiquetaModo(modo_red)}».` });
    }
    parche.modo_red = modo_red;
  }
  if(hace_radio !== undefined && !!hace_radio !== actual.hace_radio) parche.hace_radio = !!hace_radio;
  if(lleva_cobertura !== undefined && !!lleva_cobertura !== actual.lleva_cobertura) parche.lleva_cobertura = !!lleva_cobertura;
  // 015 (v22): si pide los SSID y si tiene puertos.
  if((lleva_ssid !== undefined || tiene_puertos !== undefined) && !haySsidYPuertos()) throw new ErrorValidacion({ lleva_ssid: "Para guardar «Lleva SSID» y «Tiene puertos» hace falta la migración 015." });
  if(lleva_ssid !== undefined && !!lleva_ssid !== !!actual.lleva_ssid) parche.lleva_ssid = !!lleva_ssid;
  if(tiene_puertos !== undefined && !!tiene_puertos !== !!actual.tiene_puertos) parche.tiene_puertos = !!tiene_puertos;
  if(!Object.keys(parche).length) return;
  exigirFilas(await sb.from("tipos_equipo_red").update(parche).eq("valor", valor).select("valor"), "guardó el tipo de equipo");
  await refrescarDatosMapa();
}

// v22 (3.25, migración 015): eliminar un tipo. Nada se borra en cascada: lo
// que usa el tipo pasa al tipo pasarA o (solo los equipos, con pasarA vacío)
// queda sin tipo. La base lo hace todo junto (eliminar_tipo_equipo y
// eliminar_tipo_ubicacion). Sin la 015 solo se elimina un tipo que nada usa.
// Devuelve cuántos equipos o ubicaciones tenía.
const sinFuncion = error=>error && (error.code === "PGRST202" || error.code === "42883");

export async function eliminarTipoEquipo(valor, { pasarA = null } = {}){
  const actual = cargarTiposEquipo().find(t=>t.valor === valor);
  if(!actual) throw new Error("Ese tipo de equipo ya no existe. Recarga el mapa.");
  const motivo = motivoProtegido("equipo", valor);
  if(motivo) throw new ErrorValidacion({ tipo: `«${actual.etiqueta}» no se puede eliminar: ${motivo}.` });
  if(pasarA !== null && (pasarA === valor || !cargarTiposEquipo().some(t=>t.valor === pasarA))) throw new ErrorValidacion({ pasar_a: "Elige a qué tipo pasar sus equipos." });
  const usados = cargarEquiposRadioenlace().filter(e=>e.tipo_equipo === valor).length;
  let n;
  if(haySsidYPuertos()) n = exigir(await sb.rpc("eliminar_tipo_equipo", { p_valor: valor, p_pasar_a: pasarA }));
  else {
    if(usados) throw new ErrorValidacion({ tipo: `${usados === 1 ? "1 equipo es" : `${usados} equipos son`} de tipo «${actual.etiqueta}»: para pasarlos a otro tipo o dejarlos sin tipo al eliminarlo hace falta la migración 015. Mientras tanto, cámbiales el tipo con «Asignar a varios equipos…».` });
    exigirFilas(await sb.from("tipos_equipo_red").delete().eq("valor", valor).select("valor"), "eliminó el tipo de equipo");
    n = 0;
  }
  await refrescarDatosMapa();
  return Number(n) || 0;
}

export async function eliminarTipoUbicacion(valor, { pasarA = null } = {}){
  const actual = cargarTiposUbicacion().find(t=>t.valor === valor);
  if(!actual) throw new Error("Ese tipo de ubicación ya no existe. Recarga la página.");
  const motivo = motivoProtegido("ubicacion", valor);
  if(motivo) throw new ErrorValidacion({ tipo: `«${actual.etiqueta}» no se puede eliminar: ${motivo}.` });
  if(pasarA !== null && (pasarA === valor || !cargarTiposUbicacion().some(t=>t.valor === pasarA))) throw new ErrorValidacion({ pasar_a: "Elige a qué tipo pasar sus ubicaciones." });
  const res = await sb.rpc("eliminar_tipo_ubicacion", { p_valor: valor, p_pasar_a: pasarA });
  let n;
  if(res.error && sinFuncion(res.error)){
    // Sin la 015: solo si ninguna ubicación lo usa (la base no deja borrarlo en uso).
    const { count, error } = await sb.from("ubicaciones").select("id", { count: "exact", head: true }).eq("tipo", valor);
    if(error) throw errorAmigable(error);
    if(count) throw new ErrorValidacion({ tipo: `${count === 1 ? "1 ubicación es" : `${count} ubicaciones son`} de tipo «${actual.etiqueta}»: para pasarlas a otro tipo al eliminarlo hace falta la migración 015. Mientras tanto, cámbiales el tipo desde su editor.` });
    exigirFilas(await sb.from("tipos_ubicacion").delete().eq("valor", valor).select("valor"), "eliminó el tipo de ubicación");
    n = 0;
  } else n = exigir(res);
  await recargarTiposUbicacion();
  return Number(n) || 0;
}

export async function crearAtajo({ nombre, equipos }){
  exigirValido(validarAtajo({ nombre, equipos }, cargarAtajos()));
  const { id } = exigir(await sb.from("atajos_simulacion").insert({ nombre: nombre.trim(), equipos, orden: siguienteOrden(cargarAtajos()) }).select("id").single());
  await refrescarDatosMapa();
  return id;
}

export async function editarAtajo(id, { nombre, equipos }){
  const actual = cargarAtajos().find(a=>a.id === id);
  const lista = equipos === undefined ? (actual ? actual.equipos : []) : equipos;
  exigirValido(validarAtajo({ nombre, equipos: lista }, cargarAtajos(), id));
  const parche = { nombre: nombre.trim() };
  if(equipos !== undefined) parche.equipos = equipos;
  exigirFilas(await sb.from("atajos_simulacion").update(parche).eq("id", id).select("id"), "guardó el atajo");
  await refrescarDatosMapa();
}

export async function eliminarAtajo(id){
  exigirFilas(await sb.from("atajos_simulacion").delete().eq("id", id).select("id"), "eliminó el atajo");
  await refrescarDatosMapa();
}

// ---------------------------------------------------------------------------
// Asignación en lote (007): tipo y/o red para varios equipos a la vez.
// cambios = { tipo_equipo?, red_id?, modo_red? }: solo viaja lo que se cambia
// (red_id null = quitar la red; modo_red null = el de su tipo, con la 014).
// Devuelve { cambiados, sinLaRed, dejanRed } (ids; ver planLote).
//   * Con la 008 (o si el tipo no cambia): un solo UPDATE; los nombres los
//     pone al día la base. Con la 014, un UPDATE por grupo de equipos con el
//     mismo cambio: un bridge (o un tipo sin modo) no se queda con red propia.
//   * Sin la 008 y con cambio de tipo: un UPDATE por equipo, en orden de id,
//     con su nombre automático (así no choca con el índice único de nombres).
// ---------------------------------------------------------------------------
export async function asignarEnLote(ids, cambios = {}){
  const lista = [...new Set((ids || []).map(Number))].filter(Number.isFinite).sort((a, b)=>a - b);
  if(!lista.length) throw new Error("Elige al menos un equipo.");
  const parche = {};
  if("tipo_equipo" in cambios) parche.tipo_equipo = textoOpcional(cambios.tipo_equipo);
  if("red_id" in cambios) parche.red_id = cambios.red_id === null || cambios.red_id === "" || cambios.red_id === undefined ? null : Number(cambios.red_id);
  if("modo_red" in cambios){
    if(!hayModoRed()) throw new Error("Para cambiar el modo de red hace falta la migración 014.");
    parche.modo_red = esModoEquipo(cambios.modo_red) ? cambios.modo_red : null;
  }
  if(!Object.keys(parche).length) throw new Error(hayModoRed() ? "Elige qué cambiar: el tipo, el modo de red o la red." : "Elige qué cambiar: el tipo, la red o los dos.");
  if("tipo_equipo" in parche && !parche.tipo_equipo) throw new Error("Elige el tipo de equipo (el nombre automático lo necesita).");
  if(parche.tipo_equipo && !cargarTiposEquipo().some(t=>t.valor === parche.tipo_equipo)) throw new Error("Ese tipo de equipo ya no existe. Recarga el mapa.");
  if(parche.red_id !== undefined && parche.red_id !== null && !cargarRedes().some(r=>r.id === parche.red_id)) throw new Error("Esa red ya no existe. Recarga el mapa.");
  const existentes = new Set(cargarEquiposRadioenlace().map(e=>e.id));
  const faltan = lista.filter(id=>!existentes.has(id));
  if(faltan.length) throw new Error("Algún equipo ya no existe. Recarga el mapa.");

  if(hayModoRed()){
    const plan = planLote(cargarEquiposRadioenlace(), lista, parche, cargarTiposEquipo());
    let cambiados = 0;
    try{
      for(const g of plan.grupos) cambiados += exigirFilas(await sb.from("equipos_radioenlace").update(g.parche).in("id", g.ids).select("id"), "aplicó el cambio").length;
    }catch(err){
      await refrescarDatosMapa().catch(()=>{});
      if(cambiados) err.message = `${err.message} Se alcanzaron a cambiar ${cambiados} de ${lista.length}.`;
      throw err;
    }
    await refrescarDatosMapa();
    return { cambiados, sinLaRed: plan.sinLaRed, dejanRed: plan.dejanRed };
  }
  if(hayMedio() || !("tipo_equipo" in parche)){
    const filas = exigirFilas(await sb.from("equipos_radioenlace").update(parche).in("id", lista).select("id"), "aplicó el cambio");
    await refrescarDatosMapa();
    return { cambiados: filas.length, sinLaRed: [], dejanRed: [] };
  }
  // Sin la 008: copia local que se va poniendo al día equipo por equipo.
  const copia = cargarEquiposRadioenlace().map(e=>({ ...e }));
  const alDia = ()=>{
    const nombres = nombresAutomaticos(datosNombres(copia.map(e=>({ ...e, nombre: e.nombre_guardado ?? e.nombre }))));
    for(const e of copia) e.nombre = nombres.get(e.id) ?? e.nombre_guardado ?? e.nombre;
  };
  let hechos = 0;
  try{
    for(const id of lista){
      const e = copia.find(x=>x.id === id);
      const fila = { ...e, ...parche };
      const nombre = nombreParaGuardar(fila, datosNombres(copia), id) || e.nombre_guardado || e.nombre;
      exigirFilas(await sb.from("equipos_radioenlace").update({ ...parche, nombre }).eq("id", id).select("id"), "aplicó el cambio");
      Object.assign(e, parche, { nombre_guardado: nombre });
      alDia();
      hechos++;
    }
  }catch(err){
    await refrescarDatosMapa().catch(()=>{});
    if(hechos) err.message = `${err.message} Se alcanzaron a cambiar ${hechos} de ${lista.length}.`;
    throw err;
  }
  await refrescarDatosMapa();
  return { cambiados: hechos, sinLaRed: [], dejanRed: [] };
}

// ---------------------------------------------------------------------------
// Piscinas (migración 009): solo el administrador (RLS). Solo viaja lo que
// se cambia (el editor de vértices manda solo los puntos).
// ---------------------------------------------------------------------------
function filaPiscina(c){
  const f = {};
  if("nombre" in c) f.nombre = String(c.nombre ?? "").trim();
  if("sector" in c) f.sector = textoOpcional(c.sector);
  if("hectareas" in c) f.hectareas = numeroHectareas(c.hectareas);
  if("puntos" in c) f.puntos = (c.puntos || []).map(redondearPunto);
  if("notas" in c) f.notas = textoOpcional(c.notas);
  if("revisar" in c) f.revisar = !!c.revisar;
  if("fuente" in c) f.fuente = c.fuente;
  return f;
}

export async function crearPiscina(campos){
  const fila = filaPiscina({ fuente: "manual", ...campos });
  exigirValido(validarPiscina(fila, cargarPiscinas()));
  const { id } = exigir(await sb.from("piscinas").insert({ ...fila, orden: siguienteOrden(cargarPiscinas()) }).select("id").single());
  await refrescarDatosMapa();
  return id;
}

export async function editarPiscina(id, campos){
  const actual = cargarPiscinas().find(p=>p.id === id);
  if(!actual) throw new Error("Esa piscina ya no existe. Recarga el mapa.");
  const fila = filaPiscina(campos);
  exigirValido(validarPiscina({ ...actual, ...fila }, cargarPiscinas(), id));
  exigirFilas(await sb.from("piscinas").update(fila).eq("id", id).select("id"), "guardó la piscina");
  await refrescarDatosMapa();
}

export async function eliminarPiscina(id){
  exigirFilas(await sb.from("piscinas").delete().eq("id", id).select("id"), "eliminó la piscina");
  await refrescarDatosMapa();
}
