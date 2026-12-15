#!/usr/bin/env python3
"""Construye el sitio estático Ruta STEM (paso 4) a partir de la base de conocimiento.

Uso:
    python3 scripts/web.py                                  # valida y escribe _sitio/
    python3 scripts/web.py --vacantes escaner/ultimo.json   # agrega vacantes del escáner semanal
    python3 scripts/web.py --salida otra/carpeta --hoy 2026-12-15

El sitio no tiene servidor ni base de datos: copia web/ (HTML, CSS y JavaScript) a la carpeta
de salida y escribe datos.js con el catálogo, el directorio, la configuración del cuestionario
(data/cuestionario.yaml) y las vacantes recientes. GitHub Actions lo publica en GitHub Pages
(.github/workflows/sitio.yml).

Reglas que aplica (docs/02 §7, docs/03 y docs/05):
  - Las oportunidades con fecha de cierre vencida se publican como `cerrada`.
  - De las vacantes sólo se publican título, empresa, ciudad, fuente y enlace a la oferta original;
    nunca la descripción. Se descartan las que no son de México o remoto LatAm y las senior.
  - Si una referencia del cuestionario no existe en el catálogo, el script falla y no publica.
"""
import argparse
import datetime as dt
import json
import re
import shutil
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import semanal  # noqa: E402  (reutiliza lectura de YAML y clasificación de vacantes)

WEB = RAIZ / "web"
CAMPOS_VACANTE = ("title", "company", "location", "url", "fuente")


# Notas internas de trabajo que no deben llegar al sitio público (voz institucional de Centro
# STEM): frases que nombran decisiones de personas del equipo y referencias a secciones de los
# documentos internos, p. ej. "Victor confirmó el nivel el 15-dic-2026" o "(revisión mensual §4)".
MARCAS_INTERNAS = (r"\bVictor\b", r"\bdocs/\d+")
FRASE_INTERNA = re.compile(r"(?P<pre>[.;]|^)(?P<cuerpo>[^.;]*(?:" + "|".join(MARCAS_INTERNAS) + r")[^.;]*)(?P<post>[.;]?)")
REFERENCIA_INTERNA = re.compile(r"\s*\([^()]*§[^()]*\)")


def _quitar_frase(m):
    # "…IMCO); Victor confirmó…. Riesgos" -> "…IMCO). Riesgos"
    return m["post"] if m["pre"] == ";" else m["pre"]


def publico(cadena):
    """Quita de un texto las notas internas; conserva el resto sin cambios."""
    limpio = REFERENCIA_INTERNA.sub("", FRASE_INTERNA.sub(_quitar_frase, cadena))
    return re.sub(r"\s{2,}", " ", limpio).strip()


def texto(valor):
    """Convierte fechas de YAML en texto ISO y limpia notas internas, para publicar en JSON."""
    if isinstance(valor, (dt.date, dt.datetime)):
        return valor.isoformat()
    if isinstance(valor, dict):
        return {k: texto(v) for k, v in valor.items()}
    if isinstance(valor, list):
        return [texto(v) for v in valor]
    if isinstance(valor, str) and not valor.startswith("http"):
        return publico(valor)
    return valor


def validar(cuestionario, familias, certificaciones, tecnologias):
    errores = []
    ids_fam = {f["id"] for f in familias}
    ids_cert = {c["id"] for c in certificaciones}
    ids_herr = {h["id"] for h in cuestionario["herramientas"]}
    for seccion in ("actividades", "problemas", "roles_objetivo", "herramientas"):
        for opcion in cuestionario[seccion]:
            for fam in opcion.get("familias", []):
                if fam not in ids_fam:
                    errores.append(f"{seccion}/{opcion['id']}: familia inexistente {fam}")
    for area in cuestionario["areas_previas"]:
        for fam in area.get("afines", []):
            if fam not in ids_fam:
                errores.append(f"areas_previas/{area['id']}: familia inexistente {fam}")
        for herr in area.get("transfiere", []):
            if herr not in ids_herr:
                errores.append(f"areas_previas/{area['id']}: herramienta inexistente {herr}")
    for herr in cuestionario["herramientas"]:
        tec = herr.get("tecnologia")
        if tec and tec not in tecnologias:
            errores.append(f"herramientas/{herr['id']}: tecnología inexistente {tec}")
    for tec, info in tecnologias.items():
        for cid in info.get("certificaciones", []):
            if cid not in ids_cert:
                errores.append(f"busqueda.tecnologias/{tec}: certificación inexistente {cid}")
    pesos = cuestionario["pesos"]
    if abs(sum(pesos.values()) - 1) > 1e-6:
        errores.append("pesos: deben sumar 1")
    return errores


def oportunidades_vigentes(oportunidades, hoy):
    """Marca como cerradas las que ya pasaron su fecha de cierre."""
    salida = []
    for o in oportunidades:
        o = dict(o)
        cierre = semanal.como_fecha(o.get("fecha_cierre")) if o.get("fecha_cierre") else None
        if cierre and cierre < hoy and o.get("estado") != "cerrada":
            o["estado"] = "cerrada"
        salida.append(o)
    return salida


def vacantes_publicables(vacantes, busqueda):
    filtradas, _ = semanal.analizar_vacantes(vacantes, busqueda)
    salida = []
    for v in filtradas:
        if v["tipo"] == "senior" or not v["familia"]:
            continue
        registro = {k: v.get(k) or "" for k in CAMPOS_VACANTE}
        registro.update(tipo=v["tipo"], familia=v["familia"], certificaciones=v["certificaciones"])
        salida.append(registro)
    return salida


def construir(hoy, vacantes_json=None):
    cuestionario = semanal.leer("cuestionario.yaml")
    familias = semanal.leer("familias.yaml")
    carreras = semanal.leer("carreras.yaml")
    certificaciones = semanal.leer("certificaciones.yaml")
    preparacion = semanal.leer("preparacion.yaml")
    oportunidades = semanal.leer("oportunidades.yaml")
    organizaciones = semanal.leer("organizaciones.yaml")
    busqueda = semanal.leer("busqueda.yaml")
    tecnologias = busqueda["tecnologias"]

    errores = validar(cuestionario, familias, certificaciones, tecnologias)
    if errores:
        raise ValueError("Referencias inválidas en data/cuestionario.yaml:\n  " + "\n  ".join(errores))

    escaner = {"fecha": None, "vacantes": []}
    if vacantes_json:
        contenido = json.loads(Path(vacantes_json).read_text(encoding="utf-8"))
        lista = contenido["vacantes"] if isinstance(contenido, dict) else contenido
        escaner = {"fecha": (contenido.get("generado") if isinstance(contenido, dict) else None),
                   "vacantes": vacantes_publicables(lista, busqueda)}

    return texto({
        "generado": hoy.isoformat(),
        "cuestionario": cuestionario,
        "familias": familias,
        "carreras": carreras["carreras"],
        "bachilleratos": carreras["bachilleratos"],
        "certificaciones": certificaciones,
        "preparacion": preparacion,
        "oportunidades": oportunidades_vigentes(oportunidades, hoy),
        "organizaciones": {o["id"]: {"nombre": o["nombre"], "fuente_url": o.get("fuente_url")}
                           for o in organizaciones},
        "tecnologias": {k: {"certificaciones": v.get("certificaciones", []),
                            "falta_en_catalogo": v.get("falta_en_catalogo")}
                        for k, v in tecnologias.items()},
        "semillas": busqueda["familias"],
        "escaner": escaner,
    })


def escribir(datos, salida):
    salida = Path(salida)
    if salida.exists():
        shutil.rmtree(salida)
    shutil.copytree(WEB, salida)
    cuerpo = json.dumps(datos, ensure_ascii=False, separators=(",", ":"))
    (salida / "datos.js").write_text(f"window.DATOS={cuerpo};\n", encoding="utf-8")
    return salida / "datos.js"


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--vacantes", help="JSON del escáner semanal (escaner/ultimo.json)")
    p.add_argument("--salida", default=str(RAIZ / "_sitio"))
    p.add_argument("--hoy", help="fecha de referencia AAAA-MM-DD (por defecto, hoy en CDMX)")
    args = p.parse_args()
    hoy = dt.date.fromisoformat(args.hoy) if args.hoy else (dt.datetime.utcnow() - dt.timedelta(hours=6)).date()
    try:
        datos = construir(hoy, args.vacantes)
    except ValueError as e:
        print(e, file=sys.stderr)
        return 1
    archivo = escribir(datos, args.salida)
    print(f"Sitio en {Path(args.salida)}: {len(datos['familias'])} familias, "
          f"{len(datos['certificaciones'])} certificaciones, {len(datos['oportunidades'])} oportunidades, "
          f"{len(datos['escaner']['vacantes'])} vacantes ({archivo.stat().st_size // 1024} KB de datos).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
