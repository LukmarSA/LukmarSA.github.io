// Pruebas de la lógica del mapa en vivo. Correr: node --test pruebas/
import test from "node:test";
import assert from "node:assert/strict";
import { analizarRed } from "../assets/js/inventario-tecnologico/nucleo/mapa-jerarquia.js";
import { calcularEstadoVivo, emparejar, hace, LATIDO_CLAVE, normalizarMac } from "../assets/js/inventario-tecnologico/nucleo/estado-vivo.js";

const AHORA = new Date("2026-12-15T15:00:00Z");
const min = n=>new Date(AHORA.getTime() - n * 60000).toISOString();
// Router 1 (raíz) ← PtP 2 ← AP 3 ← estaciones 4 y 5;  6 cuelga de 3 y tiene respaldo en 1.
const equipos = [
  { id: 1, nombre: "Router", ubicacion_id: 10, servidor_id: null, ip: "192.168.0.220" },
  { id: 2, nombre: "PtP", ubicacion_id: 11, servidor_id: 1, mac: "aa-bb-cc-00-00-02" },
  { id: 3, nombre: "AP", ubicacion_id: 11, servidor_id: 2, clave_monitor: "torre_ap" },
  { id: 4, nombre: "Est 4", ubicacion_id: 12, servidor_id: 3, ip: "10.10.0.15" },
  { id: 5, nombre: "Est 5", ubicacion_id: 13, servidor_id: 3, ip: "10.10.0.16" },
  { id: 6, nombre: "Est 6", ubicacion_id: 14, servidor_id: 3, ip: "10.10.0.17" },
  { id: 7, nombre: "Sin datos", ubicacion_id: 14, servidor_id: 1 },
];
const ubicaciones = [10, 11, 12, 13, 14].map(id=>({ id, lat: 0, lng: id / 100 }));
const red = analizarRed({ equipos, ubicaciones, respaldos: [{ id: 1, equipo_id: 6, servidor_alternativo_id: 1, prioridad: 1 }] });
const mon = (clave, estado, extra = {})=>({ clave, nombre: clave, estado, actualizado_en: min(1), desde: min(30), ...extra });
const latido = mon(LATIDO_CLAVE, "UP");
const base = [latido, mon("router", "UP", { ip: "192.168.0.220" }), mon("ptp", "UP", { mac: "AA:BB:CC:00:00:02" }), mon("torre_ap", "UP"),
  mon("e4", "UP", { ip: "10.10.0.15" }), mon("e5", "UP", { ip: "10.10.0.16" }), mon("e6", "UP", { ip: "10.10.0.17" })];
const con = cambios=>base.map(m=>cambios[m.clave] ? { ...m, estado: cambios[m.clave] } : m);

test("normalizes MAC formats from Windows, macOS short bytes and plain hex", ()=>{
  assert.equal(normalizarMac("aa-bb-cc-0-0-2"), "AA:BB:CC:00:00:02");
  assert.equal(normalizarMac("aabbcc000002"), "AA:BB:CC:00:00:02");
  assert.equal(normalizarMac("nada"), "");
});

test("matches by monitor key first, then MAC, then IP; one monitor per device", ()=>{
  const p = emparejar(equipos, base);
  assert.equal(p.get(3).clave, "torre_ap");
  assert.equal(p.get(2).clave, "ptp");
  assert.equal(p.get(1).clave, "router");
  assert.equal(p.has(7), false);
  const dos = emparejar([{ id: 1, ip: "1.1.1.1" }, { id: 2, ip: "1.1.1.1" }], [mon("x", "UP", { ip: "1.1.1.1" })]);
  assert.deepEqual([...dos.keys()], [1]);
});

test("everything up: no fallen devices, unlinked devices listed", ()=>{
  const v = calcularEstadoVivo(red, base, AHORA);
  assert.equal(v.vivo, true);
  assert.deepEqual(v.caidosRaiz, []);
  assert.equal(v.porEquipo.get(4).estado, "UP");
  assert.equal(v.porEquipo.get(7).estado, "SIN_DATO");
  assert.deepEqual(v.sinVincular, [7]);
});

test("an AP and everything under it down: only the AP is the root cause", ()=>{
  const v = calcularEstadoVivo(red, con({ torre_ap: "DOWN", e4: "DOWN", e5: "DOWN" }), AHORA);
  assert.deepEqual(v.caidosRaiz, [3]);
  assert.equal(v.sim.estado.get(4).estado, "sin_conexion");
  assert.equal(v.sim.estado.get(6).estado, "respaldo", "device 6 still has service through its backup");
});

test("a device down even though its backup path works is itself fallen", ()=>{
  const v = calcularEstadoVivo(red, con({ torre_ap: "DOWN", e6: "DOWN" }), AHORA);
  assert.deepEqual(v.caidosRaiz, [3, 6]);
  assert.equal(v.sim.estado.get(6).estado, "caido");
});

test("a single station down while its AP is up is a root cause", ()=>{
  const v = calcularEstadoVivo(red, con({ e5: "DOWN" }), AHORA);
  assert.deepEqual(v.caidosRaiz, [5]);
  assert.equal(v.sim.estado.get(4).estado, "servicio");
});

test("heartbeat every minute: live up to 3 min, stale after", ()=>{
  const conLatido = m=>base.map(x=>x.clave === LATIDO_CLAVE ? { ...x, actualizado_en: min(m) } : x);
  assert.equal(calcularEstadoVivo(red, conLatido(2), AHORA).vivo, true);
  assert.equal(calcularEstadoVivo(red, conLatido(4), AHORA).vivo, false);
});

test("stale or missing heartbeat: nothing is painted green", ()=>{
  const viejo = base.map(m=>m.clave === LATIDO_CLAVE ? { ...m, actualizado_en: min(25) } : m);
  const v = calcularEstadoVivo(red, viejo, AHORA);
  assert.equal(v.vivo, false);
  assert.equal(v.sim, null);
  assert.equal(v.porEquipo.get(4).estado, "SIN_DATO");
  assert.match(v.motivo, /Sin datos en vivo desde/);
  assert.match(calcularEstadoVivo(red, base.slice(1), AHORA).motivo, /latido/);
  assert.match(calcularEstadoVivo(red, [], AHORA).motivo, /Todavía no llegan/);
});

test("feeders are summarized, not placed; oldest outage first", ()=>{
  const al = [mon("f1", "UP", { rol: "alimentador" }), mon("f2", "DOWN", { rol: "alimentador", desde: min(5) }),
    mon("f3", "DOWN", { rol: "feedmon", desde: min(50) }), mon("otro", "DOWN", { rol: "ap" })];
  const v = calcularEstadoVivo(red, [...base, ...al], AHORA);
  assert.equal(v.alimentacion.total, 3);
  assert.equal(v.alimentacion.conSenal, 1);
  assert.deepEqual(v.alimentacion.sinSenal.map(m=>m.clave), ["f3", "f2"]);
});

test("relative time in Spanish", ()=>{
  assert.equal(hace(min(0.2), AHORA), "recién");
  assert.equal(hace(min(5), AHORA), "hace 5 min");
  assert.equal(hace(min(180), AHORA), "hace 3 h");
});

test("shows the newest change as the update time, but freshness still depends on the heartbeat", ()=>{
  const recien = con({}).map(m=>m.clave === "e4" ? { ...m, actualizado_en: min(0) } : (m.clave === LATIDO_CLAVE ? { ...m, actualizado_en: min(1) } : m));
  const v = calcularEstadoVivo(red, recien, AHORA);
  assert.equal(v.vivo, true);
  assert.equal(v.ultimoDato.toISOString(), min(0));
  const viejoLatido = recien.map(m=>m.clave === LATIDO_CLAVE ? { ...m, actualizado_en: min(30) } : m);
  assert.equal(calcularEstadoVivo(red, viejoLatido, AHORA).vivo, false);
});

test("ignores the old IP-keyed pool monitors in the feeder summary (their IP changes by DHCP)", ()=>{
  const viejos = [...base,
    mon("sector_piscinas_alimentador_iot_6e9c", "UP", { rol: "alimentador", grupo: "Sector Piscinas" }),
    mon("sector_piscinas_alimentador_iot_00c0_192_168_0_66", "DOWN", { rol: "alimentador", grupo: "Sector Piscinas" }),
    mon("sector_piscinas_feedmon_f567_192_168_0_72", "DOWN", { rol: "feedmon", grupo: "Sector Piscinas" })];
  const v = calcularEstadoVivo(red, viejos, AHORA);
  assert.equal(v.alimentacion.total, 1);
  assert.equal(v.alimentacion.sinSenal.length, 0);
});
