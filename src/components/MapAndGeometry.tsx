import React, { useState } from 'react';
import { Map as MapIcon, Sliders, Columns2 } from 'lucide-react';
import { GeoProject } from '../types';
import { MapPreview } from './MapPreview';
import { GeometryPanel } from './GeometryPanel';

interface Props {
  project: GeoProject;
  activeLineId: string | null;
  onSelectLine: (id: string) => void;
  onUpdateProject: (p: GeoProject) => void;
  livePos: { lat: number; lon: number; accuracy: number } | null;
  onGoToExport: () => void;
  onGoToCapture: () => void;
}

type ViewMode = 'split' | 'map' | 'adjust';

export const MapAndGeometry: React.FC<Props> = ({
  project,
  activeLineId,
  onSelectLine,
  onUpdateProject,
  livePos,
  onGoToExport,
  onGoToCapture,
}) => {
  // Always open Step 3 in Dividida (Map + Adjustment) by default
  const [viewMode, setViewMode] = useState<ViewMode>('split');

  return (
    <div className="flex flex-col w-full min-w-0 overflow-x-hidden">
      {/* Unified Step 3 Sub-Navigation */}
      <div className="bg-white border-b border-[#C7A07C]/45 px-3 py-1.5 flex items-center justify-between gap-2 sticky top-0 z-[500]">
        <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#4D7F34] shrink-0">
          Mapa y Ajuste
        </span>
        <div className="flex bg-[#f7f1ea] p-0.5 rounded-xl border border-[#C7A07C]/50 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`px-2 py-1 rounded-lg flex items-center gap-1 ${
              viewMode === 'split' ? 'bg-[#4D7F34] text-white' : 'text-[#575756]'
            }`}
          >
            <Columns2 className="w-3 h-3" /> Dividida
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`px-2 py-1 rounded-lg flex items-center gap-1 ${
              viewMode === 'map' ? 'bg-[#4D7F34] text-white' : 'text-[#575756]'
            }`}
          >
            <MapIcon className="w-3 h-3" /> Mapa
          </button>
          <button
            type="button"
            onClick={() => setViewMode('adjust')}
            className={`px-2 py-1 rounded-lg flex items-center gap-1 ${
              viewMode === 'adjust' ? 'bg-[#4D7F34] text-white' : 'text-[#575756]'
            }`}
          >
            <Sliders className="w-3 h-3" /> Ajuste
          </button>
        </div>
      </div>

      {/* Live Map (Full or Split) */}
      {(viewMode === 'map' || viewMode === 'split') && (
        <MapPreview
          project={project}
          livePos={livePos}
          onUpdateProject={onUpdateProject}
          compactHeight={viewMode === 'split'}
        />
      )}

      {/* Live Geometry & Elevation Controls (Full or Split) */}
      {(viewMode === 'adjust' || viewMode === 'split') && (
        <GeometryPanel
          project={project}
          activeLineId={activeLineId}
          onSelectLine={onSelectLine}
          onUpdateProject={onUpdateProject}
          onGoToExport={onGoToExport}
          onGoToCapture={onGoToCapture}
        />
      )}
    </div>
  );
};
