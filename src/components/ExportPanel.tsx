import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Globe,
  Share2,
  Package,
  Wifi,
  Bluetooth,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { GeoProject } from '../types';
import {
  generateExcelBlob,
  generateKmlBlob,
  generateKmzBlob,
  shareOrDownloadFile,
  shareViaBluetooth,
} from '../lib/exporters';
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
  const [lightDelivery, setLightDelivery] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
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

  const runAction = async (label: string, fn: () => Promise<string>) => {
    setExporting(true);
    setFeedback(label);
    try {
      const doneMsg = await fn();
      setFeedback(doneMsg);
    } catch (e) {
      setFeedback(`Error al exportar: ${(e as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const handleMainDelivery = () =>
    runAction('Generando entrega para gabinete...', async () => {
      const excel = generateExcelBlob(project);
      await shareOrDownloadFile(excel.blob, excel.filename, 'Excel P&RG');
      if (lightDelivery) {
        const kml = generateKmlBlob(project, 'corrected');
        await shareOrDownloadFile(kml.blob, kml.filename, 'KML Corregido');
        return `✓ Entrega ligera lista: ${excel.filename} y ${kml.filename}.`;
      }
      const kmz = await generateKmzBlob(project);
      await shareOrDownloadFile(kmz.blob, kmz.filename, 'KMZ Completo P&RG');
      return `✓ Entrega completa lista: ${excel.filename} y ${kmz.filename} (${kmz.photoCount} foto(s)).`;
    });

  const handleBluetoothProject = () =>
    runAction('Preparando proyecto para envío por Bluetooth...', async () => {
      const { blob, filename } = await exportProjectPackage(project, false, true);
      await shareViaBluetooth(blob, filename);
      return `✓ ${filename} enviado (${fmtBytes(blob.size)}). El destinatario lo abre en Proyecto → Unir Sesiones.`;
    });

  const handleSharePrgProj = (includePhotos: boolean) =>
    runAction('Generando paquete .prgproj...', async () => {
      const { blob, filename } = await exportProjectPackage(project, includePhotos, false);
      await shareOrDownloadFile(blob, filename, 'Paquete de Proyecto .prgproj');
      return `✓ ${filename} generado (${fmtBytes(blob.size)}).`;
    });

  const missingResponsible = !project.gpsResponsible.trim();
  const openLinesCount = project.lines.filter((l) => l.status !== 'completado').length;
  const totalElements = project.lines.length + project.sevs.length + project.observations.length;
  const mainDeliverySize = lightDelivery
    ? stats.excelBytes + stats.kmlCorrBytes
    : stats.excelBytes + stats.kmzBytes;

  return (
    <div className="p-3.5 pb-24 space-y-3.5 max-w-2xl mx-auto">
      {/* Project Readiness Summary */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-2">
        <div className="text-[11px] font-bold uppercase text-[#914824]">Resumen del Proyecto</div>
        <div className="font-mono font-extrabold text-sm text-[#4D7F34] break-all">{project.projectKey}</div>
        <div className="text-xs text-[#575756]">
          {project.lines.length} tendido(s) · {project.sevs.length} SEV · {project.observations.length} observación(es) · {stats.photoCount} foto(s)
        </div>

        <div className="pt-2 border-t border-stone-100 space-y-1 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              {missingResponsible ? (
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#4D7F34]" />
              )}
              {missingResponsible ? 'Falta Responsable de GPS' : `Responsable GPS: ${project.gpsResponsible}`}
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
                  ? `${openLinesCount} tendido(s) sin ficha de cierre`
                  : 'Todos los tendidos finalizados'}
            </span>
            {(totalElements === 0 || openLinesCount > 0) && onJumpToCapture && (
              <button type="button" onClick={onJumpToCapture} className="text-[11px] font-bold text-[#914824] underline">
                Revisar
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Card 1: Main Gabinete Delivery (Excel + KMZ or Light KML) */}
      <div className="bg-white rounded-2xl p-4 border-2 border-[#4D7F34] shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#2B2D2A] flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-[#4D7F34]" />
              1. Entrega para Gabinete
            </h2>
            <p className="text-xs text-[#575756] mt-0.5">
              Genera el <b>Excel estructurado P&amp;RG</b> (corregido + hoja única de datos brutos) y el archivo para <b>Google Earth</b>.
            </p>
          </div>
          <span className="shrink-0 font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f7f1ea] text-[#914824]">
            ~{fmtBytes(mainDeliverySize)}
          </span>
        </div>

        {/* Clean 2-option delivery toggle */}
        <div className="grid grid-cols-2 gap-1.5 bg-[#f7f1ea] p-1 rounded-xl border border-[#C7A07C]/50 text-xs">
          <button
            type="button"
            onClick={() => setLightDelivery(false)}
            className={`py-2 px-2 rounded-lg font-bold transition ${
              !lightDelivery ? 'bg-[#4D7F34] text-white shadow-xs' : 'text-[#575756]'
            }`}
          >
            Completo (Excel + KMZ)
          </button>
          <button
            type="button"
            onClick={() => setLightDelivery(true)}
            className={`py-2 px-2 rounded-lg font-bold transition ${
              lightDelivery ? 'bg-[#4D7F34] text-white shadow-xs' : 'text-[#575756]'
            }`}
          >
            Ligero (Excel + KML)
          </button>
        </div>

        {!lightDelivery && stats.kmzBytes > 1024 * 1024 && (
          <div className="flex items-start gap-2 text-[11px] text-[#575756] bg-[#F6F4EF] rounded-xl p-2.5">
            <Wifi className="w-4 h-4 text-[#914824] shrink-0 mt-0.5" />
            <span>
              El KMZ incluye {stats.photoCount} foto(s) (~{fmtBytes(stats.kmzBytes)}). Con señal celular débil puedes elegir <b>Ligero (Excel + KML)</b> y enviar el KMZ completo al contar con Wi-Fi.
            </span>
          </div>
        )}

        <button
          type="button"
          disabled={exporting}
          onClick={handleMainDelivery}
          className="w-full py-3.5 rounded-xl bg-[#4D7F34] text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <Share2 className="w-4 h-4" />
          {exporting ? 'Generando archivos...' : 'Exportar y Compartir (OneDrive / Slack / Drive)'}
        </button>
      </div>

      {/* Card 2: Transfer Project to Another Phone */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#2B2D2A] flex items-center gap-1.5">
              <Package className="w-4 h-4 text-[#1d4ed8]" />
              2. Pasar Proyecto a Otro Teléfono
            </h2>
            <p className="text-xs text-[#575756] mt-0.5">
              Para continuar el levantamiento en otro equipo o unir sesiones de dos brigadas.
            </p>
          </div>
          <span className="shrink-0 font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8]">
            ~{fmtBytes(stats.projLightBytes)}
          </span>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={handleBluetoothProject}
          className="w-full py-3 rounded-xl bg-[#1d4ed8] text-white font-extrabold text-xs sm:text-sm shadow flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <Bluetooth className="w-4 h-4" />
          Enviar por Bluetooth / Cercano (sin internet)
        </button>

        <button
          type="button"
          disabled={exporting}
          onClick={() => handleSharePrgProj(false)}
          className="w-full py-2.5 rounded-xl border border-stone-300 bg-[#F6F4EF] text-[#2B2D2A] font-bold text-xs"
        >
          Compartir archivo .prgproj por WhatsApp / OneDrive
        </button>
      </div>

      {/* Collapsible Advanced Individual Exports */}
      <div className="bg-white rounded-2xl border border-[#C7A07C]/45 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-[#575756]"
        >
          <span>Opciones avanzadas (descargar archivos por separado)</span>
          {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showAdvanced && (
          <div className="px-4 pb-4 pt-1 border-t border-stone-100 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              disabled={exporting}
              onClick={() =>
                runAction('Generando Excel...', async () => {
                  const f = generateExcelBlob(project);
                  await shareOrDownloadFile(f.blob, f.filename, 'Excel P&RG');
                  return `✓ ${f.filename} listo (${fmtBytes(f.blob.size)}).`;
                })
              }
              className="p-2.5 rounded-xl bg-[#F6F4EF] border border-stone-200 font-bold text-left flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5"><FileSpreadsheet className="w-4 h-4 text-[#4D7F34]" /> Solo Excel (.xlsx)</span>
              <span className="font-mono text-[10px] text-[#575756]">{fmtBytes(stats.excelBytes)}</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() =>
                runAction('Generando KMZ...', async () => {
                  const f = await generateKmzBlob(project);
                  await shareOrDownloadFile(f.blob, f.filename, 'KMZ Completo');
                  return `✓ ${f.filename} listo (${fmtBytes(f.blob.size)}).`;
                })
              }
              className="p-2.5 rounded-xl bg-[#F6F4EF] border border-stone-200 font-bold text-left flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5"><Globe className="w-4 h-4 text-[#4D7F34]" /> Solo KMZ con fotos</span>
              <span className="font-mono text-[10px] text-[#575756]">{fmtBytes(stats.kmzBytes)}</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() =>
                runAction('Generando KML corregido...', async () => {
                  const f = generateKmlBlob(project, 'corrected');
                  await shareOrDownloadFile(f.blob, f.filename, 'KML Corregido');
                  return `✓ ${f.filename} listo (${fmtBytes(f.blob.size)}).`;
                })
              }
              className="p-2.5 rounded-xl bg-[#F6F4EF] border border-stone-200 font-bold text-left flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5"><Globe className="w-4 h-4 text-[#914824]" /> Solo KML Corregido</span>
              <span className="font-mono text-[10px] text-[#575756]">{fmtBytes(stats.kmlCorrBytes)}</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() =>
                runAction('Generando KML bruto...', async () => {
                  const f = generateKmlBlob(project, 'raw');
                  await shareOrDownloadFile(f.blob, f.filename, 'KML Bruto');
                  return `✓ ${f.filename} listo (${fmtBytes(f.blob.size)}).`;
                })
              }
              className="p-2.5 rounded-xl bg-[#F6F4EF] border border-stone-200 font-bold text-left flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5"><Globe className="w-4 h-4 text-red-600" /> Solo KML Datos Brutos</span>
              <span className="font-mono text-[10px] text-[#575756]">{fmtBytes(stats.kmlRawBytes)}</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => handleSharePrgProj(true)}
              className="sm:col-span-2 p-2.5 rounded-xl bg-[#F6F4EF] border border-stone-200 font-bold text-left flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5"><Package className="w-4 h-4 text-[#914824]" /> Respaldo integral .prgproj (con fotografías)</span>
              <span className="font-mono text-[10px] text-[#575756]">{fmtBytes(stats.projFullBytes)}</span>
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div className="rounded-xl bg-[#4D7F34]/12 border border-[#4D7F34]/35 px-3.5 py-2.5 text-xs font-semibold text-[#3b6327]">
          {feedback}
        </div>
      )}
    </div>
  );
};
