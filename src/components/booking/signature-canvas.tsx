"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";

/** Pad de signature tactile/souris : dessine en noir sur fond blanc, renvoie un data URL PNG via onChange (null si vide). */
export function SignatureCanvas({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const enCoursRef = useRef(false);
  const aDessineRef = useRef(false);

  function position(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  }

  function debuter(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    enCoursRef.current = true;
    const ctx = canvas.getContext("2d");
    const { x, y } = position(e);
    ctx?.beginPath();
    ctx?.moveTo(x, y);
  }

  function dessiner(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!enCoursRef.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = position(e);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineTo(x, y);
    ctx.stroke();
    aDessineRef.current = true;
  }

  function terminer() {
    if (!enCoursRef.current) return;
    enCoursRef.current = false;
    onChange(aDessineRef.current ? (canvasRef.current?.toDataURL("image/png") ?? null) : null);
  }

  function effacer() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    aDessineRef.current = false;
    onChange(null);
  }

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        width={600}
        height={180}
        className="w-full touch-none rounded-lg border border-border-strong bg-white"
        onPointerDown={debuter}
        onPointerMove={dessiner}
        onPointerUp={terminer}
        onPointerLeave={terminer}
      />
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted">Signez avec le doigt ou la souris.</p>
        <Button type="button" variant="ghost" size="sm" onClick={effacer}>
          Effacer
        </Button>
      </div>
    </div>
  );
}
