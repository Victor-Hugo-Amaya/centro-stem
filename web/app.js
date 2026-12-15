/* Ruta STEM 0.1 · Centro STEM
 * Todo corre en el navegador: lee window.DATOS (generado por scripts/web.py desde data/*.yaml
 * y el escáner semanal), calcula las recomendaciones con el motor de docs/02 §7 y guarda las
 * respuestas sólo en este dispositivo si la persona lo pide.
 */
(function () {
  "use strict";
  const D = window.DATOS;
  const Q = D.cuestionario;
  const CLAVE = "rutastem.v1";
  const HOY = D.generado;
  const $ = (s, r = document) => r.querySelector(s);
  const byId = (lista) => Object.fromEntries(lista.map((x) => [x.id, x]));
  const FAM = byId(D.familias), CERT = byId(D.certificaciones), OPO = byId(D.oportunidades);
  const HERR = byId(Q.herramientas), AREA = byId(Q.areas_previas), NIVEL = byId(Q.niveles);
  const EDAD = byId(Q.edades), OBJ = byId(Q.objetivos), PRES = byId(Q.presupuestos);

  /* ---------------- utilidades ---------------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Prosa del catálogo: cambia identificadores (car-…, cert-…) por su nombre legible
  const NOMBRES = Object.fromEntries([...D.familias, ...D.carreras, ...D.bachilleratos, ...D.certificaciones, ...D.preparacion, ...D.oportunidades]
    .map((x) => [x.id, x.nombre]).concat(Object.entries(D.organizaciones).map(([k, v]) => [k, v.nombre])));
  const t = (s) => esc(String(s ?? "").replace(/\b(?:fam|car|bach|cert|prep|opo|org)-[a-z0-9-]+/g, (id) => NOMBRES[id] || id));
  const url = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "#");
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fecha = (f) => { if (!f) return "sin fecha"; const [y, m, d] = String(f).slice(0, 10).split("-"); return `${+d}-${MESES[+m - 1]}-${y}`; };
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const org = (id) => (D.organizaciones[id] || {}).nombre || "";
  const fuente = (x) => x.fuente_url ? `<span class="src"><a href="${url(x.fuente_url)}" target="_blank" rel="noopener">Fuente</a> · verificado el ${esc(fecha(x.fecha_verificacion))}</span>` : "";
  const ESTADO_TXT = { abierta: "Abierta", permanente: "Permanente", recurrente: "Recurrente", por_confirmar: "Por confirmar", cerrada: "Cerrada" };
  const DEMANDA_TXT = { muy_alta: "Demanda muy alta", alta: "Demanda alta", media: "Demanda media", descenso: "Demanda en descenso" };
  const TIPO_VAC = { practicas: "Prácticas", vacante_entrada: "Entrada", otra: "Vacante" };

  /* ---------------- formulario ---------------- */
  const form = $("#cuestionario");
  const opciones = (sel, lista, vacio) => {
    $(sel).innerHTML = (vacio ? `<option value="">${esc(vacio)}</option>` : "") +
      lista.map((o) => `<option value="${esc(o.id ?? o)}">${esc(o.nombre ?? o)}</option>`).join("");
  };
  opciones("#c1", Q.edades, "Elige una opción");
  opciones("#c2", Q.estados, "Elige una opción");
  opciones("#c3", Q.niveles, "Elige una opción");
  opciones("#c4", Q.objetivos, "Elige una opción");
  opciones("#c5", Q.horas);
  opciones("#c6", Q.presupuestos);
  opciones("#ingles", Q.ingles);
  opciones("#b2", Q.areas_previas);
  const chips = (sel, lista, nombre) => {
    $(sel).innerHTML = lista.map((o) => `<label class="chip"><input type="checkbox" name="${nombre}" value="${esc(o.id)}">${esc(o.nombre)}</label>`).join("");
  };
  chips("#actividades", Q.actividades, "actividades");
  chips("#problemas", Q.problemas, "problemas");
  chips("#extracurriculares", Q.extracurriculares, "extracurriculares");
  chips("#roles_objetivo", Q.roles_objetivo, "roles_objetivo");
  chips("#herramientas", Q.herramientas, "herramientas");
  chips("#certificaciones_actuales", D.certificaciones.filter((c) => !c.transversal), "certificaciones_actuales");

  // Límite de selección en los grupos con data-max
  form.addEventListener("change", (e) => {
    const grupo = e.target.closest("[data-max]");
    if (grupo) {
      const max = +grupo.dataset.max;
      const marcadas = grupo.querySelectorAll("input:checked").length;
      grupo.querySelectorAll("input").forEach((i) => { i.disabled = !i.checked && marcadas >= max; i.parentElement.classList.toggle("lim", i.disabled); });
    }
    visibilidad();
    if ($("#recordar").checked) guardar();
  });

  function leer() {
    const fd = new FormData(form);
    const p = {};
    for (const k of ["rango_edad", "estado", "nivel", "objetivo", "horas_semana", "presupuesto_6m", "ingles", "area_actual", "anios_experiencia", "modalidad"]) p[k] = fd.get(k) || "";
    for (const k of ["actividades", "problemas", "extracurriculares", "roles_objetivo", "herramientas", "certificaciones_actuales"]) p[k] = fd.getAll(k);
    return p;
  }
  function escribir(p) {
    for (const [k, v] of Object.entries(p)) {
      if (Array.isArray(v)) form.querySelectorAll(`input[name="${k}"]`).forEach((i) => { i.checked = v.includes(i.value); });
      else if (form.elements[k]) form.elements[k].value = v;
    }
    form.querySelectorAll("[data-max]").forEach((g) => g.dispatchEvent(new Event("change", { bubbles: true })));
  }
  function ruta(p) { return (OBJ[p.objetivo] || {}).ruta || ""; }
  function etapa(p) { return (NIVEL[p.nivel] || {}).etapa || ""; }
  function visibilidad() {
    const p = leer(), r = ruta(p);
    $("#ruta-a").hidden = r !== "estudiante";
    $("#ruta-b").hidden = r !== "cambio_carrera";
    $("#inventario").hidden = !(r === "cambio_carrera" || (r === "estudiante" && etapa(p) === "universidad"));
  }

  /* ---------------- almacenamiento local ---------------- */
  function guardar() {
    try { localStorage.setItem(CLAVE, JSON.stringify({ guardado: new Date().toISOString(), respuestas: leer() })); $("#aviso-guardado").textContent = "Guardado en este navegador."; } catch (e) { /* modo privado */ }
  }
  function borrar() {
    try { localStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
    form.reset(); visibilidad();
    $("#aviso-guardado").textContent = "Se borraron tus respuestas de este navegador.";
    $("#resultados").innerHTML = `<div class="empty">Tus respuestas se borraron. Puedes empezar de nuevo.</div>`;
  }
  $("#recordar").addEventListener("change", (e) => { if (e.target.checked) guardar(); else { try { localStorage.removeItem(CLAVE); } catch (x) { /* nada */ } $("#aviso-guardado").textContent = "No se guardará nada."; } });

  /* ---------------- motor de recomendación (docs/02 §7) ---------------- */
  function rangoEdad(p) { return EDAD[p.rango_edad] || { min: 18, max: 99 }; }
  function aptaEdad(pub, p) {
    if (!pub) return true;
    const e = rangoEdad(p);
    return !((pub.edad_max != null && pub.edad_max < e.min) || (pub.edad_min != null && pub.edad_min > e.max));
  }
  function aptoNivel(pub, p) {
    if (!pub || !pub.nivel || !pub.nivel.length) return true;
    const et = etapa(p);
    const mapa = { secundaria: ["secundaria"], bachillerato: ["bachillerato"], universidad: ["universidad", "tsu"] };
    if (ruta(p) === "cambio_carrera") return pub.nivel.some((n) => n === "universidad" || n === "tsu") && ["superior_en_curso"].includes(p.nivel);
    return pub.nivel.some((n) => (mapa[et] || []).includes(n));
  }
  const costoUSD = (c) => (c.costo && c.costo.monto != null ? (c.costo.moneda === "MXN" ? c.costo.monto / 18 : c.costo.monto) : null);

  function oportunidadesDe(fam, p) {
    const certsFam = new Set(D.certificaciones.filter((c) => (c.familias || []).includes(fam)).map((c) => c.id));
    return D.oportunidades.filter((o) => {
      if (o.estado === "cerrada") return false;
      const deFam = (o.familias || []).includes(fam) || (o.aplica_a || []).some((c) => certsFam.has(c));
      const general = !(o.familias || []).length && !(o.aplica_a || []).length;
      return (deFam || general) && aptaEdad(o.publico, p) && aptoNivel(o.publico, p);
    });
  }
  function preparacionDe(fam, p) {
    return D.preparacion.filter((x) => (x.familias || []).includes(fam) && x.convocatoria?.estado !== "cerrada" && aptaEdad(x.publico, p));
  }
  function certificacionesDe(fam, p) {
    const tiene = new Set(p.certificaciones_actuales);
    return D.certificaciones.filter((c) => (c.familias || []).includes(fam) && !tiene.has(c.id))
      .sort((a, b) => a.nivel_escalera - b.nivel_escalera || (costoUSD(a) ?? 1e9) - (costoUSD(b) ?? 1e9));
  }

  function calcular(p) {
    const r = ruta(p), menor = rangoEdad(p).max < 18;
    const tope = (PRES[p.presupuesto_6m] || { max_usd: 0 }).max_usd;
    const pts = {}, motivos = {};
    D.familias.forEach((f) => { pts[f.id] = 0; motivos[f.id] = []; });
    const suma = (lista, seleccion, peso, etiqueta) => {
      lista.filter((o) => seleccion.includes(o.id)).forEach((o) => (o.familias || []).forEach((f) => { pts[f] += peso; motivos[f].push(`${etiqueta}: ${o.nombre}`); }));
    };
    let ajuste = {};
    if (r === "estudiante") {
      suma(Q.actividades, p.actividades, 1, "Te gusta");
      suma(Q.problemas, p.problemas, 1, "Quieres resolver");
      const max = Math.max(...Object.values(pts));
      D.familias.forEach((f) => { ajuste[f.id] = max > 0 ? Math.round((pts[f.id] / max) * 100) : 50; });
    } else {
      const roles = p.roles_objetivo.filter((x) => x !== "no_se");
      suma(Q.roles_objetivo, roles, 1, "Tu meta");
      const area = AREA[p.area_actual];
      D.familias.forEach((f) => {
        let a = pts[f.id] > 0 ? 100 : 0;
        if (!a && area && (area.afines || []).includes(f.id)) { a = roles.length ? 40 : 70; motivos[f.id].push(`Tu experiencia en ${area.nombre} da ventaja`); }
        const req = Q.herramientas.filter((h) => (h.familias || []).includes(f.id));
        const tiene = req.filter((h) => p.herramientas.includes(h.id));
        if (req.length && tiene.length) { a = Math.min(100, a + Math.round((tiene.length / req.length) * 30)); motivos[f.id].push(`Ya usas ${tiene.map((h) => h.nombre).join(", ")}`); }
        ajuste[f.id] = a;
      });
    }
    const w = Q.pesos, wTot = w.demanda + w.ajuste + w.accesibilidad;
    const filas = D.familias.map((f) => {
      const prep = preparacionDe(f.id, p), opos = oportunidadesDe(f.id, p).filter((o) => (o.familias || []).includes(f.id));
      const gratis = prep.some((x) => x.costo_participante === 0) || opos.some((o) => o.costo_participante === 0);
      const certs = menor ? [] : certificacionesDe(f.id, p);
      const alcanzable = certs.some((c) => costoUSD(c) != null && costoUSD(c) <= tope);
      const acc = gratis ? 100 : alcanzable ? 70 : 40;
      const accTxt = gratis ? "Hay programas u oportunidades gratuitas para tu edad" : alcanzable ? "Hay certificaciones dentro de tu presupuesto" : "Las opciones disponibles superan tu presupuesto: revisa vías de ahorro";
      const total = Math.round((w.demanda * f.puntaje_demanda + w.ajuste * ajuste[f.id] + w.accesibilidad * acc) / wTot);
      return { fam: f, total, demanda: f.puntaje_demanda, ajuste: ajuste[f.id], acc, accTxt, motivos: motivos[f.id] };
    }).sort((a, b) => b.total - a.total || b.ajuste - a.ajuste);
    // Las 3 mejores, más cualquier familia que la persona eligió explícitamente como meta
    const elegidas = new Set(Q.roles_objetivo.filter((o) => p.roles_objetivo.includes(o.id)).flatMap((o) => o.familias));
    const top = filas.filter((x, i) => i < 3 || elegidas.has(x.fam.id));
    return { filas, top, menor, tope, r };
  }

  /* ---------------- vistas ---------------- */
  let estado = null, famActiva = null, pestana = "estudiar";

  function vistaFamilia(x, w) {
    const f = x.fam;
    const barra = (n, v) => `<span>${n}</span><span class="b"><i style="width:${v}%"></i></span><span class="n">${v}</span>`;
    return `<article class="card">
      <div><h3>${esc(f.nombre)}</h3><div class="meta"><span class="tag">${esc(DEMANDA_TXT[f.nivel_demanda] || f.nivel_demanda)}</span>${(f.roles_ejemplo || []).slice(0, 3).map(esc).join(" · ")}</div></div>
      <span class="score" title="Puntaje de 0 a 100">${x.total}</span>
      <p class="why">${t(f.descripcion || "")}</p>
      <div class="desglose" aria-label="Desglose del puntaje">${barra("Demanda", x.demanda)}${barra("Ajuste contigo", x.ajuste)}${barra("Accesibilidad", x.acc)}<span>Señal regional</span><span class="hint">pendiente (versión 0.2)</span><span></span></div>
      <p class="why"><strong>Por qué aparece:</strong> ${x.motivos.length ? esc(x.motivos.join("; ")) : "por su nivel de demanda en México"}. ${esc(x.accTxt)}.</p>
      ${f.advertencia ? `<p class="note warnbox">${t(f.advertencia)}</p>` : ""}
      <p class="why">${fuente(f)}</p>
    </article>`;
  }

  function pintar() {
    const p = estado.p, res = estado.res;
    const w = Q.pesos, wTot = w.demanda + w.ajuste + w.accesibilidad;
    const pct = (v) => Math.round((v / wTot) * 100);
    const lista = res.top.map((x) => vistaFamilia(x, w)).join("");
    const tabs = [["estudiar", "Qué estudiar"], ["certs", "Certificaciones"], ["opos", "Becas y oportunidades"], ["vacantes", "Vacantes"]];
    if (!$("#inventario").hidden) tabs.push(["semaforo", "Semáforo de habilidades"]);
    if (res.r === "cambio_carrera") tabs.shift();
    if (!tabs.some((t) => t[0] === pestana)) pestana = tabs[0][0];
    $("#resultados").innerHTML = `
      <h2 class="res">Familias recomendadas</h2>
      <p class="hint">Puntaje = ${pct(w.demanda)} % demanda + ${pct(w.ajuste)} % ajuste contigo + ${pct(w.accesibilidad)} % accesibilidad. Los pesos son una hipótesis inicial que se calibrará con resultados reales; la señal regional se agregará en la versión 0.2.</p>
      ${res.menor ? `<p class="okbox">Como eres menor de edad, no mostramos vacantes de empleo: sólo programas educativos, retos y voluntariados aptos para tu edad. Comparte estos resultados con tu familia y tu orientador escolar.</p>` : ""}
      <div class="list">${lista}</div>
      <details><summary class="hint">Ver las ${res.filas.length} familias ordenadas</summary><div class="tbl"><table class="arco"><thead><tr><th>Familia</th><th>Puntaje</th><th>Demanda</th><th>Ajuste</th><th>Accesibilidad</th></tr></thead><tbody>
      ${res.filas.map((x) => `<tr><td>${esc(x.fam.nombre)}</td><td>${x.total}</td><td>${x.demanda}</td><td>${x.ajuste}</td><td>${x.acc}</td></tr>`).join("")}</tbody></table></div></details>
      <h2 class="res">Explora una familia</h2>
      <div class="fams" role="group" aria-label="Familia">${res.top.map((x) => `<button type="button" data-fam="${esc(x.fam.id)}" aria-pressed="${x.fam.id === famActiva}">${esc(x.fam.nombre)}</button>`).join("")}</div>
      <div class="tabs" role="tablist">${tabs.map(([k, n]) => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${k === pestana}">${n}</button>`).join("")}</div>
      <section id="detalle" class="list"></section>
      <div class="box"><h2>Tus datos</h2>
        <p class="hint">Tus respuestas no salen de este navegador. Puedes descargar tu resultado (para llevarlo con tu orientador) o borrar todo.</p>
        <div class="row"><button class="btn ghost small" type="button" id="descargar">Descargar mi resultado (JSON)</button><button class="btn danger small" type="button" id="borrar">Borrar mis respuestas</button></div></div>`;
    $("#detalle").innerHTML = detalle(famActiva, pestana);
  }

  function detalle(fam, tab) {
    const p = estado.p, res = estado.res, f = FAM[fam];
    if (tab === "estudiar") return estudiar(f, p);
    if (tab === "certs") return certificaciones(f, p, res);
    if (tab === "opos") return oportunidades(f, p);
    if (tab === "vacantes") return vacantes(f, p, res);
    if (tab === "semaforo") return semaforo(f, p);
    return "";
  }

  function estudiar(f, p) {
    const et = etapa(p);
    if (et === "secundaria") {
      const b = D.bachilleratos.filter((x) => (x.familias || []).includes(f.id));
      return (b.length ? b.map((x) => `<article class="card"><div><h3>${esc(x.nombre)}</h3><div class="meta">${t(x.titulo || "")}</div></div><span></span><p class="note">${t(x.nota || "")}</p><p class="why">${fuente(x)}</p></article>`).join("")
        : `<div class="empty">Aún no hay bachilleratos registrados para esta familia. Un bachillerato general también te deja abierta esta ruta.</div>`) + subareas(f);
    }
    if (et === "bachillerato") {
      const c = D.carreras.filter((x) => (x.familias || []).includes(f.id));
      return (c.length ? c.map((x) => {
        const i = x.imco || {};
        return `<article class="card"><div><h3>${esc(x.nombre)}</h3><div class="meta">${i.ingreso_mensual_mxn ? `<span>Ingreso promedio: $${Number(i.ingreso_mensual_mxn).toLocaleString("es-MX")} al mes</span>` : ""}${i.desempleo_pct != null ? `<span>Desempleo: ${i.desempleo_pct} %</span>` : ""}${i.informalidad_pct != null ? `<span>Informalidad: ${i.informalidad_pct} %</span>` : ""}</div></div><span></span>
          <p class="note">${t(x.nota || "")}</p><p class="why">${fuente(x)} · Datos de IMCO, Compara Carreras.</p></article>`;
      }).join("") : `<div class="empty">Aún no hay carreras registradas para esta familia.</div>`) + subareas(f);
    }
    return subareas(f) + `<p class="hint">Para quien ya estudia o terminó una carrera, el siguiente paso suele ser prácticas o servicio social y una primera certificación: revisa las otras pestañas.</p>`;
  }
  function subareas(f) {
    if (!(f.subareas || []).length) return "";
    return `<article class="card"><div><h3>Especialidades dentro de ${esc(f.nombre)}</h3></div><span></span><ul class="sub">${f.subareas.map((s) => `<li><strong>${esc(s.nombre)}</strong>: ${esc(s.que_hace || "")}${(s.roles_entrada || []).length ? `. Puestos de entrada: ${esc(s.roles_entrada.join(", "))}` : ""}${(s.herramientas || []).length ? `. Herramientas: ${esc(s.herramientas.join(", "))}` : ""}.</li>`).join("")}</ul></article>`;
  }

  function tarjetaCert(c, res) {
    const usd = costoUSD(c);
    const costo = c.costo || {};
    const monto = costo.monto == null ? "Costo no publicado" : costo.monto === 0 ? "Gratuita" : `${costo.monto} ${esc(costo.moneda)}${costo.periodicidad ? " " + esc(costo.periodicidad) : ""}`;
    const fuera = usd != null && usd > res.tope;
    const vias = (c.vias_ahorro || []).map((id) => OPO[id]).filter((o) => o && o.estado !== "cerrada");
    const niveles = { 1: "Fundamentos", 2: "Asociado", 3: "Especialidad" };
    return `<article class="card">
      <div><a class="title" href="${url(c.fuente_url)}" target="_blank" rel="noopener">${esc(c.nombre)}</a>
      <div class="meta"><span class="tag t-certificacion">${esc(niveles[c.nivel_escalera] || "")}</span><span>${esc(org(c.organizacion))}</span>${c.opcional ? "<span>Opcional</span>" : ""}${c.idioma_es === false ? "<span>Examen sin versión en español</span>" : ""}</div></div>
      <span class="score">${monto}</span>
      ${costo.verificado === false ? `<p class="note warnbox">El costo no está confirmado en la página oficial. ${t(costo.nota || "")}</p>` : ""}
      ${fuera ? `<p class="note">Supera tu presupuesto de 6 meses.${vias.length ? " Revisa las vías de ahorro." : ""}</p>` : ""}
      <p class="why">${c.no_caduca ? "No caduca." : c.vigencia_meses ? `Vigencia: ${c.vigencia_meses} meses.` : "Vigencia sin confirmar."} ${t(c.renovacion || "")} ${c.duracion ? "Duración: " + esc(c.duracion) + "." : ""}</p>
      ${vias.length ? `<p class="why"><strong>Vías de ahorro:</strong> ${vias.map((o) => `<a href="${url(o.fuente_url)}" target="_blank" rel="noopener">${esc(o.nombre)}</a> (${esc(ESTADO_TXT[o.estado] || o.estado)})`).join("; ")}</p>` : ""}
      ${c.evidencia ? `<p class="why"><strong>Evidencia:</strong> ${t(c.evidencia)}</p>` : ""}
      ${c.advertencia ? `<p class="note warnbox">${t(c.advertencia)}</p>` : ""}
      <p class="why">${fuente(c)}</p></article>`;
  }
  function certificaciones(f, p, res) {
    if (etapa(p) === "secundaria" || res.menor && etapa(p) !== "bachillerato") return `<div class="empty">En secundaria conviene enfocarse en elegir bachillerato y en retos o clubes. Las certificaciones aparecen a partir del bachillerato.</div>`;
    let certs = certificacionesDe(f.id, p);
    if (res.menor) certs = certs.filter((c) => c.nivel_escalera === 1);
    if (p.presupuesto_6m === "nada") {
      const conVia = (c) => (c.vias_ahorro || []).some((id) => OPO[id] && OPO[id].estado !== "cerrada");
      certs.sort((a, b) => (costoUSD(a) === 0 ? 0 : conVia(a) ? 1 : 2) - (costoUSD(b) === 0 ? 0 : conVia(b) ? 1 : 2));
    }
    const trans = D.certificaciones.filter((c) => c.transversal && !(c.tema === "ingles" && p.ingles === "avanzado"));
    return `<p class="hint">Ordenadas como escalera: fundamentos, asociado y especialidad.${p.presupuesto_6m === "nada" ? " Como indicaste que sólo buscas opciones gratuitas, primero aparecen las que tienen voucher, beca o descuento vigente." : ""}</p>
      ${certs.length ? certs.map((c) => tarjetaCert(c, res)).join("") : `<div class="empty">Aún no hay certificaciones en el catálogo para esta familia${res.menor ? " aptas para tu nivel" : ""}. Centro STEM las investiga en la revisión mensual.</div>`}
      <h3>Para cualquier familia</h3>${trans.map((c) => tarjetaCert(c, res)).join("")}`;
  }

  function oportunidades(f, p) {
    const prep = preparacionDe(f.id, p);
    const tiposFav = new Set(Q.extracurriculares.filter((e) => p.extracurriculares.includes(e.id)).flatMap((e) => e.tipos));
    const opos = oportunidadesDe(f.id, p).sort((a, b) => (tiposFav.has(b.tipo) - tiposFav.has(a.tipo)) || (a.estado === "abierta" ? -1 : 0) - (b.estado === "abierta" ? -1 : 0));
    const card = (o, tipo, est, extra) => `<article class="card">
      <div><a class="title" href="${url(o.fuente_url)}" target="_blank" rel="noopener">${esc(o.nombre)}</a>
      <div class="meta"><span class="tag t-${tipo === "curso" ? "curso" : "voluntariado"}">${esc(tipo)}</span><span class="tag st-${esc(est)}">${esc(ESTADO_TXT[est] || est)}</span><span>${esc(org(o.organizacion))}</span>${o.fecha_cierre ? `<span>Cierra: ${esc(fecha(o.fecha_cierre))}</span>` : ""}</div></div>
      <span class="score">${o.costo_participante === 0 ? "Gratis" : o.costo_participante ? "$" + esc(o.costo_participante) : "Ver costo"}</span>
      <p class="note">${t(extra || "")}</p>
      ${est === "por_confirmar" ? `<p class="why">Sin convocatoria confirmada al ${esc(fecha(o.fecha_verificacion))}: verifica en la fuente antes de planear.</p>` : ""}
      ${o.publico && o.publico.nota ? `<p class="why">${t(o.publico.nota)}</p>` : ""}
      <p class="why">${fuente(o)}</p></article>`;
    const html = prep.map((x) => card(x, "curso", x.convocatoria?.estado || "por_confirmar", `${x.duracion || ""}${x.resultados ? ". " + x.resultados : ""}`)).join("") +
      opos.map((o) => card(o, o.tipo.replace("_", " "), o.estado, o.beneficio)).join("");
    return html || `<div class="empty">No hay oportunidades vigentes para tu edad en esta familia. El directorio se revisa cada semana.</div>`;
  }

  function vacantes(f, p, res) {
    if (res.menor) return `<div class="empty">No mostramos vacantes a menores de edad. Revisa la pestaña de becas y oportunidades.</div>`;
    const est = p.estado && p.estado !== "Fuera de México" ? p.estado : "México";
    const semilla = (D.semillas[f.id] || {})[res.r === "estudiante" ? "ruta_estudiante" : "ruta_cambio"] || [];
    const q = semilla[0] || (f.roles_ejemplo || [f.nombre])[0];
    const slug = norm(q).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const delegada = Q.busqueda_delegada.map((b) => `<a href="${url(b.url.replace("{q}", encodeURIComponent(q)).replace("{lugar}", encodeURIComponent(est)).replace("{slug}", slug))}" target="_blank" rel="noopener">${esc(b.nombre)}</a>`).join("");
    const orden = res.r === "estudiante" ? { practicas: 0, vacante_entrada: 1, otra: 2 } : { vacante_entrada: 0, practicas: 1, otra: 2 };
    const estN = norm(est.split(" ")[0]);
    const lista = D.escaner.vacantes.filter((v) => v.familia === f.id)
      .sort((a, b) => (orden[a.tipo] - orden[b.tipo]) || (norm(b.location).includes(estN) - norm(a.location).includes(estN)));
    const muestra = lista.slice(0, 15);
    return `<div class="box"><h3>Buscar en las grandes plataformas</h3><p class="hint">Se abre la plataforma con una búsqueda de “${esc(q)}” en ${esc(est)}. No copiamos sus datos.</p><div class="links">${delegada}</div></div>
      <p class="hint">${lista.length} vacantes de esta familia en el escáner semanal de Centro STEM (${esc(fecha(D.escaner.fecha))}): México o remoto para Latinoamérica, sin puestos senior. Mostramos título y enlace; la oferta completa está en su sitio original y puede haber cerrado.</p>
      ${muestra.map((v) => `<article class="card"><div><a class="title" href="${url(v.url)}" target="_blank" rel="noopener nofollow">${esc(v.title)}</a>
        <div class="meta"><span class="tag">${esc(TIPO_VAC[v.tipo] || "Vacante")}</span><span>${esc(v.company)}</span><span>${esc(v.location)}</span><span>vía ${esc(v.fuente)}</span></div></div><span></span>
        ${(v.certificaciones || []).length ? `<p class="why">Menciona: ${v.certificaciones.map((c) => esc((CERT[c] || {}).nombre || c)).join(", ")}</p>` : ""}</article>`).join("") || `<div class="empty">El escáner no encontró vacantes de esta familia esta semana. Usa la búsqueda en plataformas.</div>`}
      ${lista.length > muestra.length ? `<p class="hint">Y ${lista.length - muestra.length} más en el escáner.</p>` : ""}`;
  }

  function semaforo(f, p) {
    const req = Q.herramientas.filter((h) => (h.familias || []).includes(f.id));
    const area = AREA[p.area_actual];
    const transfiere = new Set(ruta(p) === "cambio_carrera" && area ? area.transfiere : []);
    const verde = req.filter((h) => p.herramientas.includes(h.id));
    const naranja = req.filter((h) => !p.herramientas.includes(h.id) && transfiere.has(h.id));
    const rojo = req.filter((h) => !p.herramientas.includes(h.id) && !transfiere.has(h.id));
    const cierre = (h) => {
      const t = D.tecnologias[h.tecnologia];
      if (!t) return "Practica con un curso gratuito y un proyecto de portafolio.";
      const cs = t.certificaciones.map((id) => CERT[id]).filter(Boolean).sort((a, b) => a.nivel_escalera - b.nivel_escalera);
      if (cs.length) return "Ciérrala con: " + esc(cs[0].nombre) + ".";
      return t.falta_en_catalogo ? `${esc(t.falta_en_catalogo.nombre)} (aún no está en el catálogo).` : "";
    };
    const li = (l, fn) => l.length ? `<ul>${l.map((h) => `<li>${esc(h.nombre)}${fn ? `<br><span class="tip">${fn(h)}</span>` : ""}</li>`).join("")}</ul>` : `<p class="tip">Nada por ahora.</p>`;
    return `<div class="box"><p class="hint">Herramientas que piden las vacantes de ${esc(f.nombre)}, comparadas con lo que marcaste.</p>
      <div class="sema">
        <div class="col g"><h3><span class="l g"></span>Ya las dominas</h3>${li(verde)}</div>
        <div class="col o"><h3><span class="l o"></span>Las traes de otro trabajo</h3>${li(naranja)}${naranja.length && area ? `<p class="tip">${esc(area.consejo)}</p>` : ""}</div>
        <div class="col r"><h3><span class="l r"></span>Te faltan</h3>${li(rojo, cierre)}</div>
      </div></div>`;
  }

  /* ---------------- resultado en formato del contrato (docs/03) ---------------- */
  function exportar() {
    const p = estado.p, res = estado.res;
    const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    const doc = {
      version_esquema: 1, id_respuesta: id, fecha: new Date().toISOString().slice(0, 10),
      ruta: res.r, privacidad: { menor_de_edad: res.menor, consentimiento_tutor: null, almacenamiento: "dispositivo" },
      perfil: {
        rango_edad: p.rango_edad, estado: p.estado, nivel: p.nivel, horas_semana: p.horas_semana, presupuesto_6m: p.presupuesto_6m,
        ingles: p.ingles, familias_interes: res.top.map((x) => x.fam.id), area_actual: p.area_actual || undefined,
        anios_experiencia: res.r === "cambio_carrera" ? p.anios_experiencia : undefined, roles_objetivo: p.roles_objetivo,
        herramientas: p.herramientas, certificaciones_actuales: p.certificaciones_actuales.map((c) => ({ id_catalogo: c, vence: null })),
      },
      recomendaciones: res.top.flatMap((x) => certificacionesDe(x.fam.id, p).slice(0, 2).map((c) => ({
        tipo: "certificacion", id_catalogo: c.id, descripcion: c.nombre, nivel_escalera: c.nivel_escalera, puntaje: x.total,
        desglose: { demanda: x.demanda, ajuste: x.ajuste, accesibilidad: x.acc },
        costo: { monto: c.costo.monto, moneda: c.costo.moneda, verificado: !!c.costo.verificado }, vigencia_meses: c.vigencia_meses, via_ahorro: c.vias_ahorro || [],
        evidencia: [{ dato: x.fam.nombre + ": " + (DEMANDA_TXT[x.fam.nivel_demanda] || ""), fuente: "Catálogo Centro STEM", fuente_url: x.fam.fuente_url, fecha_verificacion: String(x.fam.fecha_verificacion) }],
      }))),
    };
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "ruta-stem-resultado.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------------- eventos ---------------- */
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const p = leer();
    const faltan = [["rango_edad", "#c1"], ["estado", "#c2"], ["nivel", "#c3"], ["objetivo", "#c4"]].filter(([k]) => !p[k]);
    if (faltan.length) { $("#aviso-guardado").textContent = "Completa las preguntas de la sección 1."; $(faltan[0][1]).focus(); return; }
    if ($("#recordar").checked) guardar();
    estado = { p, res: calcular(p) };
    famActiva = estado.res.top[0].fam.id;
    pintar();
    if (window.matchMedia("(max-width:900px)").matches) $("#resultados").scrollIntoView({ behavior: "smooth" });
  });
  $("#resultados").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.fam) { famActiva = b.dataset.fam; pintar(); }
    else if (b.dataset.tab) { pestana = b.dataset.tab; pintar(); }
    else if (b.id === "descargar") exportar();
    else if (b.id === "borrar") borrar();
  });
  $("#ver-aviso").addEventListener("click", (e) => {
    e.preventDefault();
    $("#resultados").innerHTML = `<div class="box"><h2>Aviso de privacidad simplificado</h2>
      <p><strong>Responsable:</strong> Centro STEM, proyecto comunitario de orientación vocacional.</p>
      <p><strong>Qué datos tratamos:</strong> las respuestas del cuestionario (rango de edad, estado, estudios, intereses, experiencia y presupuesto). No pedimos nombre, correo, teléfono ni CURP.</p>
      <p><strong>Dónde se guardan:</strong> sólo en tu navegador y únicamente si marcas “Recordar mis respuestas”. No se envían a ningún servidor de Centro STEM ni a terceros, y el sitio no usa cookies, analítica ni fuentes tipográficas externas.</p>
      <p><strong>Para qué:</strong> calcular tus recomendaciones en pantalla.</p>
      <p><strong>Tus derechos:</strong> puedes borrar tus respuestas en cualquier momento con el botón “Borrar mis respuestas” o desde la configuración de tu navegador. Si eres menor de edad, revisa los resultados con tu madre, padre o tutor.</p>
      <p><strong>Enlaces externos:</strong> al abrir una oferta, certificación o búsqueda en otra plataforma, aplican los avisos de privacidad de ese sitio.</p>
      <p class="hint">Versión 0.1 del ${esc(fecha(HOY))}. Si en el futuro se ofrecen cuentas o alertas por correo, este aviso se actualizará y se pedirá tu consentimiento expreso.</p></div>`;
    $("#resultados").scrollIntoView({ behavior: "smooth" });
  });

  /* ---------------- arranque ---------------- */
  $("#estado-datos").innerHTML = `<span class="dot on"></span>Datos al ${esc(fecha(HOY))} · vacantes del ${esc(fecha(D.escaner.fecha))}`;
  try {
    const previo = JSON.parse(localStorage.getItem(CLAVE) || "null");
    if (previo && previo.respuestas) { escribir(previo.respuestas); $("#recordar").checked = true; $("#aviso-guardado").textContent = "Recuperamos tus respuestas guardadas en este navegador."; }
  } catch (e) { /* sin almacenamiento */ }
  visibilidad();
})();
