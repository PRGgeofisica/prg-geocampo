import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Globe, Share2, Package, CheckSquare, Square, Wifi, Bluetooth, AlertCircle, CheckCircle2 } from 'lucide-react';
import { GeoProject } from '../types';
import { generateExcelBlob, generateKmlBlob, generateKmzBlob, shareOrDownloadFile, shareViaBluetooth } from '../lib/exporters';
import { exportProjectPackage } from '../lib/storage';

interface Props {
  project: GeoProject;
  onJumpToProject?: () => void;
  onJumpToCapture?: () => void;
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ExportPanel: React.FC<Props> = ({ project, onJumpToProject, onJumpToCapture }) => {
  const [selExcel, setSelExcel] = useState(true);
  const [selKmz, setSelKmz] = useState(true);
  const [selKmlCorr, setSelKmlCorr] = useState(false);
  const [selKmlRaw, setSelKmlRaw] = useState(false);
  const [selProjLight, setSelProjLight] = useState(false);
  const [selProjFull, setSelProjFull] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState('');

  const stats = useMemo(() => {
    const totalPoints =
      project.lines.reduce((s, l) => s + l.correctedPoints.length + l.rawPoints.length, 0) +
      project.sevs.length +
      project.observations.length;
    const allPhotos = [
      ...project.lines.flatMap((l) => l.photos),
      ...project.sevs.flatMap((s) => s.photos),
      ...project.observations.flatMap((o) => o.photos),
    ];
    const photoBytes = allPhotos.reduce((s, ph) => s + (ph.approxBytes || 180000), 0);
    const baseTextBytes = Math.max(14000, totalPoints * 550);
    return {
      photoCount: allPhotos.length,
      excelBytes: Math.max(18000, totalPoints * 650),
      kmlCorrBytes: Math.max(6000, totalPoints * 320),
      kmlRawBytes: Math.max(5000, totalPoints * 260),
      kmzBytes: Math.round(baseTextBytes * 0.35 + photoBytes),
      projLightBytes: Math.max(8000, Math.round(baseTextBytes * 0.45)),
      projFullBytes: Math.round(baseTextBytes * 0.45 + photoBytes),
    };
  }, [project]);

  const handleExportSingle = async (kind: 'excel' | 'kmz' | 'kml_corr' | 'kml_raw' | 'proj_light' | 'proj_full') => {
    setExporting(true);
    setFeedback('Generando archivo...');
    try {
      if (kind === 'excel') {
        const { blob, filename } = generateExcelBlob(project);
        await shareOrDownloadFile(blob, filename, 'Excel P&RG');
        setFeedback(`✓ ${filename} generado (${fmtBytes(blob.size)}).`);
      } else if (kind === 'kmz') {
        const { blob, filename, photoCount } = await generateKmzBlob(project);
        await shareOrDownloadFile(blob, filename, 'KMZ Completo P&RG');
        setFeedback(`✓ ${filename} generado con ${photoCount} foto(s) (${fmtBytes(blob.size)}).`);
      } else if (kind === 'kml_corr') {
        const { blob, filename } = generateKmlBlob(project, 'corrected');
        await shareOrDownloadFile(blob, filename, 'KML Corregido');
        setFeedback(`✓ ${filename} generado (${fmtBytes(blob.size)}).`);
      } else if (kind === 'kml_raw') {
        const { blob, filename } = generateKmlBlob(project, 'raw');
        await shareOrDownloadFile(blob, filename, 'KML Bruto');
        setFeedback(`✓ ${filename} generado (${fmtBytes(blob.size)}).`);
      } else if (kind === 'proj_light') {
        const { blob, filename } = await exportProjectPackage(project, false);
        await shareOrDownloadFile(blob, filename, 'Sesión Ligera .prgproj');
        setFeedback(`✓ ${filename} generado (${fmtBytes(blob.size)}).`);
      } else {
        const { blob, filename } = await exportProjectPackage(project, true);
        await shareOrDownloadFile(blob, filename, 'Proyecto Completo .prgproj');
        setFeedback(`✓ ${filename} generado (${fmtBytes(blob.size)}).`);
      }
    } catch (e) {
      setFeedback(`Error al exportar: ${(e as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const handleExportSelected = async () => {
    const queue: ('excel' | 'kmz' | 'kml_corr' | 'kml_raw' | 'proj_light' | 'proj_full')[] = [];
    if (selExcel) queue.push('excel');
    if (selKmz) queue.push('kmz');
    if (selKmlCorr) queue.push('kml_corr');
    if (selKmlRaw) queue.push('kml_raw');
    if (selProjLight) queue.push('proj_light');
    if (selProjFull) queue.push('proj_full');

    if (queue.length === 0) {
      setFeedback('Selecciona al menos un formato para exportar.');
      return;
    }

    for (const item of queue) {
      await handleExportSingle(item);
    }
  };

  const items = [
    {
      key: 'excel' as const,
      checked: selExcel,
      toggle: () => setSelExcel((v) => !v),
      icon: FileSpreadsheet,
      title: 'Excel Estructurado P&RG (.xlsx)',
      desc: 'Resumen, Coordenadas Consolidadas, hojas por tendido, SEV, Observaciones y hoja única Datos_Brutos_GPS.',
      size: fmtBytes(stats.excelBytes),
    },
    {
      key: 'kmz' as const,
      checked: selKmz,
      toggle: () => setSelKmz((v) => !v),
      icon: Globe,
      title: `KMZ Unificado con Fotografías (${stats.photoCount} foto${stats.photoCount === 1 ? '' : 's'})`,
      desc: 'Carpeta 01_DATOS_CORREGIDOS visible + 02_DATOS_BRUTOS oculta y fotografías embebidas.',
      size: fmtBytes(stats.kmzBytes),
    },
    {
      key: 'kml_corr' as const,
      checked: selKmlCorr,
      toggle: () => setSelKmlCorr((v) => !v),
      icon: Globe,
      title: 'KML Corregido Ligero (sin fotos)',
      desc: 'Ideal para envío rápido con señal celular limitada o revisión inmediata en Google Earth.',
      size: fmtBytes(stats.kmlCorrBytes),
    },
    {
      key: 'kml_raw' as const,
      checked: selKmlRaw,
      toggle: () => setSelKmlRaw((v) => !v),
      icon: Globe,
      title: 'KML Datos Brutos GPS',
      desc: 'Solo las lecturas originales de campo con precisión, satélites y HDOP.',
      size: fmtBytes(stats.kmlRawBytes),
    },
    {
      key: 'proj_light' as const,
      checked: selProjLight,
      toggle: () => setSelProjLight((v) => !v),
      icon: Package,
      title: 'Paquete de Proyecto Ligero (.prgproj)',
      desc: 'Para transferir o unir sesiones entre compañeros en campo (sin fotos pesadas).',
      size: fmtBytes(stats.projLightBytes),
    },
    {
      key: 'proj_full' as const,
      checked: selProjFull,
      toggle: () => setSelProjFull((v) => !v),
      icon: Package,
      title: 'Paquete de Proyecto Completo (.prgproj)',
      desc: 'Respaldo integral con capas de referencia, datos corregidos, brutos y todas las fotos.',
      size: fmtBytes(stats.projFullBytes),
    },
  ];

  const missingResponsible = !project.gpsResponsible.trim();
  const openLinesCount = project.lines.filter((l) => l.status !== 'completado').length;
  const totalElements = project.lines.length + project.sevs.length + project.observations.length;

  return (
    <div className="p-3.5 pb-24 space-y-3.5 max-w-2xl mx-auto">
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-2">
        <div className="text-[11px] font-bold uppercase text-[#914824]">Paso 4 · Revisar y Exportar</div>
        <div className="font-mono font-extrabold text-sm text-[#4D7F34] break-all">{project.projectKey}</div>
        <div className="text-xs text-[#575756]">
          {project.lines.length} tendido(s) · {project.sevs.length} SEV · {project.observations.length} observación(es) · {stats.photoCount} foto(s)
        </div>

        {/* Pre-export quick quality checklist */}
        <div className="pt-2 border-t border-stone-100 space-y-1 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              {missingResponsible ? (
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#4D7F34]" />
              )}
              {missingResponsible ? 'Falta capturar Responsable de GPS' : `Responsable GPS: ${project.gpsResponsible}`}
            </span>
            {missingResponsible && onJumpToProject && (
              <button type="button" onClick={onJumpToProject} className="text-[11px] font-bold text-[#914824] underline">
                Completar
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              {totalElements === 0 || openLinesCount > 0 ? (
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#4D7F34]" />
              )}
              {totalElements === 0
                ? 'Aún no hay elementos capturados'
                : openLinesCount > 0
                  ? `${openLinesCount} tendido(s) aún en curso (sin ficha de cierre)`
                  : 'Todos los tendidos con ficha cerrada'}
            </span>
            {(totalElements === 0 || openLinesCount > 0) && onJumpToCapture && (
              <button type="button" onClick={onJumpToCapture} className="text-[11px] font-bold text-[#914824] underline">
                Revisar
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Data Tip */}
      {stats.kmzBytes > 1024 * 1024 && (
        <div className="bg-[#f7f1ea] border border-[#C7A07C] rounded-xl p-3 text-xs text-[#575756] flex items-start gap-2">
          <Wifi className="w-4 h-4 text-[#914824] shrink-0 mt-0.5" />
          <div>
            <b>Sugerencia de datos móviles:</b> El KMZ con fotos pesa aprox. <b>{fmtBytes(stats.kmzBytes)}</b>. Si estás en zona con señal débil, puedes enviar primero el <b>Excel + KML Corregido Ligero</b> y subir el KMZ completo al tener Wi-Fi.
          </div>
        </div>
      )}

      {/* Checklist of Exportables */}
      <div className="space-y-2">
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <div
              key={it.key}
              className={`bg-white rounded-2xl p-3.5 border transition flex items-start gap-3 ${
                it.checked ? 'border-[#4D7F34] shadow-sm' : 'border-[#C7A07C]/40'
              }`}
            >
              <button type="button" onClick={it.toggle} className="mt-0.5 text-[#4D7F34]">
                {it.checked ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-stone-400" />}
              </button>
              <div className="flex-1 min-w-0" onClick={it.toggle}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs sm:text-sm text-[#2B2D2A] flex items-center gap-1.5">
                    <Icon className="w-4 h-4 text-[#4D7F34] shrink-0" />
                    {it.title}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f7f1ea] text-[#914824]">
                    {it.size}
                  </span>
                </div>
                <p className="text-[11px] text-[#575756] mt-0.5 leading-snug">{it.desc}</p>
              </div>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExportSingle(it.key)}
                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[#f7f1ea] text-[#4D7F34] text-xs font-bold hover:bg-[#4D7F34] hover:text-white transition"
              >
                Enviar
              </button>
            </div>
          );
        })}
      </div>

      {/* Main Share Action */}
      <button
        type="button"
        disabled={exporting}
        onClick={handleExportSelected}
        className="w-full py-4 rounded-2xl bg-[#4D7F34] text-white font-extrabold text-sm shadow-lg flex items-center justify-center gap-2 active:scale-[0.98]"
      >
        <Share2 className="w-5 h-5" />
        {exporting ? 'Generando archivos...' : 'Generar y Compartir Seleccionados (OneDrive / Slack / Drive)'}
      </button>

      {/* Dedicated Offline Bluetooth / Quick Share / AirDrop Project Transfer */}
      <button
        type="button"
        disabled={exporting}
        onClick={async () => {
          setExporting(true);
          setFeedback('Preparando proyecto para envío por Bluetooth...');
          try {
            const { blob, filename } = await exportProjectPackage(project, false, true);
            await shareViaBluetooth(blob, filename);
            setFeedback(`✓ ${filename} listo para enviar por Bluetooth / Quick Share / AirDrop (${fmtBytes(blob.size)}).`);
          } catch (e) {
            setFeedback(`Error al enviar por Bluetooth: ${(e as Error).message}`);
          } finally {
            setExporting(false);
          }
        }}
        className="w-full py-3.5 rounded-2xl bg-[#1d4ed8] text-white font-extrabold text-sm shadow flex items-center justify-center gap-2 active:scale-[0.98]"
      >
        <Bluetooth className="w-5 h-5" />
        Enviar Proyecto por Bluetooth / Cercano (sin internet)
      </button>

      {feedback && (
        <div className="rounded-xl bg-[#4D7F34]/12 border border-[#4D7F34]/35 px-3.5 py-2.5 text-xs font-semibold text-[#3b6327]">
          {feedback}
        </div>
      )}
    </div>
  );
};
