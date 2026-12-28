import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CarFront, ChevronDown, ChevronUp, Eye, Lightbulb, MapPin, Moon, Sun,
  Volume2, VolumeX, X,
} from 'lucide-react';
import { Minimap } from './components/Minimap';
import { TaizGameEngine } from './game/engine';
import { CameraMode, HudSnapshot, LandmarkId } from './game/types';
import { listGarageEntries } from './game/garage';

const INITIAL_HUD: HudSnapshot = {
  controlMode: 'driving',
  cameraMode: 'chase',
  lightingMode: 'day',
  speedKmh: 0,
  gear: 0,
  rpm: 850,
  headlightsOn: false,
  handbrake: false,
  braking: false,
  surface: 'asphalt',
  areaName: 'Jamal Street',
  altitudeM: 1450,
  nearVehicle: false,
  vehicleName: '2026 Land Cruiser Shas',
  vehicleArabicName: 'شاص ٢٠٢٦',
  muted: false,
  hudVisible: true,
  isNightDim: false,
  minimap: {
    playerX: 2, playerZ: -34, playerYaw: 0,
    vehicleX: 0, vehicleZ: -34, vehicleYaw: 0,
    inVehicle: true, mode: 'driving',
  },
  selectedVehicleId: 'shas-2026',
};

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'hood', label: 'Hood' },
  { id: 'cockpit', label: 'Cockpit' },
];

const LANDMARK_OPTIONS: Array<{ id: LandmarkId; label: string }> = [
  { id: 'jamal', label: 'Jamal St' },
  { id: 'castle', label: 'Castle' },
  { id: 'sabir', label: 'Sabir' },
  { id: 'trail', label: 'Trail' },
];

function formatGear(gear: number): string {
  if (gear === -1) return 'R';
  if (gear === 0) return 'N';
  return `D${gear}`;
}

function colorToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TaizGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockOpen, setDockOpen] = useState(true);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);

  const garageEntries = useMemo(() => listGarageEntries(), []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new TaizGameEngine(el, (snap) => setHud(snap));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const rpmPct = Math.max(0, Math.min(100, ((hud.rpm - 750) / 5400) * 100));

  const selectVehicle = (id: string) => {
    engineRef.current?.setVehicle(id);
    setGarageOpen(false);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0e13] text-stone-100">
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />

      {hud.hudVisible && (
        <header className="pointer-events-none absolute top-4 left-4 right-4 z-10 flex items-start justify-between gap-4">
          <div className="pointer-events-auto rounded-xl bg-[#0e1218]/82 border border-white/12 px-4 py-2.5 shadow-lg">
            <h1 className="font-display text-lg font-bold tracking-tight text-stone-50 leading-none whitespace-nowrap">
              Taiz Drive
            </h1>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-stone-300 whitespace-nowrap">
              <span>{hud.areaName}</span>
              <span aria-hidden="true" className="text-stone-500">·</span>
              <span className="font-mono-num">{hud.altitudeM} m</span>
              <span aria-hidden="true" className="text-stone-500">·</span>
              <span className="capitalize">{hud.surface}</span>
            </div>
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <Minimap data={hud.minimap} />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => engineRef.current?.toggleLightingMode()}
                title="Toggle Day / Sunset (T)"
                className="flex items-center gap-1.5 rounded-lg bg-[#0e1218]/85 border border-white/12 px-2.5 py-1.5 text-xs font-medium text-stone-100 hover:bg-[#1a212c] transition-colors whitespace-nowrap"
              >
                {hud.lightingMode === 'day' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-amber-300" />}
                <span>{hud.lightingMode === 'day' ? 'Day' : 'Sunset'}</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                className="flex items-center justify-center rounded-lg bg-[#0e1218]/85 border border-white/12 p-1.5 text-stone-200 hover:bg-[#1a212c] transition-colors"
              >
                {hud.muted ? <VolumeX className="w-4 h-4 text-stone-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
              </button>
            </div>
          </div>
        </header>
      )}

      {hud.hudVisible && hud.controlMode === 'onfoot' && hud.nearVehicle && (
        <div className="pointer-events-auto absolute bottom-28 left-1/2 -translate-x-1/2 z-20">
          <button
            type="button"
            onClick={() => engineRef.current?.toggleEnterExit()}
            className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-stone-950 shadow-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
          >
            <CarFront className="w-4 h-4" />
            <span>Enter Vehicle (F)</span>
          </button>
        </div>
      )}

      {hud.hudVisible && (
        <div className="pointer-events-none absolute bottom-5 left-4 z-10 hidden sm:block">
          {hud.controlMode === 'driving' ? (
            <div className="w-[188px] rounded-xl bg-[#0e1218]/85 border border-white/12 px-4 py-3 shadow-lg">
              <div className="flex items-baseline justify-between">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display font-mono-num text-4xl font-bold leading-none text-stone-50">
                    {hud.speedKmh}
                  </span>
                  <span className="text-[11px] font-medium text-stone-400">km/h</span>
                </div>
                <span className="font-display text-lg font-bold text-amber-400">
                  {formatGear(hud.gear)}
                </span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${rpmPct}%`,
                    backgroundColor: rpmPct > 84 ? '#ef4444' : '#f59e0b',
                  }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-stone-300">
                <span className="truncate">{hud.vehicleArabicName}</span>
                <span className="font-mono-num text-stone-400">{hud.rpm} rpm</span>
              </div>
              <div className="mt-1 flex items-center gap-2 text-[10px] text-stone-400">
                <span className={hud.headlightsOn ? 'text-amber-300 font-semibold' : ''}>
                  {hud.headlightsOn ? 'Lights On' : 'Lights Off'}
                </span>
                <span aria-hidden="true">·</span>
                <span className={hud.handbrake ? 'text-red-400 font-semibold' : ''}>
                  {hud.handbrake ? 'Brake' : 'Ready'}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0e1218]/85 border border-white/12 px-4 py-2.5 shadow-lg">
              <div className="font-display text-sm font-semibold text-stone-50">On Foot</div>
              <div className="mt-0.5 text-[11px] text-stone-300 whitespace-nowrap">
                WASD walk · Shift sprint · Space jump
              </div>
            </div>
          )}
        </div>
      )}

      {hud.hudVisible && (
        <div className="pointer-events-none absolute inset-x-3 bottom-24 z-10 flex items-end justify-between md:hidden">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchInput({ steerAnalog: -1 })}
              onPointerUp={() => engineRef.current?.setTouchInput({ steerAnalog: null })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ steerAnalog: null })}
              className="w-12 h-12 rounded-xl bg-[#0e1218]/80 border border-white/15 text-lg font-bold text-stone-100 active:bg-amber-500 active:text-stone-950"
            >‹</button>
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchInput({ steerAnalog: 1 })}
              onPointerUp={() => engineRef.current?.setTouchInput({ steerAnalog: null })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ steerAnalog: null })}
              className="w-12 h-12 rounded-xl bg-[#0e1218]/80 border border-white/15 text-lg font-bold text-stone-100 active:bg-amber-500 active:text-stone-950"
            >›</button>
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchInput({ brakeAnalog: 1 })}
              onPointerUp={() => engineRef.current?.setTouchInput({ brakeAnalog: null })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ brakeAnalog: null })}
              className="w-12 h-12 rounded-xl bg-red-900/80 border border-red-400/30 text-xs font-semibold text-red-100 active:bg-red-500"
            >BRK</button>
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchInput({ throttleAnalog: 1 })}
              onPointerUp={() => engineRef.current?.setTouchInput({ throttleAnalog: null })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ throttleAnalog: null })}
              className="w-14 h-12 rounded-xl bg-amber-500/90 border border-amber-300/40 text-xs font-bold text-stone-950 active:bg-amber-400"
            >GAS</button>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[96vw]">
        {hud.hudVisible && placesOpen && dockOpen && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-xl bg-[#0e1218]/92 border border-white/12 p-1.5 shadow-xl">
            <span className="px-2 text-[11px] font-medium text-stone-400 whitespace-nowrap">Spawn</span>
            {LANDMARK_OPTIONS.map((lm) => (
              <button
                key={lm.id}
                type="button"
                onClick={() => {
                  engineRef.current?.teleportTo(lm.id);
                  setPlacesOpen(false);
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-200 hover:bg-amber-500 hover:text-stone-950 transition-colors whitespace-nowrap"
              >{lm.label}</button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            if (!hud.hudVisible) {
              engineRef.current?.toggleHudVisible();
              setDockOpen(true);
            } else {
              setDockOpen((prev) => !prev);
            }
          }}
          className="pointer-events-auto flex items-center gap-1 rounded-lg bg-[#0e1218]/82 border border-white/12 px-2.5 py-1 text-[11px] font-medium text-stone-300 hover:text-stone-50 transition-colors whitespace-nowrap"
        >
          {dockOpen && hud.hudVisible ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockOpen && hud.hudVisible ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {hud.hudVisible && dockOpen && (
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl bg-[#0e1218]/88 border border-white/12 px-2 py-1.5 shadow-xl overflow-x-auto max-w-[94vw]">
            <button
              type="button"
              onClick={() => engineRef.current?.toggleEnterExit()}
              disabled={hud.controlMode === 'onfoot' && !hud.nearVehicle}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                hud.controlMode === 'driving'
                  ? 'bg-amber-500 text-stone-950 hover:bg-amber-400'
                  : hud.nearVehicle
                  ? 'bg-emerald-500 text-stone-950 hover:bg-emerald-400'
                  : 'bg-white/5 text-stone-500 cursor-not-allowed'
              }`}
            >
              <CarFront className="w-3.5 h-3.5" />
              <span>{hud.controlMode === 'driving' ? 'Exit (F)' : 'Enter (F)'}</span>
            </button>

            <div className="h-5 w-px bg-white/12 shrink-0" />

            <div className="flex items-center gap-0.5 rounded-lg bg-white/5 p-0.5 shrink-0">
              {CAMERA_OPTIONS.map((cam) => {
                const active = hud.cameraMode === cam.id && hud.controlMode === 'driving';
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => engineRef.current?.setCameraMode(cam.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active ? 'bg-stone-100 text-stone-950' : 'text-stone-300 hover:text-stone-50 hover:bg-white/8'
                    }`}
                  >{cam.label}</button>
                );
              })}
            </div>

            <div className="h-5 w-px bg-white/12 shrink-0" />

            <button
              type="button"
              onClick={() => engineRef.current?.toggleHeadlights()}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                hud.headlightsOn
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/35'
                  : 'text-stone-300 hover:bg-white/8'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Lights</span>
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.soundHorn()}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-300 hover:bg-white/8 transition-colors whitespace-nowrap shrink-0"
            >Horn</button>

            <button
              type="button"
              onClick={() => setPlacesOpen((prev) => !prev)}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                placesOpen ? 'bg-white/15 text-stone-50' : 'text-stone-300 hover:bg-white/8'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Places</span>
            </button>

            <button
              type="button"
              onClick={() => setGarageOpen(true)}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-300 hover:bg-white/8 transition-colors whitespace-nowrap shrink-0"
            >
              <CarFront className="w-3.5 h-3.5" />
              <span>Garage</span>
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.toggleHudVisible()}
              title="Toggle full HUD (V)"
              className="flex items-center justify-center rounded-lg px-2 py-1.5 text-stone-300 hover:bg-white/8 transition-colors shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {hud.hudVisible && (
        <div className="pointer-events-none absolute bottom-5 right-4 z-10 hidden lg:block text-right text-[11px] text-stone-300/80">
          <div>WASD Drive · Space Drift · Drag Mouse Look</div>
          <div className="mt-0.5">F Exit/Enter · C Camera · L Lights · T Sunset</div>
        </div>
      )}

      {garageOpen && (
        <div className="absolute inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[86vh] overflow-hidden rounded-2xl bg-[#0e1218] border border-white/15 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div>
                <div className="font-display text-lg font-bold text-stone-50">Garage</div>
                <div className="text-xs text-stone-400">Choose from 13 detailed Toyota models</div>
              </div>
              <button
                type="button"
                onClick={() => setGarageOpen(false)}
                className="rounded-lg p-1.5 text-stone-300 hover:bg-white/10"
                aria-label="Close garage"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 grid gap-2 sm:grid-cols-2">
              {garageEntries.map(({ spec, displayLabel, stats }) => {
                const selected = hud.selectedVehicleId === spec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => selectVehicle(spec.id)}
                    className={`text-left rounded-xl border p-3 transition-colors ${
                      selected
                        ? 'border-amber-400/60 bg-amber-500/10'
                        : 'border-white/10 bg-white/3 hover:bg-white/8'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="inline-block w-4 h-4 rounded-full border border-white/30 shrink-0"
                          style={{ backgroundColor: colorToCss(spec.color) }}
                        />
                        <span className="font-display text-sm font-semibold text-stone-50 truncate">
                          {displayLabel}
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-300 shrink-0">
                        {stats.cls}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-stone-300 truncate">{spec.arabicName}</div>
                    <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] text-stone-400">
                      <span>{stats.speedKmh} km/h</span>
                      <span>{stats.weightKg} kg</span>
                      <span>{stats.drive}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
