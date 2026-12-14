import React, { useRef, useState } from 'react';
import { FolderPlus, FolderOpen, GitMerge, Trash2, Check, Upload, Layers, Calendar, Bluetooth, ArrowRight } from 'lucide-react';
import { APP_VERSION, AREAS_PRG, EQUIPMENT_LIST, GeoProject } from '../types';
import { buildProjectKey } from '../lib/geodesy';
import { exportProjectPackage, importProjectPackage, mergeProjects } from '../lib/storage';
import { shareViaBluetooth } from '../lib/exporters';

interface Props {
  projects: GeoProject[];
  activeProject: GeoProject;
  onSelectProject: (p: GeoProject) => void;
  onUpdateProject: (p: GeoProject) => void;
  onCreateProject: () => void;
  onDeleteProject: (id: string) => void;
  onImportProject: (p: GeoProject) => void;
  onContinueToCapture: () => void;
}

export const ProjectSetup: React.FC<Props> = ({
  projects,
  activeProject,
  onSelectProject,
  onUpdateProject,
  onCreateProject,
  onDeleteProject,
  onImportProject,
  onContinueToCapture,
}) => {
  const openInputRef = useRef<HTMLInputElement>(null);
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const updateField = <K extends keyof GeoProject>(field: K, value: GeoProject[K]) => {
    const next = { ...activeProject, [field]: value };
    next.projectKey = buildProjectKey(next.date, next.areaCode, next.shortName);
    onUpdateProject(next);
  };

  const handleOpenPackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imported = await importProjectPackage(file);
      onImportProject(imported);
      setStatusMsg(`Proyecto "${imported.projectKey}" cargado correctamente.`);
    } catch (err) {
      setStatusMsg(`Error al abrir proyecto: ${(err as Error).message}`);
    }
  };

  const handleMergePackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const incoming = await importProjectPackage(file);
      const { merged, summary } = mergeProjects(activeProject, incoming);
      onUpdateProject(merged);
      setStatusMsg(summary);
    } catch (err) {
      setStatusMsg(`Error al unir sesión: ${(err as Error).message}`);
    }
  };

  return (
    <div className="p-3.5 pb-24 space-y-4 max-w-2xl mx-auto">
      {/* Active Project Key Banner */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#914824]">Clave Oficial del Proyecto</div>
            <div className="font-mono text-base sm:text-lg font-extrabold text-[#4D7F34] break-all mt-0.5">
              {activeProject.projectKey}
            </div>
          </div>
          <button
            type="button"
            onClick={onCreateProject}
            className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#4D7F34] text-white text-xs font-bold shadow active:scale-95"
          >
            <FolderPlus className="w-4 h-4" /> Nuevo
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center bg-[#f7f1ea] rounded-xl p-2">
          <div>
            <div className="text-lg font-extrabold text-[#2B2D2A]">{activeProject.lines.length}</div>
            <div className="text-[11px] text-[#575756] font-semibold">Tendidos</div>
          </div>
          <div>
            <div className="text-lg font-extrabold text-[#914824]">{activeProject.sevs.length}</div>
            <div className="text-[11px] text-[#575756] font-semibold">SEV</div>
          </div>
          <div>
            <div className="text-lg font-extrabold text-[#4D7F34]">{activeProject.observations.length}</div>
            <div className="text-[11px] text-[#575756] font-semibold">Obs / Pozos</div>
          </div>
        </div>
      </div>

      {/* Project Metadata Form */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#575756]">Datos del Estudio</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-[#2B2D2A] flex items-center gap-1 mb-1">
              <Calendar className="w-3.5 h-3.5 text-[#4D7F34]" /> Fecha del levantamiento *
            </label>
            <input
              type="date"
              required
              value={activeProject.date}
              onChange={(e) => updateField('date', e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-[#F6F4EF] px-3 py-2.5 text-sm font-semibold"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Área / Disciplina P&amp;RG *</label>
            <select
              value={activeProject.areaCode}
              onChange={(e) => updateField('areaCode', e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-[#F6F4EF] px-3 py-2.5 text-sm font-semibold"
            >
              {AREAS_PRG.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-[#2B2D2A] block mb-1">
            Nombre corto del proyecto (editable en cualquier momento)
          </label>
          <input
            type="text"
            value={activeProject.shortName}
            onChange={(e) => updateField('shortName', e.target.value)}
            placeholder="Ej. Predio_San_Jose (puede definirse después en campo)"
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold"
          />
          <p className="text-[11px] text-[#575756] mt-1">
            La clave maestra se actualiza automáticamente sin acentos ni espacios.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Responsable de GPS *</label>
            <input
              type="text"
              value={activeProject.gpsResponsible}
              onChange={(e) => updateField('gpsResponsible', e.target.value)}
              placeholder="Nombre de quien registra coordenadas"
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Operador del equipo</label>
            <input
              type="text"
              value={activeProject.equipmentOperator}
              onChange={(e) => updateField('equipmentOperator', e.target.value)}
              placeholder="Operador TEMFN / SEV / Sismógrafo"
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Equipo geofísico principal</label>
            <select
              value={activeProject.equipmentType}
              onChange={(e) => updateField('equipmentType', e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-[#F6F4EF] px-3 py-2 text-sm"
            >
              {EQUIPMENT_LIST.map((eq) => (
                <option key={eq} value={eq}>
                  {eq}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Etiqueta de este teléfono</label>
            <input
              type="text"
              value={activeProject.deviceLabel}
              onChange={(e) => updateField('deviceLabel', e.target.value)}
              placeholder="Ej. Celular Campo 1"
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onContinueToCapture}
          className="w-full py-3.5 rounded-xl bg-[#4D7F34] text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <span>Continuar a Paso 2: Captura en Campo</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Project Package (.prgproj) Continuity & Multi-Phone Merge */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#914824]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#575756]">
            Paquetes de Proyecto (.prgproj) y Continuidad en Equipo
          </h2>
        </div>
        <p className="text-xs text-[#575756] leading-relaxed">
          Abre un proyecto preparado en gabinete (con polígonos y capas de referencia) o une la sesión de otro compañero si cambiaron de teléfono o trabajaron en paralelo.
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => openInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-[#4D7F34] text-[#4D7F34] bg-[#4D7F34]/5 font-bold text-xs active:scale-95"
          >
            <FolderOpen className="w-4 h-4" /> Abrir .prgproj
          </button>
          <button
            type="button"
            onClick={() => mergeInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#914824] text-white font-bold text-xs shadow active:scale-95"
          >
            <GitMerge className="w-4 h-4" /> Unir Sesiones
          </button>
        </div>

        <button
          type="button"
          onClick={async () => {
            try {
              setStatusMsg('Preparando paquete para Bluetooth...');
              const { blob, filename } = await exportProjectPackage(activeProject, false, true);
              await shareViaBluetooth(blob, filename);
              setStatusMsg(`✓ ${filename} listo para enviar por Bluetooth / Quick Share / AirDrop.`);
            } catch (err) {
              setStatusMsg(`Error al enviar por Bluetooth: ${(err as Error).message}`);
            }
          }}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#1d4ed8] text-white font-bold text-xs shadow active:scale-95"
        >
          <Bluetooth className="w-4 h-4" /> Enviar Proyecto por Bluetooth (sin internet)
        </button>

        <input ref={openInputRef} type="file" accept=".prgproj,.zip,.json" className="hidden" onChange={handleOpenPackage} />
        <input ref={mergeInputRef} type="file" accept=".prgproj,.zip,.json" className="hidden" onChange={handleMergePackage} />

        {statusMsg && (
          <div className="rounded-xl bg-[#4D7F34]/12 border border-[#4D7F34]/30 px-3 py-2 text-xs font-semibold text-[#3b6327]">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Saved Projects List */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#575756]">
            Proyectos Guardados en el Dispositivo ({projects.length})
          </h2>
          <span className="text-[11px] text-[#575756] flex items-center gap-1">
            <Upload className="w-3 h-3" /> Guardado automático
          </span>
        </div>

        <div className="divide-y divide-stone-100">
          {projects.map((p) => {
            const isActive = p.id === activeProject.id;
            return (
              <div
                key={p.id}
                onClick={() => onSelectProject(p)}
                className={`py-2.5 px-2.5 rounded-xl flex items-center justify-between gap-2 cursor-pointer transition ${
                  isActive ? 'bg-[#4D7F34]/10 border border-[#4D7F34]/30' : 'hover:bg-stone-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {isActive && <Check className="w-3.5 h-3.5 text-[#4D7F34] shrink-0" />}
                    <span className="font-mono text-xs font-bold text-[#2B2D2A] truncate">{p.projectKey}</span>
                  </div>
                  <div className="text-[11px] text-[#575756] mt-0.5">
                    {p.date} · {p.lines.length} tendidos · {p.sevs.length} SEV · {p.observations.length} obs.
                  </div>
                </div>
                {projects.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`¿Eliminar el proyecto "${p.projectKey}" de este teléfono?`)) {
                        onDeleteProject(p.id);
                      }
                    }}
                    className="p-2 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50"
                    title="Eliminar proyecto"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {/* App Version Info Card */}
      <div className="bg-[#f7f1ea] rounded-2xl px-4 py-3 border border-[#C7A07C]/50 flex items-center justify-between text-xs">
        <div>
          <div className="font-bold text-[#2B2D2A]">P&amp;RG GeoCampo</div>
          <div className="text-[11px] text-[#575756]">Peligros y Riesgos Geológicos</div>
        </div>
        <span className="font-mono font-extrabold px-2.5 py-1 rounded-lg bg-[#4D7F34] text-white text-xs">
          {APP_VERSION}
        </span>
      </div>
    </div>
  );
};
