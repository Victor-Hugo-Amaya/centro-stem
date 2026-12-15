"""Pruebas de scripts/web.py (sitio Ruta STEM). Ejecutar: python3 -m unittest discover tests"""
import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import web  # noqa: E402

HOY = dt.date(2026, 12, 15)


class Construccion(unittest.TestCase):
    def test_referencias_del_cuestionario_validas(self):
        datos = web.construir(HOY)
        self.assertEqual(len(datos["familias"]), 10)
        self.assertIn("herramientas", datos["cuestionario"])

    def test_detecta_referencia_rota(self):
        q = web.semanal.leer("cuestionario.yaml")
        q["actividades"][0]["familias"] = ["fam-no-existe"]
        errores = web.validar(q, web.semanal.leer("familias.yaml"), web.semanal.leer("certificaciones.yaml"),
                              web.semanal.leer("busqueda.yaml")["tecnologias"])
        self.assertTrue(any("fam-no-existe" in e for e in errores))

    def test_escribe_sitio(self):
        with tempfile.TemporaryDirectory() as tmp:
            archivo = web.escribir(web.construir(HOY), Path(tmp) / "sitio")
            self.assertTrue((Path(tmp) / "sitio" / "index.html").exists())
            contenido = archivo.read_text(encoding="utf-8")
            self.assertTrue(contenido.startswith("window.DATOS="))
            json.loads(contenido[len("window.DATOS="):-2])


class Publicacion(unittest.TestCase):
    def test_quita_notas_internas(self):
        self.assertEqual(web.publico("Muy alta (IMCO); Victor confirmó el nivel el 15-dic-2026. Riesgos: aranceles."),
                         "Muy alta (IMCO). Riesgos: aranceles.")
        self.assertEqual(web.publico("La habrían justificado (revisión mensual 2026-12 §4). Aprobada por Victor."),
                         "La habrían justificado.")
        self.assertEqual(web.publico("Ejemplo de docs/03. Ruta hacia TSU."), "Ruta hacia TSU.")
        # Nombres de lugares que contienen la palabra no se tocan
        self.assertEqual(web.publico("Salinas Victoria, Nuevo León"), "Salinas Victoria, Nuevo León")

    def test_ningun_texto_publicado_nombra_al_equipo(self):
        cuerpo = json.dumps(web.construir(HOY), ensure_ascii=False)
        self.assertNotIn("Victor ", cuerpo)
        self.assertNotIn("§", cuerpo)

    def test_vacantes_sin_descripcion_ni_senior(self):
        busqueda = web.semanal.leer("busqueda.yaml")
        vacantes = [
            {"title": "Analista de datos Jr", "company": "A", "location": "Monterrey, Nuevo León",
             "url": "https://a.mx/1", "description": "texto completo de la oferta", "fuente": "X"},
            {"title": "Senior Data Analyst", "company": "B", "location": "CDMX", "url": "https://b.mx/2", "fuente": "X"},
            {"title": "Analista de datos", "company": "C", "location": "Madrid, Spain", "url": "https://c.es/3", "fuente": "X"},
        ]
        salida = web.vacantes_publicables(vacantes, busqueda)
        self.assertEqual([v["company"] for v in salida], ["A"])
        self.assertNotIn("description", salida[0])
        self.assertEqual(salida[0]["familia"], "fam-datos-ia")

    def test_cierre_vencido_se_publica_cerrado(self):
        opos = [{"id": "opo-x", "estado": "abierta", "fecha_cierre": dt.date(2026, 12, 10)},
                {"id": "opo-y", "estado": "abierta", "fecha_cierre": dt.date(2026, 12, 15)}]
        estados = [o["estado"] for o in web.oportunidades_vigentes(opos, HOY)]
        self.assertEqual(estados, ["cerrada", "abierta"])


if __name__ == "__main__":
    unittest.main()
