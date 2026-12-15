# 08 · Prototipo web Ruta STEM (versión 0.1)

> Paso 4 del plan aprobado. Decisión de Victor del 15-dic-2026: sitio estático en GitHub Pages, construido con el prototipo Ruta STEM como base visual. Plan y revisión del prototipo y del documento de arquitectura: [Paso 4 · Plan del prototipo web](https://claude.ai/artifact/XiTW1H1U3bZrZGDnUdHuh9).

## 1. Qué es

Un sitio de una sola página, sin servidor, sin base de datos y sin cuentas. Quien lo visita responde un cuestionario corto de dos rutas (estudiantes; cambio de carrera) y recibe, calculado en su navegador:

1. Las tres familias STEM que mejor combinan sus intereses con la demanda en México, con el desglose del puntaje (docs/02 §7).
2. Por familia: qué estudiar (bachilleratos o carreras con datos del IMCO), escalera de certificaciones con costo, vigencia y vías de ahorro, becas y oportunidades vigentes para su edad, vacantes recientes del escáner semanal y búsqueda delegada en LinkedIn, Indeed, OCC y Computrabajo.
3. Semáforo de habilidades (ruta de cambio de carrera y universitarios): lo que domina, lo que trae de otro trabajo y lo que le falta, con la certificación que cierra cada brecha.

## 2. De dónde salen los datos

| Archivo | Uso en el sitio |
|---|---|
| `data/cuestionario.yaml` | Preguntas, opciones y su relación con las familias, herramientas y pesos del motor. **Editar aquí para cambiar el cuestionario.** |
| `data/familias.yaml`, `carreras.yaml`, `certificaciones.yaml`, `preparacion.yaml`, `oportunidades.yaml`, `organizaciones.yaml` | Catálogo y directorio (paso 2), sin duplicarlos. |
| `data/busqueda.yaml` | Clasificación de vacantes por familia y mapa tecnología → certificación (paso 3). |
| Rama `datos-escaner`, `escaner/ultimo.json` | Vacantes de la semana. |

`scripts/web.py` valida las referencias, limpia notas internas de trabajo (nombres del equipo y referencias a documentos internos) y escribe `_sitio/` con `datos.js`. La GitHub Action `sitio.yml` lo publica al aceptar cambios en `main` y después de cada escáner semanal.

```bash
git show origin/datos-escaner:escaner/ultimo.json > /tmp/ultimo.json
python3 scripts/web.py --vacantes /tmp/ultimo.json   # luego abrir _sitio/index.html
python3 -m unittest discover tests
```

## 3. Reglas que aplica

- **Privacidad por diseño:** no pide nombre, correo, teléfono ni CURP. Las respuestas se guardan sólo en el navegador y sólo si la persona marca “Recordar mis respuestas”. Sin cookies, analítica ni fuentes tipográficas externas (el prototipo original cargaba Google Fonts, que envía la IP de quien visita a un tercero).
- **Menores de edad:** no ven vacantes; en secundaria no se recomiendan certificaciones; en bachillerato sólo las de fundamentos.
- **Presupuesto “nada”:** las certificaciones con voucher, beca o descuento vigente aparecen primero.
- **Vacantes:** sólo título, empresa, ciudad, fuente y enlace a la oferta original; nunca la descripción. México o remoto LatAm, sin puestos senior.
- **Toda cifra con fuente y fecha de verificación;** los costos no verificados se marcan como tales; las convocatorias con fecha de cierre vencida se publican como cerradas.

## 4. Límites conocidos de la versión 0.1

- La **señal regional** (15 % del puntaje en docs/02) aún no se calcula; su peso se reparte entre los otros tres componentes y el sitio lo dice.
- Los pesos del motor son una hipótesis: deben calibrarse con uso real.
- El cuestionario es una versión corta de docs/02 (faltan, por ejemplo, materias, valores y empresas objetivo).
- Clasificar vacantes por familia usa sólo el título; hay errores de asignación.
- Sin cuentas ni alertas por correo: si se necesitan, la versión 0.2 evaluaría Supabase con aviso de privacidad integral y consentimiento expreso.
- GitHub Pages prohíbe usarlo para un negocio en línea; si el sitio tendrá ingresos, migrar a Cloudflare Pages (mismo sitio, sin reescribir).
