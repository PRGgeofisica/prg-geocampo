# P&RG GeoCampo (`v1.0.0`)

Aplicación de geolocalización de campo y corrección geométrica para levantamientos geofísicos y geológicos de **Peligros y Riesgos Geológicos (P&RG)**.

## Funcionalidades principales
- **Gestión de Proyectos (`.prgproj`)**: Clave oficial `AAAAMM_PRG-AREA_Nombre` con las 13 áreas de P&RG, capas de referencia (`.kml`, `.kmz`, `.geojson`, `.gpx`) y función **Unir Sesiones** para trabajo con múltiples teléfonos.
- **Captura en Campo**: Tendidos (TEMFN con convención oficial `E-n` y puntos de atribución `P-n = E-(n+1)`, TRE, Sísmica y Georradar GPR), Sondeos Eléctricos Verticales (SEV) y capa independiente de Observaciones Geológicas / Pozos.
- **Telemetría GNSS Multi-Constelación (Android)**: Lectura nativa en tiempo real de satélites (GPS, GLONASS, Galileo, BeiDou, QZSS) y HDOP mediante `GnssTelemetryPlugin.java`.
- **Corrección Geométrica UTM**: Tendidos cortos ($\le 50\text{ m}$), regresión PCA ponderada por satélites/HDOP, ancla + azimut, tramos con quiebres y calibración GPR con odómetro.
- **Mapas sin conexión**: Descarga de mapas satelitales/topográficos/calles (Esri, OSM, OpenTopoMap) en IndexedDB, modo cuadrícula UTM en blanco y modo en línea.
- **Exportación**: Excel estructurado P&RG (`.xlsx` con hoja única `Datos_Brutos_GPS`), KMZ unificado con fotografías embebidas, KML ligero y paquetes `.prgproj`.

## Compilación

```bash
npm install
npm run build
npx cap sync android
cd android && ./gradlew assembleRelease
```

El APK firmado se genera en `android/app/build/outputs/apk/release/app-release.apk`.
