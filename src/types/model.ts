export type ModelConnectionStatus =
  | "idle"
  | "checking"
  | "connected"
  | "error";

export interface ModelServerCheck {
  defaultModelId: string;
  endpointUrl: string;
  modelCount: number;
  serverUrl: string;
}
