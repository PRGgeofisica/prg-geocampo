import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { APP_VERSION, GeoProject, LineIntersection, SurveyLine } from '../types';
import { detectLineIntersections } from './geometry';

interface BluetoothSharePlugin {
  sendFile(options: { fileName: string; base64Data: string; mimeType: string; preferBluetooth: boolean }): Promise<void>;
}

const BluetoothShare = registerPlugin<BluetoothSharePlugin>('BluetoothShare');

function escapeXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hexToKmlColor(hex: string, alphaHex = 'ff'): string {
  const clean = (hex || '#4D7F34').replace('#', '');
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `${alphaHex}${b}${g}${r}`.toLowerCase();
}

export function generateExcelBlob(project: GeoProject): { blob: Blob; filename: string } {
  const wb = XLSX.utils.book_new();
  const intersections = detectLineIntersections(project.lines);

  // 1. Resumen_Secciones
  const resumenRows: (string | number)[][] = [
    [`P&RG — ${project.projectKey} | RESUMEN DEL LEVANTAMIENTO (${APP_VERSION})`],
    [`Fecha: ${project.date} | Área: ${project.areaCode} | GPS: ${project.gpsResponsible} | Operador: ${project.equipmentOperator} | Equipo: ${project.equipmentType}`],
    [],
    [
      'Proyecto', 'Sección / Perfil', 'Tipo / Modalidad', 'Orientación', 'Núm. Elementos', 'Ptos. Atrib. (TEMFN)',
      'Apertura (m)', 'Longitud (m)', 'Azimut (°)', 'Permitividad εr / Vel. (GPR)', 'Corrección Elev. Z',
      'Latitud Inicio', 'Longitud Inicio', 'UTM E Inicio', 'UTM N Inicio',
      'Latitud Fin', 'Longitud Fin', 'Elev. Prom. (m)', 'Error RMS vs Bruto (m)', 'Terreno / Sustrato', 'Interferencia EM', 'Observaciones',
    ],
  ];

  project.lines.forEach((line) => {
    const pts = line.correctedPoints;
    if (pts.length === 0) return;
    const first = pts[0];
    const last = pts[pts.length - 1];
    const avgZ = pts.reduce((s, p) => s + p.elevation, 0) / pts.length;
    const isSensor = line.kind === 'temfn' && line.temfnMode === 'sensor';
    const pnCount = line.kind === 'temfn' ? (isSensor ? pts.length : Math.max(0, pts.length - 2)) : 0;
    const tipoLabel =
      line.kind === 'temfn'
        ? isSensor
          ? 'TEMFN (Sensor magnético 1:1)'
          : 'TEMFN (Arreglo electrodos)'
        : line.kind.toUpperCase();
    const erVal = line.kind === 'gpr' && line.gprPermittivity ? line.gprPermittivity : null;
    const gprVel = erVal ? (0.2998 / Math.sqrt(erVal)).toFixed(3) : null;
    const gprInfo = erVal
      ? `εr=${erVal} (${line.gprMaterial || 'Personalizado'}) · v=${gprVel} m/ns`
      : 'NA';
    const zMode = line.elevationMode || (line.smoothElevation ? 'linear' : 'raw');
    const zOff = line.elevationOffset || 0;
    const zInfo = `${zMode}${zOff !== 0 ? ` · ΔZ ${zOff >= 0 ? '+' : ''}${zOff.toFixed(2)} m` : ''}${line.elevationRefNote ? ` (${line.elevationRefNote})` : ''}`;
    const terreno = `${line.surfaceType}${line.surfaceDetails.length ? ' (' + line.surfaceDetails.join(', ') + ')' : ''}${line.wateredElectrodes ? ' · Humedecido' : ''}`;
    const emTxt = line.emInterferenceType === 'Ninguna' ? 'Ninguna' : `${line.emInterferenceType}${line.emInterferenceLocation ? ' en ' + line.emInterferenceLocation : ''}`;
    resumenRows.push([
      project.projectKey, line.name, tipoLabel, line.orientationCardinal, pts.length,
      pnCount > 0 ? `${pnCount} (P-1..P-${pnCount})` : 'NA',
      line.kind === 'gpr' ? 'Continuo' : line.spacing, last.cumMeters, line.appliedAzimuthLabel,
      gprInfo, zInfo,
      first.lat, first.lon, first.utmE, first.utmN, last.lat, last.lon,
      Math.round(avgZ * 100) / 100, line.rmsError, terreno, emTxt, line.generalNotes || '',
    ]);
  });
  const wsResumen = XLSX.utils.aoa_to_sheet(resumenRows);
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen_Secciones');

  // 2. Coordenadas_Consolidadas (Corrected)
  const consRows: (string | number)[][] = [
    [`P&RG — ${project.projectKey} | COORDENADAS CORREGIDAS CONSOLIDADAS`],
    [`Datum WGS84 / UTM · TEMFN: Arreglo electrodos P-n=E-(n+1) / Sensor magnético P-n=E-n · Cadenamiento 0+A`],
    [],
    [
      'Proyecto', 'Sección', 'Elemento', 'Punto de atribución (P-n)', 'Registro Original', 'Hora',
      'Latitud (WGS84)', 'Longitud (WGS84)', 'EPSG:4326', 'DMS', 'UTM E (m)', 'UTM N (m)', 'Zona UTM', 'MGRS',
      'Elevación (m s.n.m.)', 'Equidistancia (m)', 'Dist. Acum. (0+A)', 'Dif. Elev. (m)', 'Condiciones Terreno', 'Interferencia EM', 'Observaciones', 'URL Google Maps',
    ],
  ];

  project.lines.forEach((line) => {
    const terreno = `${line.surfaceType}${line.surfaceDetails.length ? ' (' + line.surfaceDetails.join(', ') + ')' : ''}`;
    line.correctedPoints.forEach((p) => {
      consRows.push([
        project.projectKey, line.name, p.elementId, p.attributionId, p.originalLabel, p.timestamp,
        p.lat, p.lon, `${p.lon.toFixed(8)} ${p.lat.toFixed(8)}`, p.dms, p.utmE, p.utmN, p.utmZone, p.mgrs,
        p.elevation, p.stepMeters, p.chainage, p.diffElevation, terreno, p.emTag || (line.emInterferenceType === 'Ninguna' ? '—' : line.emInterferenceType),
        p.note || line.generalNotes || '', `https://www.google.com/maps/place/${p.lat.toFixed(8)},${p.lon.toFixed(8)}`,
      ]);
    });
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(consRows), 'Coordenadas_Consolidadas');

  // 3. Individual sheet per Tendido / GPR
  project.lines.forEach((line, idx) => {
    const safeName = line.name.replace(/[\\/?*[\]:]/g, '_').slice(0, 28) || `Seccion_${idx + 1}`;
    const extraMeta =
      line.kind === 'gpr' && line.gprPermittivity
        ? ` | Permitividad εr: ${line.gprPermittivity} (${line.gprMaterial || 'N/A'}) · v=${(0.2998 / Math.sqrt(line.gprPermittivity)).toFixed(3)} m/ns`
        : line.kind === 'temfn'
          ? ` | Modalidad: ${line.temfnMode === 'sensor' ? 'Sensor magnético (P-n=E-n)' : 'Arreglo electrodos (P-n=E-(n+1))'}`
          : '';
    const zOffTxt = line.elevationOffset ? ` | Offset Z: ${line.elevationOffset >= 0 ? '+' : ''}${line.elevationOffset.toFixed(2)} m` : '';
    const sRows: (string | number)[][] = [
      [`P&RG — ${project.projectKey} | ${line.name.toUpperCase()} (${line.orientationCardinal})`],
      [`Apertura: ${line.spacing} m | Azimut: ${line.appliedAzimuthLabel} | Prof. consola: ${line.consoleDepth || 'NA'} | RMS vs Bruto: ${line.rmsError} m${extraMeta}${zOffTxt}`],
      [],
      [
        'Elemento', 'Pto. Atrib. (P-n)', 'Registro Original', 'Hora', 'Latitud (WGS84)', 'Longitud (WGS84)',
        'DMS', 'UTM E (m)', 'UTM N (m)', 'Zona UTM', 'MGRS', 'Elevación (m)', 'Paso (m)', 'Cadenamiento (0+A)', 'Dif. Elev. (m)', 'Quiebre', 'Interferencia EM / Nota',
      ],
    ];
    line.correctedPoints.forEach((p) => {
      sRows.push([
        p.elementId, p.attributionId, p.originalLabel, p.timestamp, p.lat, p.lon,
        p.dms, p.utmE, p.utmN, p.utmZone, p.mgrs, p.elevation, p.stepMeters, p.chainage, p.diffElevation,
        p.isBreakVertex ? 'VÉRTICE QUIEBRE' : '', [p.emTag, p.note].filter(Boolean).join(' · '),
      ]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sRows), safeName);
  });

  // 4. Ficha_SEV (if any)
  if (project.sevs.length > 0) {
    const sevRows: (string | number)[][] = [
      [`P&RG — ${project.projectKey} | SONDEOS ELÉCTRICOS VERTICALES (SEV)`],
      [],
      [
        'SEV', 'Localidad', 'Distancia', 'Arreglo', 'Equipo', 'Fuente', 'Azimut Alas (°)', 'AB/2 Min (m)', 'AB/2 Max (m)',
        'Empalmes MN', 'Condición Alas', 'Pendiente', 'Terreno', 'Humedecido', 'Interferencia', 'Ubicación Interf.',
        'Consideraciones Corrección', 'Latitud', 'Longitud', 'UTM E', 'UTM N', 'Zona UTM', 'Elevación (m)', 'Fotos', 'Observaciones',
      ],
    ];
    project.sevs.forEach((s) => {
      sevRows.push([
        s.name, s.locality, 'NA', s.arrayType, s.equipment, s.powerSource, s.wingsAzimuth, s.ab2Min, s.ab2Max,
        s.mnOverlaps, `${s.wingsCondition}${s.wingsDetail ? ' · ' + s.wingsDetail : ''}`, s.slope,
        `${s.surfaceType} (${s.surfaceDetails.join(', ')})`, s.wateredElectrodes ? 'Sí' : 'No',
        s.interference, s.interferenceLocation, s.correctionNotes.join('; '),
        s.point.lat, s.point.lon, s.point.utmE, s.point.utmN, s.point.utmZone, s.point.elevation,
        s.photos.length, s.generalNotes,
      ]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sevRows), 'SEV');
  }

  // 5. Observaciones_y_Cruces
  if (project.observations.length > 0 || intersections.length > 0) {
    const obsRows: (string | number)[][] = [
      [`P&RG — ${project.projectKey} | OBSERVACIONES GEOLÓGICAS, POZOS Y CRUCES`],
      [],
      ['ID', 'Categoría', 'Localidad / Referencia', 'Distancia', 'Latitud', 'Longitud', 'UTM E', 'UTM N', 'Zona', 'Elevación (m)', 'Litología / Terreno', 'Interferencia EM', 'Fotos', 'Observaciones'],
    ];
    intersections.forEach((c) => {
      obsRows.push([
        `Cruce ${c.lineA} x ${c.lineB}`, 'Cruce de Tendidos', `${c.betweenA} | ${c.betweenB}`, 'NA',
        c.lat, c.lon, c.utmE, c.utmN, c.utmZone, '—', '—', '—', 0, 'Calculado automáticamente en plano UTM',
      ]);
    });
    project.observations.forEach((o) => {
      obsRows.push([
        o.name, o.category, o.locality, 'NA', o.point.lat, o.point.lon, o.point.utmE, o.point.utmN, o.point.utmZone,
        o.point.elevation, o.lithology || `${o.surfaceType} (${o.surfaceDetails.join(', ')})`, o.interference, o.photos.length, o.notes,
      ]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(obsRows), 'Observaciones_y_Cruces');
  }

  // 6. ONE SINGLE SHEET EXCLUSIVELY FOR ALL RAW GPS DATA
  const rawRows: (string | number)[][] = [
    [`P&RG — ${project.projectKey} | DATOS BRUTOS DE CAMPO (SIN ALTERAR)`],
    [`Registro original de lecturas GPS, satélites, constelaciones, HDOP, usuario/dispositivo y desplazamiento Δd vs corregido`],
    [],
    [
      'Proyecto', 'Elemento / Sección', 'Registro Campo', 'Hora', 'Usuario / Dispositivo',
      'Latitud Bruta', 'Longitud Bruta', 'UTM E Bruto', 'UTM N Bruto', 'Zona UTM', 'Elevación Bruta (m)',
      'Precisión GPS (±m)', 'Calidad', 'Satélites Usados', 'Satélites Visibles', 'Constelaciones', 'HDOP',
      'Muestras Prom.', 'Azimut Brújula (°)', 'ΔE vs Corr. (m)', 'ΔN vs Corr. (m)', 'Desplazamiento Δd (m)', 'Nota',
    ],
  ];

  project.lines.forEach((line) => {
    const corrByOrig = new Map<string, { dE: number; dN: number; dDist: number }>();
    line.correctedPoints.forEach((cp) => {
      corrByOrig.set(cp.originalLabel.replace(/^Invertido \((.*)\)$/, '$1'), { dE: cp.dE, dN: cp.dN, dDist: cp.dDist });
    });
    line.rawPoints.forEach((rp) => {
      const delta = corrByOrig.get(rp.label) || { dE: 0, dN: 0, dDist: 0 };
      rawRows.push([
        project.projectKey, line.name, rp.label, rp.timestamp, `${rp.capturedBy} (${rp.deviceLabel})`,
        rp.lat, rp.lon, rp.utmE, rp.utmN, rp.utmZone, rp.elevation,
        rp.accuracy, rp.qualityLabel, rp.satellitesUsed ?? '—', rp.satellitesVisible ?? '—',
        rp.constellations || '—', rp.hdop ?? '—', rp.samplesAveraged, rp.compassAzimuth ?? '—',
        delta.dE, delta.dN, delta.dDist, rp.note || '',
      ]);
    });
  });

  project.sevs.forEach((s) => {
    const rp = s.point;
    rawRows.push([
      project.projectKey, `SEV · ${s.name}`, 'Centro SEV', rp.timestamp, `${rp.capturedBy} (${rp.deviceLabel})`,
      rp.lat, rp.lon, rp.utmE, rp.utmN, rp.utmZone, rp.elevation,
      rp.accuracy, rp.qualityLabel, rp.satellitesUsed ?? '—', rp.satellitesVisible ?? '—',
      rp.constellations || '—', rp.hdop ?? '—', rp.samplesAveraged, rp.compassAzimuth ?? '—', 0, 0, 0, s.generalNotes,
    ]);
  });

  project.observations.forEach((o) => {
    const rp = o.point;
    rawRows.push([
      project.projectKey, `${o.category} · ${o.name}`, o.name, rp.timestamp, `${rp.capturedBy} (${rp.deviceLabel})`,
      rp.lat, rp.lon, rp.utmE, rp.utmN, rp.utmZone, rp.elevation,
      rp.accuracy, rp.qualityLabel, rp.satellitesUsed ?? '—', rp.satellitesVisible ?? '—',
      rp.constellations || '—', rp.hdop ?? '—', rp.samplesAveraged, rp.compassAzimuth ?? '—', 0, 0, 0, o.notes,
    ]);
  });

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rawRows), 'Datos_Brutos_GPS');

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return {
    blob: new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    filename: `Coordenadas_${project.projectKey}.xlsx`,
  };
}

function buildKmlXml(
  project: GeoProject,
  mode: 'corrected' | 'raw' | 'unified',
  photoRefs?: Map<string, string[]>
): string {
  const intersections = detectLineIntersections(project.lines);
  const styles: string[] = [];

  project.lines.forEach((line, idx) => {
    const kmlColor = hexToKmlColor(line.color, 'ff');
    styles.push(`
    <Style id="line-${idx}">
      <LineStyle><color>${kmlColor}</color><width>5.0</width></LineStyle>
    </Style>
    <Style id="pt-${idx}">
      <IconStyle><color>${kmlColor}</color><scale>0.72</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle>
      <LabelStyle><scale>0.75</scale></LabelStyle>
    </Style>
    <Style id="lbl-${idx}">
      <IconStyle><scale>0.0</scale></IconStyle>
      <LabelStyle><color>${kmlColor}</color><scale>1.25</scale></LabelStyle>
    </Style>`);
  });

  styles.push(`
    <Style id="style-raw-pt">
      <IconStyle><color>cc3333ff</color><scale>0.55</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle>
      <LabelStyle><scale>0.6</scale></LabelStyle>
    </Style>
    <Style id="style-raw-vec">
      <LineStyle><color>9900aaff</color><width>2.0</width></LineStyle>
    </Style>
    <Style id="style-sev">
      <IconStyle><color>ff00aaff</color><scale>1.0</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/target.png</href></Icon></IconStyle>
      <LabelStyle><color>ff00ddff</color><scale>1.1</scale></LabelStyle>
    </Style>
    <Style id="style-cross">
      <IconStyle><color>ff0000ff</color><scale>0.95</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/diamond.png</href></Icon></IconStyle>
      <LabelStyle><color>ffffffff</color><scale>1.0</scale></LabelStyle>
    </Style>
    <Style id="style-obs">
      <IconStyle><color>ff244891</color><scale>0.9</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/triangle.png</href></Icon></IconStyle>
      <LabelStyle><scale>0.9</scale></LabelStyle>
    </Style>`);

  const imgHtml = (id: string) => {
    const files = photoRefs?.get(id);
    if (!files || files.length === 0) return '';
    return '<br/>' + files.map((f) => `<img src="${f}" width="320" /><br/>`).join('');
  };

  const buildCorrectedFolder = () => {
    const folders: string[] = [];
    project.lines.forEach((line, idx) => {
      const pts = line.correctedPoints;
      if (pts.length === 0) return;
      const coordsStr = pts.map((p) => `${p.lon.toFixed(8)},${p.lat.toFixed(8)},${p.elevation.toFixed(2)}`).join(' ');
      const mid = pts[Math.floor(pts.length / 2)];
      const extraKml =
        line.kind === 'gpr' && line.gprPermittivity
          ? ` | Permitividad εr: ${line.gprPermittivity} (${line.gprMaterial || 'Personalizado'}) · v=${(0.2998 / Math.sqrt(line.gprPermittivity)).toFixed(3)} m/ns`
          : line.kind === 'temfn'
            ? ` | Modalidad AIDU: ${line.temfnMode === 'sensor' ? 'Sensor magnético (P-n=E-n)' : 'Arreglo electrodos (P-n=E-(n+1))'}`
            : '';
      const zKml = line.elevationOffset ? ` | Offset Z: ${line.elevationOffset >= 0 ? '+' : ''}${line.elevationOffset.toFixed(2)} m` : '';
      const lineDesc = `${line.name} | ${line.kind.toUpperCase()} | Elementos: ${pts.length} | Apertura: ${line.spacing} m | Longitud: ${pts[pts.length - 1].cumMeters} m | Azimut: ${line.appliedAzimuthLabel}${extraKml}${zKml} | Terreno: ${line.surfaceType} (${line.surfaceDetails.join(', ')}) | EM: ${line.emInterferenceType}${imgHtml(line.id)}`;

      const pms = pts.map((p) => {
        const lbl = p.attributionId !== '—' ? `${p.elementId} (${p.attributionId})` : p.elementId;
        const desc = `${line.name} - ${lbl} | Dist: ${p.chainage} | Lat/Lon: ${p.lat.toFixed(8)}, ${p.lon.toFixed(8)} | UTM ${p.utmZone}: ${p.utmE.toFixed(3)}E, ${p.utmN.toFixed(3)}N | Elev: ${p.elevation.toFixed(2)} m | Δ vs Bruto: ${p.dDist} m${p.emTag ? ' | EM: ' + p.emTag : ''}`;
        return `
        <Placemark>
          <name>${escapeXml(lbl)}</name>
          <styleUrl>#pt-${idx}</styleUrl>
          <description><![CDATA[${desc}]]></description>
          <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${p.lon.toFixed(8)},${p.lat.toFixed(8)},${p.elevation.toFixed(2)}</coordinates></Point>
        </Placemark>`;
      });

      folders.push(`
      <Folder>
        <name>${escapeXml(line.name)} (${escapeXml(line.orientationCardinal)})</name>
        <Placemark>
          <name>${escapeXml(line.name)}</name>
          <styleUrl>#line-${idx}</styleUrl>
          <description><![CDATA[${lineDesc}]]></description>
          <LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><coordinates>${coordsStr}</coordinates></LineString>
        </Placemark>
        <Placemark>
          <name>${escapeXml(line.name)}</name>
          <styleUrl>#lbl-${idx}</styleUrl>
          <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${mid.lon.toFixed(8)},${mid.lat.toFixed(8)},${mid.elevation.toFixed(2)}</coordinates></Point>
        </Placemark>
        ${pms.join('')}
      </Folder>`);
    });

    if (project.sevs.length > 0 || intersections.length > 0) {
      const items: string[] = [];
      intersections.forEach((c: LineIntersection) => {
        items.push(`
        <Placemark>
          <name>${escapeXml(`Cruce ${c.lineA} x ${c.lineB}`)}</name>
          <styleUrl>#style-cross</styleUrl>
          <description><![CDATA[UTM ${c.utmZone}: ${c.utmE}E, ${c.utmN}N<br/>${c.betweenA}<br/>${c.betweenB}]]></description>
          <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${c.lon.toFixed(8)},${c.lat.toFixed(8)},0</coordinates></Point>
        </Placemark>`);
      });
      project.sevs.forEach((s) => {
        const desc = `<b>${s.name}</b> (${s.arrayType})<br/>Equipo: ${s.equipment} / ${s.powerSource}<br/>Azimut alas: ${s.wingsAzimuth}° | AB/2: ${s.ab2Min}–${s.ab2Max} m<br/>Empalmes MN: ${s.mnOverlaps}<br/>Pendiente: ${s.slope} | Interferencia: ${s.interference}<br/>Corrección: ${s.correctionNotes.join(', ')}${imgHtml(s.id)}`;
        items.push(`
        <Placemark>
          <name>${escapeXml(`${s.name} (${s.arrayType})`)}</name>
          <styleUrl>#style-sev</styleUrl>
          <description><![CDATA[${desc}]]></description>
          <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${s.point.lon.toFixed(8)},${s.point.lat.toFixed(8)},${s.point.elevation.toFixed(2)}</coordinates></Point>
        </Placemark>`);
      });
      folders.push(`<Folder><name>SEV y Cruces</name>${items.join('')}</Folder>`);
    }

    if (project.observations.length > 0) {
      const obsPms = project.observations.map((o) => {
        const desc = `<b>${o.name}</b> (${o.category})<br/>Litología: ${o.lithology}<br/>Interferencia EM: ${o.interference}<br/>${o.notes}${imgHtml(o.id)}`;
        return `
        <Placemark>
          <name>${escapeXml(o.name)}</name>
          <styleUrl>#style-obs</styleUrl>
          <description><![CDATA[${desc}]]></description>
          <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${o.point.lon.toFixed(8)},${o.point.lat.toFixed(8)},${o.point.elevation.toFixed(2)}</coordinates></Point>
        </Placemark>`;
      });
      folders.push(`<Folder><name>Observaciones Geológicas y Pozos</name>${obsPms.join('')}</Folder>`);
    }

    return `<Folder><name>01_DATOS_CORREGIDOS</name><visibility>1</visibility>${folders.join('')}</Folder>`;
  };

  const buildRawFolder = (visible: boolean) => {
    const vis = visible ? 1 : 0;
    const rawFolders: string[] = [];
    project.lines.forEach((line: SurveyLine) => {
      const pms = line.rawPoints.map((rp) => {
        const desc = `${line.name} · ${rp.label} (BRUTO) | Precisión: ±${rp.accuracy.toFixed(1)} m (${rp.qualityLabel}) | Satélites: ${rp.satellitesUsed ?? '—'} (${rp.constellations || '—'}) | HDOP: ${rp.hdop ?? '—'} | Usuario: ${rp.capturedBy}`;
        return `
        <Placemark>
          <name>${escapeXml(`${rp.label} (Bruto)`)}</name>
          <visibility>${vis}</visibility>
          <styleUrl>#style-raw-pt</styleUrl>
          <description><![CDATA[${desc}]]></description>
          <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${rp.lon.toFixed(8)},${rp.lat.toFixed(8)},${rp.elevation.toFixed(2)}</coordinates></Point>
        </Placemark>`;
      });
      rawFolders.push(`<Folder><name>${escapeXml(line.name)} (Bruto)</name><visibility>${vis}</visibility>${pms.join('')}</Folder>`);
    });
    return `<Folder><name>02_DATOS_BRUTOS_COMPARATIVA</name><visibility>${vis}</visibility>${rawFolders.join('')}</Folder>`;
  };

  let body = '';
  if (mode === 'corrected') body = buildCorrectedFolder();
  else if (mode === 'raw') body = buildRawFolder(true);
  else body = buildCorrectedFolder() + buildRawFolder(false);

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(`${project.projectKey} (${mode.toUpperCase()})`)}</name>
    <description><![CDATA[Generado con P&RG GeoCampo ${APP_VERSION} · Área ${project.areaCode} · Fecha ${project.date}]]></description>
    ${styles.join('')}
    ${body}
  </Document>
</kml>`;
}

export function generateKmlBlob(project: GeoProject, mode: 'corrected' | 'raw'): { blob: Blob; filename: string } {
  const xml = buildKmlXml(project, mode);
  const suffix = mode === 'corrected' ? '_CORREGIDO.kml' : '_BRUTO.kml';
  return {
    blob: new Blob([xml], { type: 'application/vnd.google-earth.kml+xml' }),
    filename: `${project.projectKey}${suffix}`,
  };
}

export async function generateKmzBlob(project: GeoProject): Promise<{ blob: Blob; filename: string; photoCount: number }> {
  const zip = new JSZip();
  const photoRefs = new Map<string, string[]>();
  let photoCount = 0;

  const addPhotos = (ownerId: string, photos: { id: string; kmzDataUrl: string }[]) => {
    const names: string[] = [];
    photos.forEach((ph, idx) => {
      const b64 = ph.kmzDataUrl.split(',')[1];
      if (!b64) return;
      const fname = `files/${ownerId}_${idx + 1}.jpg`;
      zip.file(fname, b64, { base64: true });
      names.push(fname);
      photoCount++;
    });
    if (names.length > 0) photoRefs.set(ownerId, names);
  };

  project.lines.forEach((l) => addPhotos(l.id, l.photos));
  project.sevs.forEach((s) => addPhotos(s.id, s.photos));
  project.observations.forEach((o) => addPhotos(o.id, o.photos));

  const xml = buildKmlXml(project, 'unified', photoRefs);
  zip.file('doc.kml', xml);

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return { blob, filename: `${project.projectKey}_COMPLETO.kmz`, photoCount };
}

export async function shareOrDownloadFile(blob: Blob, filename: string, title?: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    const written = await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Cache,
    });
    await Share.share({
      title: title || filename,
      text: `P&RG GeoCampo ${APP_VERSION} · ${filename}`,
      url: written.uri,
      dialogTitle: 'Compartir por OneDrive, Slack, Drive o WhatsApp',
    });
  } else {
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title: title || filename,
          text: `P&RG GeoCampo ${APP_VERSION} · ${filename}`,
          files: [file],
        });
        return;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      // Fallback to direct download below
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

export async function shareViaBluetooth(blob: Blob, filename: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    try {
      await BluetoothShare.sendFile({
        fileName: filename,
        base64Data: base64,
        mimeType: 'application/zip',
        preferBluetooth: true,
      });
      return;
    } catch {
      // Fall back to standard system share chooser (includes Quick Share / Bluetooth)
      await shareOrDownloadFile(blob, filename, 'Enviar proyecto por Bluetooth / Quick Share');
      return;
    }
  }
  await shareOrDownloadFile(blob, filename, 'Enviar proyecto (AirDrop / Compartir)');
}
