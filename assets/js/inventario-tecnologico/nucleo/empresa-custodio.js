// v22: la empresa del custodio de cada tramo (historial_custodia.empresa_custodio).
// La columna la creó la persona en la base real con una regla CHECK: Lukmar,
// EQ Soluciones o Provexpo, y vacía = sin indicar. La migración 016 la documenta
// y hace que f_cambiar_custodio la reciba. Si se agrega otra empresa a esa
// regla, se agrega también acá (es el único lugar de la app con la lista).
//
// Lógica pura: sin DOM ni Supabase.

export const EMPRESAS_CUSTODIO = ["Lukmar", "EQ Soluciones", "Provexpo"];

// Valor del filtro de la tabla para «sin empresa» (también los activos sin custodio).
export const SIN_EMPRESA = "__sin_empresa__";
export const TEXTO_SIN_EMPRESA = "Sin indicar";

// "" o solo espacios = sin empresa (null). Lo demás, sin espacios a los lados.
export function normalizarEmpresa(valor){
  if(valor === null || valor === undefined) return null;
  const t = String(valor).trim();
  return t === "" ? null : t;
}

export function empresaValida(valor){
  const n = normalizarEmpresa(valor);
  return n === null || EMPRESAS_CUSTODIO.includes(n);
}

// Las opciones de la lista del formulario: las de la regla y, si el tramo
// trae otra (por ejemplo, una que se quitó de la regla después), también esa,
// para no borrarla sin querer al guardar.
export function opcionesEmpresa(actual){
  const n = normalizarEmpresa(actual);
  return n === null || EMPRESAS_CUSTODIO.includes(n) ? [...EMPRESAS_CUSTODIO] : [...EMPRESAS_CUSTODIO, n];
}

// La empresa del custodio vigente de un activo (null sin custodio o sin empresa).
export function empresaDelActivo(a){
  return a && a.custodio ? normalizarEmpresa(a.custodio.empresa_custodio) : null;
}

export function claveEmpresaCustodio(a){
  return empresaDelActivo(a) ?? SIN_EMPRESA;
}

export function etiquetaClaveEmpresa(clave){
  return clave === SIN_EMPRESA ? TEXTO_SIN_EMPRESA : clave;
}

// Orden de las opciones del filtro: las de la regla en su orden, después las
// demás por nombre y al final «Sin indicar».
export function ordenarClavesEmpresa(claves){
  const pos = c=>{
    if(c === SIN_EMPRESA) return [2, ""];
    const i = EMPRESAS_CUSTODIO.indexOf(c);
    return i >= 0 ? [0, String(i).padStart(3, "0")] : [1, c];
  };
  return [...new Set(claves)].sort((x, y)=>{
    const [gx, kx] = pos(x), [gy, ky] = pos(y);
    return gx - gy || kx.localeCompare(ky, "es");
  });
}

// «Cargo · Empresa», sin separadores de más si falta alguno.
export function cargoYEmpresa(cargo, empresa){
  return [cargo, normalizarEmpresa(empresa)].map(x=>(x === null || x === undefined) ? "" : String(x).trim()).filter(Boolean).join(" · ");
}

// PostgREST responde PGRST202 cuando no hay una función con esos parámetros
// (la base sin la 016 no conoce p_empresa_custodio).
export function esFuncionSinParametro(error){
  if(!error) return false;
  if(error.code === "PGRST202") return true;
  return /could not find the function/i.test(String(error.message || "")) && /p_empresa_custodio/.test(String(error.message || "") + String(error.details || "") + String(error.hint || ""));
}

// La columna no existe (base sin la columna y sin la 016): 42703 al leer,
// PGRST204 al escribir.
export function esColumnaEmpresaFaltante(error){
  if(!error || (error.code !== "42703" && error.code !== "PGRST204")) return false;
  const m = String(error.message || "");
  return m === "" || /empresa_custodio/.test(m);
}

// La regla de la base rechazó la empresa (23514).
export function textoErrorEmpresa(error){
  if(error && error.code === "23514" && /empresa_custodio/.test(String(error.message || "")))
    return `La base no acepta esa empresa: solo ${EMPRESAS_CUSTODIO.join(", ")} o sin indicar.`;
  return null;
}
