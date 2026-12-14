# Parte Operativo Valencia (Turno Noche) - Versión Móvil A5 (2 servicios/página)

## Cómo instalarla en el móvil
1. Sube `index.html` y `manifest.json` a cualquier alojamiento web HTTPS (o ábrelos desde un servidor local / GitHub Pages / Netlify).
2. **En iPhone / iPad (Safari):** Abre la página, toca el botón **Compartir** y selecciona **Añadir a pantalla de inicio**.
3. **En Android (Chrome):** Abre la página, toca el menú de tres puntos (`⋮`) y selecciona **Añadir a pantalla de inicio** o **Instalar aplicación**.

## Cambios realizados
- **Listado de calles actualizado:** Se han incorporado las **290 vías** proporcionadas (sin duplicados, ordenadas alfabéticamente), sustituyendo al callejero anterior.
- **Exportación PDF en A5 vertical (`148 × 210 mm`) a 2 servicios por página:** Cada página muestra 2 fichas de servicio con cabecera (`Turno: NOCHE`, `Día` y numeración), campos (`Unidad`, `Indicativos`, `SIRE`, `Calle`, `Hora`) y el recuadro inferior de `Actuación`.

## Partes compartidos del grupo (👥 Grupo)
- Cada compañero pone su nombre o indicativo y la **misma clave de grupo**.
- Los partes se **cifran en el móvil** (AES-256) antes de salir: el servidor solo guarda datos ilegibles y los **borra solos a los 7 días**.
- «Todo el grupo» muestra los partes de todos; se marcan con la casilla y se exportan, imprimen o envían solo los marcados. «🖨 Marcar impresos» avisa a los demás de que ya están impresos.
- Solo quien escribió un parte puede modificarlo o borrarlo.
- Servidor: `cloudflare/partes-worker.js` (Cloudflare Worker + base de datos D1 enlazada como `DB`).
