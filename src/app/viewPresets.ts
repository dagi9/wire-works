export type ViewPreset = 'iso' | 'front' | 'left';

export const VIEW_PRESETS: { id: ViewPreset; label: string; title: string }[] = [
  { id: 'iso', label: 'Iso', title: 'Isometric view' },
  { id: 'front', label: 'Front', title: 'Front view (straight at the XY work plane)' },
  { id: 'left', label: 'Left', title: 'Isometric from the other side' }
];

/** Camera position + up vector for each preset. */
export function presetCamera(preset: ViewPreset, dist: number): { position: [number, number, number]; up: [number, number, number] } {
  switch (preset) {
    case 'front':
      return { position: [0, 0, dist], up: [0, 1, 0] };
    case 'left':
      return { position: [-dist * 0.62, -dist * 0.62, dist * 0.66], up: [0, 1, 0] };
    case 'iso':
    default:
      return { position: [dist * 0.62, -dist * 0.62, dist * 0.66], up: [0, 1, 0] };
  }
}
