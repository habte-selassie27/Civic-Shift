export type CameraControls = {
  readonly fitCity: () => void;
  /** Zoom until the city spans the full width of the panel (may crop top/bottom). */
  readonly fillWidth: () => void;
  readonly resetCamera: () => void;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly focusDistrict: (districtId: string) => void;
  /** Orbit the camera around the current target by 45° without losing zoom. */
  readonly rotateLeft: () => void;
  readonly rotateRight: () => void;
  /** Frame a world tile with enough surrounding city to keep context visible. */
  readonly focusPoint: (x: number, y: number) => void;
  readonly focusIncident: (incidentId: string) => void;
  readonly focusVehicle: (vehicleId: string) => void;
};
