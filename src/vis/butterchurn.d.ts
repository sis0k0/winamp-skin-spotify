// Minimal typings for butterchurn (MilkDrop in WebGL) — the package ships none.

declare module 'butterchurn' {
  export interface ButterchurnVisualizer {
    loadPreset(preset: object, blendTime: number): void;
    setRendererSize(width: number, height: number, opts?: { pixelRatio?: number }): void;
    render(opts?: {
      elapsedTime?: number;
      audioLevels?: { timeByteArray: Uint8Array; timeByteArrayL: Uint8Array; timeByteArrayR: Uint8Array };
    }): void;
  }
  const butterchurn: {
    createVisualizer(
      ctx: AudioContext,
      canvas: HTMLCanvasElement,
      opts: {
        width: number;
        height: number;
        pixelRatio?: number;
        textureRatio?: number;
        meshWidth?: number;
        meshHeight?: number;
      },
    ): ButterchurnVisualizer;
  };
  export default butterchurn;
}

declare module 'butterchurn-presets' {
  const presets: { getPresets(): Record<string, object> };
  export default presets;
}

declare module 'butterchurn-presets/lib/butterchurnPresetsExtra.min.js' {
  const presets: { getPresets(): Record<string, object> };
  export default presets;
}
declare module 'butterchurn-presets/lib/butterchurnPresetsExtra2.min.js' {
  const presets: { getPresets(): Record<string, object> };
  export default presets;
}
declare module 'butterchurn-presets/lib/butterchurnPresetsMD1.min.js' {
  const presets: { getPresets(): Record<string, object> };
  export default presets;
}

declare module 'butterchurn/lib/isSupported.min.js' {
  const isSupported: () => boolean;
  export default isSupported;
}
