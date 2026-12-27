"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Camera, ScanBarcode, Search } from "lucide-react";

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
}

export function BarcodeScannerModal({
  isOpen,
  onClose,
  onDetected,
  title = "Escanear Código de Barras / SKU",
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorSupported, setDetectorSupported] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    let rafId = 0;

    async function startCamera() {
      setCameraError(null);
      const hasDetector = typeof window !== "undefined" && "BarcodeDetector" in window;
      setDetectorSupported(hasDetector);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Cámara no disponible en este navegador. Usa el ingreso manual abajo.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (hasDetector) {
          const Detector = (window as any).BarcodeDetector;
          const detector = new Detector({
            formats: ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "qr_code"],
          });

          const scanLoop = async () => {
            if (cancelled) return;
            try {
              if (videoRef.current && videoRef.current.readyState >= 2) {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                  onDetected(String(barcodes[0].rawValue).trim());
                  onClose();
                  return;
                }
              }
            } catch {
              // Ignorar frames individuales sin código
            }
            rafId = requestAnimationFrame(scanLoop);
          };
          rafId = requestAnimationFrame(scanLoop);
        }
      } catch {
        setCameraError("No se pudo acceder a la cámara. Ingresa el código SKU manualmente.");
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, onDetected, onClose]);

  if (!isOpen) return null;

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    onDetected(code);
    setManualCode("");
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full sm:max-w-md bg-slate-900 border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-5 h-5 text-[#84CC16]" />
            <h3 className="font-bold text-white text-sm">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4">
          <div className="relative aspect-video rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center">
            {cameraError ? (
              <div className="p-4 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <Camera className="w-8 h-8 text-slate-600" />
                <span>{cameraError}</span>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-4 border-2 border-[#84CC16]/60 rounded-xl pointer-events-none" />
                {!detectorSupported && (
                  <div className="absolute bottom-2 inset-x-2 bg-black/75 text-amber-300 text-[10px] px-2.5 py-1 rounded-lg text-center">
                    Tu navegador no soporta BarcodeDetector automático; usa el campo manual abajo.
                  </div>
                )}
              </>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="text-xs font-bold text-slate-300 block">
              Ingreso manual o lector USB (SKU / Código):
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Ej. COD-001 o escanea con lector"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm outline-none focus:border-[#84CC16]"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] font-black text-xs"
              >
                Buscar
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
