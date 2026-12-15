"""Agrega a la salida del escáner las vacantes de Google for Jobs (vía SerpApi).

Google for Jobs agrupa vacantes de OCC, LinkedIn, Indeed, Computrabajo y portales de empresas,
con la descripción completa. Victor eligió probarlo el 4-dic-2026 (docs/07-loop-semanal.md §7).

Uso (lo corre el escáner semanal sólo si existe el secreto SERPAPI_KEY):
    SERPAPI_KEY=... python3 scripts/google_jobs.py vacantes.json

Presupuesto: el plan gratuito de SerpApi da 250 búsquedas al mes. Se hacen como máximo
MAX_CONSULTAS por ejecución (3 por familia, unas 27 por semana y 117 al mes).
"""
import json
import os
import sys
import urllib.parse
import urllib.request

import semanal

API = "https://serpapi.com/search.json"
MAX_CONSULTAS = 30
POR_FAMILIA = 3
EXCLUIR = ("hackathon", "ctf", "educacion dual")


def consultas(busqueda, maximo=MAX_CONSULTAS):
    """Frases de búsqueda por familia: primero la ruta de estudiante, luego la de cambio de carrera."""
    salida = []
    for fam, semillas in busqueda["familias"].items():
        frases = [f for f in semillas["ruta_estudiante"] + semillas["ruta_cambio"]
                  if not any(x in semanal.normalizar(f) for x in EXCLUIR)]
        salida += [(fam, f) for f in frases[:POR_FAMILIA]]
    return salida[:maximo]


def a_vacante(job):
    """Convierte un resultado de SerpApi `google_jobs` a la forma `Job` de career-ops."""
    opciones = job.get("apply_options") or []
    url = (opciones[0].get("link") if opciones else None) or job.get("share_link")
    via = (job.get("via") or "").removeprefix("vía ").removeprefix("via ")
    return {"title": job.get("title", ""), "url": url, "company": job.get("company_name", ""),
            "location": job.get("location", ""), "description": job.get("description") or "",
            "fuente": f"Google for Jobs ({via})" if via else "Google for Jobs"}


def buscar(q, clave):
    params = urllib.parse.urlencode({"engine": "google_jobs", "q": q, "location": "Mexico",
                                     "gl": "mx", "hl": "es", "api_key": clave})
    with urllib.request.urlopen(f"{API}?{params}", timeout=60) as r:
        return json.load(r)


def agregar(contenido, consultas_hechas, buscar_fn, clave):
    """Agrega a `contenido` (salida del escáner) las vacantes de Google for Jobs.

    El escáner escribe un objeto {"generado", "fuentes", "vacantes"}; también se acepta una lista
    simple. Devuelve (nuevas, fallidas)."""
    vacantes = contenido["vacantes"] if isinstance(contenido, dict) else contenido
    vistas = {v.get("url") for v in vacantes}
    nuevas, fallidas = 0, 0
    for fam, q in consultas_hechas:
        try:
            datos = buscar_fn(q, clave)
        except Exception as e:  # una consulta caída no debe tumbar el escáner
            fallidas += 1
            print(f"Falló '{q}': {e}", file=sys.stderr)
            continue
        for job in datos.get("jobs_results", []):
            v = a_vacante(job)
            if v["url"] and v["url"] not in vistas:
                vistas.add(v["url"])
                vacantes.append(v)
                nuevas += 1
    if isinstance(contenido, dict):
        contenido.setdefault("fuentes", []).append({
            "nombre": "Google for Jobs (SerpApi)", "proveedor": "serpapi",
            "ok": fallidas < len(consultas_hechas), "total": nuevas, "consultas": len(consultas_hechas),
            "fallidas": fallidas})
    return nuevas, fallidas


def main():
    clave = os.environ.get("SERPAPI_KEY")
    if not clave:
        print("Sin SERPAPI_KEY: se omite Google for Jobs.", file=sys.stderr)
        return
    ruta = sys.argv[1]
    contenido = json.loads(open(ruta, encoding="utf-8").read())
    qs = consultas(semanal.leer("busqueda.yaml"))
    nuevas, fallidas = agregar(contenido, qs, buscar, clave)
    open(ruta, "w", encoding="utf-8").write(json.dumps(contenido, ensure_ascii=False, indent=1))
    print(f"Google for Jobs: {nuevas} vacantes nuevas; {fallidas} de {len(qs)} consultas fallidas.", file=sys.stderr)


if __name__ == "__main__":
    main()
