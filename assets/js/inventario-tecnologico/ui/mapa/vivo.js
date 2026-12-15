// Mapa en vivo (migración 016): lo que se muestra en el panel y la barra.
// La lógica (emparejar, causa raíz, alimentadores) está en nucleo/estado-vivo.js.
import { esc } from "../../nucleo/helpers.js";
import { hace } from "../../nucleo/estado-vivo.js";

const P = "inventario-tecnologico-";
const hora = d=>new Date(d).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" });
const plural = (n, uno, varios)=>`${n} ${n === 1 ? uno : varios}`;

// Estado de un equipo en vivo: up | down | arrastre | sin (sin dato o sin vincular).
export function estadoVivoEquipo(ctx, id){
  const v = ctx.vivo;
  if(!v || !v.vivo) return "sin";
  const pe = v.porEquipo.get(id);
  if(!pe || pe.estado === "SIN_DATO") return "sin";
  if(v.caidosRaiz.includes(id)) return "down";
  const st = v.sim && v.sim.estado.get(id);
  if(st && !st.conectado) return "arrastre";
  return pe.estado === "DOWN" ? "down" : "up";
}

const TITULO_PUNTO = { up: "Responde", down: "No responde", arrastre: "Sin conexión: se cayó un equipo de arriba", sin: "Sin dato en vivo" };
export function puntoVivo(ctx, e){
  if(!ctx.vivo) return "";
  const s = estadoVivoEquipo(ctx, e.id);
  return `<span class="${P}vivo-punto ${P}vivo-${s}" title="${TITULO_PUNTO[s]}" aria-label="${TITULO_PUNTO[s]}"></span>`;
}

export function htmlVivoEquipo(ctx, e){
  const v = ctx.vivo;
  if(!v) return "";
  const pe = v.porEquipo.get(e.id) || {};
  const m = pe.monitor;
  const ident = [m && m.ip ? `IP ${esc(m.ip)}` : (e.ip ? `IP ${esc(e.ip)}` : ""), m && m.mac ? `MAC ${esc(m.mac)}` : (e.mac ? `MAC ${esc(e.mac)}` : "")].filter(Boolean).join(" · ");
  let texto;
  if(!m){
    texto = v.sinVincular.includes(e.id)
      ? "<strong>Sin vincular:</strong> falta su IP, su MAC o la clave del monitor para verlo en vivo."
      : `<strong>Sin monitor:</strong> ni la sonda ni Uptime Kuma vigilan ${ident || "este equipo"} todavía.`;
    return `<div class="${P}vivo-equipo ${P}vivo-sin">${texto}</div>`;
  }
  if(!v.vivo) return `<div class="${P}vivo-equipo ${P}vivo-sin"><strong>Sin datos en vivo.</strong> Último estado conocido: ${m.estado === "UP" ? "respondía" : "no respondía"} (${esc(hace(m.actualizado_en))}).</div>`;
  const s = estadoVivoEquipo(ctx, e.id);
  if(s === "up") texto = `<strong>Responde</strong> ${esc(hace(m.desde))}${ident ? ` · ${ident}` : ""}`;
  else if(s === "down") texto = `<strong>No responde</strong> desde las ${hora(m.desde)} (${esc(hace(m.desde))})${ident ? ` · ${ident}` : ""}. Es una causa raíz: lo que cuelga de él queda sin conexión.`;
  else texto = `<strong>Sin conexión</strong> porque se cayó un equipo de arriba en su camino${ident ? ` · ${ident}` : ""}.`;
  return `<div class="${P}vivo-equipo ${P}vivo-${s}">${texto}</div>`;
}

// Tarjeta del panel: estado general, causas raíz, alimentadores y últimos cambios.
export function htmlResumenVivo(ctx){
  const v = ctx.vivo;
  if(!v) return "";
  const nombre = id=>{ const e = ctx.red.equipoPorId.get(id); return e ? e.nombre : `Equipo ${id}`; };
  const ubic = id=>{ const e = ctx.red.equipoPorId.get(id); const u = e ? ctx.red.ubicacionPorId.get(e.ubicacion_id) : null; return u ? u.nombre : ""; };
  const arrastre = v.sim ? [...v.sim.estado.values()].filter(st=>st.estado === "sin_conexion").length : 0;
  const al = v.alimentacion;
  const cab = v.vivo
    ? `<span class="${P}vivo-badge"><span class="${P}vivo-latido" aria-hidden="true"></span>En vivo</span><span class="${P}mapa-muted">actualizado ${esc(hace(v.ultimoDato))}</span>`
    : `<span class="${P}vivo-badge ${P}vivo-badge-off">Sin datos en vivo</span><span class="${P}mapa-muted">${esc(v.motivo)}</span>`;
  const caidos = v.caidosRaiz.map(id=>{
    const m = (v.porEquipo.get(id) || {}).monitor;
    return `<li><button type="button" class="${P}mapa-enlace-texto" data-accion="seleccionar-equipo-mapa" data-id="${id}"><span class="${P}vivo-punto ${P}vivo-down"></span>${esc(nombre(id))}</button> <span class="${P}mapa-muted">${esc(ubic(id))}${m ? ` · desde las ${hora(m.desde)}` : ""}</span></li>`;
  }).join("");
  const sinSenal = al.sinSenal.slice(0, 12).map(m=>`<li><span class="${P}vivo-punto ${P}vivo-down"></span>${esc(m.nombre)} <span class="${P}mapa-muted">${[m.ip, m.mac].filter(Boolean).map(esc).join(" · ")} · desde las ${hora(m.desde)}</span></li>`).join("")
    + (al.sinSenal.length > 12 ? `<li class="${P}mapa-muted">y ${al.sinSenal.length - 12} más</li>` : "");
  const eventos = (ctx.eventosVivo || []).slice(0, 8).map(ev=>`<li><span class="${P}vivo-hora">${hora(ev.ocurrido_en)}</span><span class="${P}vivo-punto ${P}vivo-${ev.estado === "UP" ? "up" : "down"}"></span>${esc(ev.nombre)} <span class="${P}mapa-muted">${ev.estado === "UP" ? "volvió" : "se cayó"}</span></li>`).join("");
  return `<section class="${P}vivo-card${v.vivo && v.caidosRaiz.length ? ` ${P}vivo-card-alerta` : ""}" aria-live="polite">
    <div class="${P}vivo-cab">${cab}</div>
    ${v.vivo ? `<div class="${P}vivo-cifras">
      <div><span class="${P}vivo-num ${v.caidosRaiz.length ? `${P}vivo-num-down` : `${P}vivo-num-up`}">${v.caidosRaiz.length}</span><span>${v.caidosRaiz.length === 1 ? "caído" : "caídos"}</span></div>
      <div><span class="${P}vivo-num ${arrastre ? `${P}vivo-num-arrastre` : ""}">${arrastre}</span><span>sin conexión por arrastre</span></div>
      ${al.total ? `<div><span class="${P}vivo-num ${al.sinSenal.length ? `${P}vivo-num-down` : `${P}vivo-num-up`}">${al.conSenal}/${al.total}</span><span>alimentadores con señal</span></div>` : ""}
    </div>` : ""}
    ${v.vivo && caidos ? `<div class="${P}vivo-sub">Caídos (causa raíz)</div><ul class="${P}vivo-lista">${caidos}</ul>` : ""}
    ${v.vivo && sinSenal ? `<details class="${P}vivo-det" open><summary>${plural(al.sinSenal.length, "alimentador sin señal", "alimentadores sin señal")}</summary><ul class="${P}vivo-lista">${sinSenal}</ul></details>` : ""}
    ${eventos ? `<details class="${P}vivo-det"><summary>Últimos cambios</summary><ul class="${P}vivo-lista ${P}vivo-eventos">${eventos}</ul></details>` : ""}
    ${v.sinVincular.length ? `<div class="${P}mapa-muted ${P}vivo-nota">${plural(v.sinVincular.length, "equipo todavía no tiene", "equipos todavía no tienen")} IP ni MAC: salen en gris.</div>` : ""}
  </section>`;
}
