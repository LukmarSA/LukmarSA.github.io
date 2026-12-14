// v22 (3.25, migración 015, pedido y decidido el 7-oct): eliminar un tipo de
// equipo de red o de ubicación sin borrar nada en cascada. Si el tipo se usa,
// se elige al eliminarlo: pasar sus equipos o ubicaciones a otro tipo o (solo
// los equipos) dejarlos sin tipo. Los tipos que usan las cifras del panel no
// se eliminan (la base, eliminar_tipo_equipo y eliminar_tipo_ubicacion,
// tampoco lo deja).

export const TIPOS_EQUIPO_PROTEGIDOS = Object.freeze({
  ptp: "las cifras del panel cuentan los radioenlaces (PtP-R colgados por radio de un PtP-E)",
  estacion: "las cifras del panel cuentan los radioenlaces (PtP-R colgados por radio de un PtP-E)",
  camara: "las cifras del panel cuentan las cámaras",
});
export const TIPOS_UBICACION_PROTEGIDOS = Object.freeze({
  torre: "las cifras del panel cuentan las torres",
});

// clase: "equipo" o "ubicacion". El motivo, o null si se puede eliminar.
export function motivoProtegido(clase, valor){
  const lista = clase === "ubicacion" ? TIPOS_UBICACION_PROTEGIDOS : TIPOS_EQUIPO_PROTEGIDOS;
  return Object.prototype.hasOwnProperty.call(lista, valor) ? lista[valor] : null;
}

// Lo que necesita el diálogo: si se puede, cuántos lo usan y a qué tipos se
// pueden pasar (los activos primero, en su orden).
export function planEliminarTipo({ clase = "equipo", valor, tipos = [], usados = 0 } = {}){
  const motivo = motivoProtegido(clase, valor);
  const destinos = tipos.filter(t=>t.valor !== valor).sort((a, b)=>
    (a.activo === false) - (b.activo === false) || (a.orden || 0) - (b.orden || 0) || String(a.etiqueta).localeCompare(String(b.etiqueta), "es"));
  return { protegido: motivo !== null, motivo, usados, destinos, sinTipo: clase !== "ubicacion" };
}

const cuantos = (clase, n)=>clase === "ubicacion" ? (n === 1 ? "1 ubicación" : `${n} ubicaciones`) : (n === 1 ? "1 equipo" : `${n} equipos`);

// «17 equipos son de este tipo» / «1 ubicación es de este tipo».
export function textoUsados(clase, n){
  return `${cuantos(clase, n)} ${n === 1 ? "es" : "son"} de este tipo.`;
}

// El aviso después de eliminarlo.
export function textoEliminado({ clase = "equipo", etiqueta, n = 0, pasarA = null } = {}){
  if(!n) return `Tipo «${etiqueta}» eliminado.`;
  if(pasarA) return `Tipo «${etiqueta}» eliminado: ${cuantos(clase, n)} ${n === 1 ? "pasó" : "pasaron"} a «${pasarA}».`;
  return `Tipo «${etiqueta}» eliminado: ${cuantos(clase, n)} ${n === 1 ? "quedó" : "quedaron"} sin tipo.`;
}
