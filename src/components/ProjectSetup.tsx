import React, { useEffect, useRef, useState } from 'react';
import {
  FolderPlus,
  FolderOpen,
  GitMerge,
  Trash2,
  Check,
  Layers,
  Calendar,
  Bluetooth,
  ArrowRight,
  Lock,
  Save,
  X,
} from 'lucide-react';
import { APP_VERSION, AREAS_PRG, EQUIPMENT_LIST, GeoProject } from '../types';
import { buildProjectKey } from '../lib/geodesy';
import { exportProjectPackage, importProjectPackage, mergeProjects } from '../lib/storage';
import { shareViaBluetooth } from '../lib/exporters';

export interface NewProjectDraft {
  date: string;
  areaCode: string;
  shortName: string;
  gpsResponsible: string;
  equipmentOperator: string;
  equipmentType: string;
  deviceLabel: string;
}

interface Props {
  projects: GeoProject[];
  activeProject: GeoProject | null;
  onSelectProject: (p: GeoProject) => void;
  onUpdateProject: (p: GeoProject) => void;
  onCreateConfirmedProject: (draft: NewProjectDraft) => void;
  onDeleteProject: (id: string) => void;
  onImportProject: (p: GeoProject) => void;
  onContinueToCapture: () => void;
  notice?: string;
}

function emptyDraft(defaultDevice: string): NewProjectDraft {
  return {
    date: new Date().toISOString().slice(0, 10),
    areaCode: 'EG',
    shortName: '',
    gpsResponsible: '',
    equipmentOperator: '',
    equipmentType: EQUIPMENT_LIST[0],
    deviceLabel: defaultDevice,
  };
}

export const ProjectSetup: React.FC<Props> = ({
  projects,
  activeProject,
  onSelectProject,
  onUpdateProject,
  onCreateConfirmedProject,
  onDeleteProject,
  onImportProject,
  onContinueToCapture,
  notice,
}) => {
  const openInputRef = useRef<HTMLInputElement>(null);
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Creation mode with explicit lock (cannot create ghost projects accidentally)
  const [creating, setCreating] = useState<boolean>(!activeProject);
  const [createDraft, setCreateDraft] = useState<NewProjectDraft>(() =>
    emptyDraft(activeProject?.deviceLabel || 'Móvil Campo')
  );

  // Local edit draft for active project (requires clicking "Guardar cambios")
  const [editDraft, setEditDraft] = useState<NewProjectDraft | null>(null);

  useEffect(() => {
    if (!activeProject) {
      setCreating(true);
      setEditDraft(null);
    } else {
      setCreating(false);
      setEditDraft({
        date: activeProject.date,
        areaCode: activeProject.areaCode,
        shortName: activeProject.shortName,
        gpsResponsible: activeProject.gpsResponsible,
        equipmentOperator: activeProject.equipmentOperator,
        equipmentType: activeProject.equipmentType,
        deviceLabel: activeProject.deviceLabel,
      });
    }
  }, [activeProject?.id, activeProject?.updatedAt]);

  const canCreate =
    createDraft.date.trim().length >= 8 &&
    createDraft.shortName.trim().length >= 3 &&
    createDraft.gpsResponsible.trim().length >= 2;

  const isEditDirty = Boolean(
    activeProject &&
      editDraft &&
      (editDraft.date !== activeProject.date ||
        editDraft.areaCode !== activeProject.areaCode ||
        editDraft.shortName !== activeProject.shortName ||
        editDraft.gpsResponsible !== activeProject.gpsResponsible ||
        editDraft.equipmentOperator !== activeProject.equipmentOperator ||
        editDraft.equipmentType !== activeProject.equipmentType ||
        editDraft.deviceLabel !== activeProject.deviceLabel)
  );

  const canSaveEdit = Boolean(
    editDraft &&
      editDraft.date.trim().length >= 8 &&
      editDraft.shortName.trim().length >= 3 &&
      editDraft.gpsResponsible.trim().length >= 2
  );

  const handleConfirmCreate = () => {
    if (!canCreate) return;
    onCreateConfirmedProject({
      ...createDraft,
      shortName: createDraft.shortName.trim(),
      gpsResponsible: createDraft.gpsResponsible.trim(),
      equipmentOperator: createDraft.equipmentOperator.trim(),
      deviceLabel: createDraft.deviceLabel.trim() || 'Móvil Campo',
    });
    setCreating(false);
    setStatusMsg(`Proyecto creado y guardado correctamente.`);
  };

  const handleSaveEdit = () => {
    if (!activeProject || !editDraft || !canSaveEdit) return;
    const cleanShort = editDraft.shortName.trim();
    const updated: GeoProject = {
      ...activeProject,
      date: editDraft.date,
      areaCode: editDraft.areaCode,
      shortName: cleanShort,
      projectKey: buildProjectKey(editDraft.date, editDraft.areaCode, cleanShort),
      gpsResponsible: editDraft.gpsResponsible.trim(),
      equipmentOperator: editDraft.equipmentOperator.trim(),
      equipmentType: editDraft.equipmentType,
      deviceLabel: editDraft.deviceLabel.trim() || 'Móvil Campo',
    };
    onUpdateProject(updated);
    setStatusMsg('Cambios del proyecto guardados.');
  };

  const handleDiscardEdit = () => {
    if (!activeProject) return;
    setEditDraft({
      date: activeProject.date,
      areaCode: activeProject.areaCode,
      shortName: activeProject.shortName,
      gpsResponsible: activeProject.gpsResponsible,
      equipmentOperator: activeProject.equipmentOperator,
      equipmentType: activeProject.equipmentType,
      deviceLabel: activeProject.deviceLabel,
    });
  };

  const handleOpenPackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imported = await importProjectPackage(file);
      onImportProject(imported);
      setCreating(false);
      setStatusMsg(`Proyecto "${imported.projectKey}" abierto correctamente.`);
    } catch (err) {
      setStatusMsg(`Error al abrir proyecto: ${(err as Error).message}`);
    }
  };

  const handleMergePackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeProject) return;
    try {
      const incoming = await importProjectPackage(file);
      const { merged, summary } = mergeProjects(activeProject, incoming);
      onUpdateProject(merged);
      setStatusMsg(summary);
    } catch (err) {
      setStatusMsg(`Error al unir sesión: ${(err as Error).message}`);
    }
  };

  const previewCreateKey = createDraft.shortName.trim()
    ? buildProjectKey(createDraft.date, createDraft.areaCode, createDraft.shortName)
    : `${createDraft.date.replace(/[^0-9]/g, '').slice(0, 6) || 'AAAAMM'}_PRG-${createDraft.areaCode}_...`;

  return (
    <div className="p-3.5 pb-24 space-y-3.5 max-w-2xl mx-auto">
      {/* Compact 4-step visual guide so the workflow is self-explanatory */}
      <div className="bg-white rounded-xl px-2.5 py-2 border border-[#C7A07C]/45 grid grid-cols-4 gap-1 text-center">
        {[
          { n: '1', t: 'Proyecto', active: true },
          { n: '2', t: 'Captura', active: false },
          { n: '3', t: 'Mapa/Ajuste', active: false },
          { n: '4', t: 'Exportar', active: false },
        ].map((s) => (
          <div
            key={s.n}
            className={`rounded-lg py-1 px-1 text-[10px] font-bold flex items-center justify-center gap-1 ${
              s.active ? 'bg-[#4D7F34] text-white' : 'bg-[#F6F4EF] text-[#575756]'
            }`}
          >
            <span className={`font-mono ${s.active ? 'text-white' : 'text-[#914824]'}`}>{s.n}.</span>
            <span className="truncate">{s.t}</span>
          </div>
        ))}
      </div>

      {notice && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
          {notice}
        </div>
      )}

      {/* New Project Form (with mandatory lock) */}
      {creating ? (
        <div className="bg-white rounded-2xl p-4 border-2 border-[#4D7F34] shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#4D7F34]">Nuevo Proyecto</h2>
              <p className="text-[11px] text-[#575756]">
                Completa los campos obligatorios (*) para crear y guardar el proyecto.
              </p>
            </div>
            {activeProject && (
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="p-1.5 rounded-lg text-[#575756] hover:bg-stone-100"
                title="Cancelar"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="bg-[#f7f1ea] rounded-xl px-3 py-2">
            <div className="text-[10px] font-bold uppercase text-[#914824]">Vista previa de clave oficial</div>
            <div className="font-mono text-xs sm:text-sm font-extrabold text-[#4D7F34] break-all mt-0.5">
              {previewCreateKey}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#2B2D2A] flex items-center gap-1 mb-1">
                <Calendar className="w-3.5 h-3.5 text-[#4D7F34]" /> Fecha *
              </label>
              <input
                type="date"
                value={createDraft.date}
                onChange={(e) => setCreateDraft({ ...createDraft, date: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-[#F6F4EF] px-3 py-2 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Área / Disciplina P&amp;RG *</label>
              <select
                value={createDraft.areaCode}
                onChange={(e) => setCreateDraft({ ...createDraft, areaCode: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-[#F6F4EF] px-3 py-2 text-sm font-semibold"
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
              Nombre del proyecto * <span className="font-normal text-[#575756]">(mín. 3 caracteres)</span>
            </label>
            <input
              type="text"
              value={createDraft.shortName}
              onChange={(e) => setCreateDraft({ ...createDraft, shortName: e.target.value })}
              placeholder="Ej. Predio_San_Jose"
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Responsable de GPS *</label>
              <input
                type="text"
                value={createDraft.gpsResponsible}
                onChange={(e) => setCreateDraft({ ...createDraft, gpsResponsible: e.target.value })}
                placeholder="Nombre completo"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Operador del equipo</label>
              <input
                type="text"
                value={createDraft.equipmentOperator}
                onChange={(e) => setCreateDraft({ ...createDraft, equipmentOperator: e.target.value })}
                placeholder="Opcional"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Equipo geofísico principal</label>
              <select
                value={createDraft.equipmentType}
                onChange={(e) => setCreateDraft({ ...createDraft, equipmentType: e.target.value })}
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
                value={createDraft.deviceLabel}
                onChange={(e) => setCreateDraft({ ...createDraft, deviceLabel: e.target.value })}
                placeholder="Ej. Celular Campo 1"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!canCreate}
            onClick={handleConfirmCreate}
            className={`w-full py-3.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition ${
              canCreate
                ? 'bg-[#4D7F34] text-white shadow-md active:scale-[0.98]'
                : 'bg-stone-200 text-stone-500 cursor-not-allowed'
            }`}
          >
            {canCreate ? <Save className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            {canCreate ? 'Crear y guardar proyecto' : 'Escribe Nombre y Responsable para guardar'}
          </button>

          {projects.length === 0 && (
            <button
              type="button"
              onClick={() => openInputRef.current?.click()}
              className="w-full py-2.5 rounded-xl border border-[#4D7F34] text-[#4D7F34] bg-[#4D7F34]/5 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <FolderOpen className="w-4 h-4" /> O abrir un proyecto existente (.prgproj)
            </button>
          )}
        </div>
      ) : (
        activeProject &&
        editDraft && (
          <>
            {/* Active Project Summary Card */}
            <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#914824]">Proyecto Activo</div>
                  <div className="font-mono text-base sm:text-lg font-extrabold text-[#4D7F34] break-all mt-0.5">
                    {activeProject.projectKey}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCreateDraft(emptyDraft(activeProject.deviceLabel || 'Móvil Campo'));
                    setCreating(true);
                  }}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#f7f1ea] border border-[#4D7F34] text-[#4D7F34] text-xs font-bold active:scale-95"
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

              <button
                type="button"
                onClick={onContinueToCapture}
                className="w-full py-3.5 rounded-xl bg-[#4D7F34] text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <span>Ir a Captura en Campo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Active Project Metadata (Protected by Explicit Save Button) */}
            <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#575756]">Datos del Estudio</h2>
                {isEditDirty && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    Cambios sin guardar
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#2B2D2A] flex items-center gap-1 mb-1">
                    <Calendar className="w-3.5 h-3.5 text-[#4D7F34]" /> Fecha *
                  </label>
                  <input
                    type="date"
                    value={editDraft.date}
                    onChange={(e) => setEditDraft({ ...editDraft, date: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-[#F6F4EF] px-3 py-2 text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Área / Disciplina P&amp;RG *</label>
                  <select
                    value={editDraft.areaCode}
                    onChange={(e) => setEditDraft({ ...editDraft, areaCode: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-[#F6F4EF] px-3 py-2 text-sm font-semibold"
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
                <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Nombre del proyecto *</label>
                <input
                  type="text"
                  value={editDraft.shortName}
                  onChange={(e) => setEditDraft({ ...editDraft, shortName: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Responsable de GPS *</label>
                  <input
                    type="text"
                    value={editDraft.gpsResponsible}
                    onChange={(e) => setEditDraft({ ...editDraft, gpsResponsible: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Operador del equipo</label>
                  <input
                    type="text"
                    value={editDraft.equipmentOperator}
                    onChange={(e) => setEditDraft({ ...editDraft, equipmentOperator: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#2B2D2A] block mb-1">Equipo geofísico principal</label>
                  <select
                    value={editDraft.equipmentType}
                    onChange={(e) => setEditDraft({ ...editDraft, equipmentType: e.target.value })}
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
                    value={editDraft.deviceLabel}
                    onChange={(e) => setEditDraft({ ...editDraft, deviceLabel: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {isEditDirty && (
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDiscardEdit}
                    className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-bold text-[#575756]"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    disabled={!canSaveEdit}
                    onClick={handleSaveEdit}
                    className={`flex-1 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 ${
                      canSaveEdit ? 'bg-[#4D7F34] text-white shadow' : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    <Save className="w-4 h-4" /> Guardar cambios
                  </button>
                </div>
              )}
            </div>
          </>
        )
      )}

      {/* Project Packages (.prgproj) & Team Continuity */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#914824]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#575756]">
            Continuidad en Equipo (.prgproj / Bluetooth)
          </h2>
        </div>
        <p className="text-xs text-[#575756] leading-relaxed">
          Abre un proyecto preparado en gabinete, une la sesión de otro compañero o transfiere el proyecto actual por Bluetooth sin internet.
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
            disabled={!activeProject}
            onClick={() => mergeInputRef.current?.click()}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs ${
              activeProject ? 'bg-[#914824] text-white shadow active:scale-95' : 'bg-stone-200 text-stone-400'
            }`}
          >
            <GitMerge className="w-4 h-4" /> Unir Sesiones
          </button>
        </div>

        {activeProject && (
          <button
            type="button"
            onClick={async () => {
              try {
                setStatusMsg('Preparando paquete para Bluetooth...');
                const { blob, filename } = await exportProjectPackage(activeProject, false, true);
                await shareViaBluetooth(blob, filename);
                setStatusMsg(`✓ ${filename} listo para enviar por Bluetooth / Cercano.`);
              } catch (err) {
                setStatusMsg(`Error al enviar por Bluetooth: ${(err as Error).message}`);
              }
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#1d4ed8] text-white font-bold text-xs shadow active:scale-95"
          >
            <Bluetooth className="w-4 h-4" /> Enviar Proyecto por Bluetooth
          </button>
        )}

        <input ref={openInputRef} type="file" accept=".prgproj,.zip,.json" className="hidden" onChange={handleOpenPackage} />
        <input ref={mergeInputRef} type="file" accept=".prgproj,.zip,.json" className="hidden" onChange={handleMergePackage} />

        {statusMsg && (
          <div className="rounded-xl bg-[#4D7F34]/12 border border-[#4D7F34]/30 px-3 py-2 text-xs font-semibold text-[#3b6327]">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Saved Projects List */}
      {projects.length > 0 && (
        <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/50 shadow-sm space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#575756]">
            Proyectos Guardados ({projects.length})
          </h2>

          <div className="divide-y divide-stone-100">
            {projects.map((p) => {
              const isActive = activeProject?.id === p.id && !creating;
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    onSelectProject(p);
                    setCreating(false);
                  }}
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
                </div>
              );
            })}
          </div>
        </div>
      )}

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
