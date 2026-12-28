import { useEffect, useRef } from 'react';
import {
  CASTLE_CENTER,
  ROUNDABOUT_CENTER,
  SABIR_SUMMIT,
  castleRoadSamples,
  offroadTrailSamples,
  sabirPavedRoadSamples,
} from '../game/terrain';
import { MinimapData } from '../game/types';

interface MinimapProps {
  data: MinimapData;
}

export function Minimap({ data }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Map world [-155..155] x [-105..265] cleanly into square radar
    const scale = 0.42;
    const activeX = data.inVehicle ? data.vehicleX : data.playerX;
    const activeZ = data.inVehicle ? data.vehicleZ : data.playerZ;

    // Slight blend between centered on player and showing world orientation
    const cx = activeX * 0.65;
    const cz = activeZ * 0.65 + 48 * 0.35;

    const toPx = (wx: number, wz: number): [number, number] => [
      w / 2 - (wx - cx) * scale, // +X is East -> right on map? Wait: facing +Z looks south; flip to match screen intuition
      h / 2 + (wz - cz) * scale,
    ];

    // Background radar surface
    ctx.fillStyle = '#12161d';
    ctx.fillRect(0, 0, w, h);

    // Subtle elevation hint for Jabal Sabir mountain mass
    const [sx, sz] = toPx(SABIR_SUMMIT.x, SABIR_SUMMIT.z);
    const sabirGrad = ctx.createRadialGradient(sx, sz, 6, sx, sz, 68);
    sabirGrad.addColorStop(0, 'rgba(138, 112, 78, 0.45)');
    sabirGrad.addColorStop(1, 'rgba(138, 112, 78, 0)');
    ctx.fillStyle = sabirGrad;
    ctx.beginPath();
    ctx.arc(sx, sz, 68, 0, Math.PI * 2);
    ctx.fill();

    // Castle bluff tint
    const [kx, kz] = toPx(CASTLE_CENTER.x, CASTLE_CENTER.z);
    ctx.fillStyle = 'rgba(180, 140, 88, 0.28)';
    ctx.beginPath();
    ctx.arc(kx, kz, 16, 0, Math.PI * 2);
    ctx.fill();

    // Off-road red trail
    ctx.strokeStyle = 'rgba(196, 116, 68, 0.8)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    offroadTrailSamples.forEach((p, idx) => {
      const [px, py] = toPx(p.x, p.z);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Paved Sabir mountain road
    ctx.strokeStyle = 'rgba(195, 204, 218, 0.72)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    sabirPavedRoadSamples.forEach((p, idx) => {
      const [px, py] = toPx(p.x, p.z);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Castle paved ramp
    ctx.beginPath();
    castleRoadSamples.forEach((p, idx) => {
      const [px, py] = toPx(p.x, p.z);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // City street grid (Jamal Street + Avenues)
    const drawLine = (x1: number, z1: number, x2: number, z2: number, lw: number) => {
      const [a, b] = toPx(x1, z1);
      const [c, d] = toPx(x2, z2);
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    };
    ctx.strokeStyle = 'rgba(205, 212, 224, 0.78)';
    drawLine(-122, 0, 122, 0, 4.5); // Jamal St
    drawLine(0, -94, 0, 62, 4.0); // Al-Qahira Ave
    drawLine(-72, -62, -72, 62, 3.0);
    drawLine(72, -62, 72, 64, 3.0);
    drawLine(-84, -56, 84, -56, 3.0);
    drawLine(-86, 58, 86, 58, 3.2);

    // Roundabout ring
    const [rx, rz] = toPx(ROUNDABOUT_CENTER.x, ROUNDABOUT_CENTER.z);
    ctx.fillStyle = '#12161d';
    ctx.beginPath();
    ctx.arc(rx, rz, 8.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(218, 224, 232, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Landmark pins
    ctx.font = '700 8px sans-serif';
    ctx.textAlign = 'center';

    // Al-Qahira Castle diamond
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(kx - 4, kz - 4, 8, 8);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('CASTLE', kx, kz - 8);

    // Jabal Sabir summit dot
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(sx, sz, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('SABIR', sx, sz - 8);

    // Shas vehicle icon (when walking outside)
    if (!data.inVehicle) {
      const [vx, vz] = toPx(data.vehicleX, data.vehicleZ);
      ctx.save();
      ctx.translate(vx, vz);
      ctx.rotate(data.vehicleYaw);
      ctx.fillStyle = '#e6d3ab';
      ctx.fillRect(-3.5, -5.5, 7, 11);
      ctx.restore();
    }

    // Active player arrow
    const [ax, ay] = toPx(activeX, activeZ);
    const activeYaw = data.inVehicle ? data.vehicleYaw : data.playerYaw;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(activeYaw);
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#0b0e13';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-5, -5);
    ctx.lineTo(0, -2.5);
    ctx.lineTo(5, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [data]);

  return (
    <div className="relative rounded-xl overflow-hidden border border-white/15 bg-[#12161d]/90 shadow-lg">
      <canvas ref={canvasRef} width={144} height={144} className="block w-[132px] h-[132px] sm:w-[144px] sm:h-[144px]" />
      <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[9px] font-medium text-stone-300/90 pointer-events-none">
        <span>Jamal St</span>
        <span>S</span>
      </div>
    </div>
  );
}
