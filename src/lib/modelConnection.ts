import { invoke } from "@tauri-apps/api/core";
import type { ModelServerCheck } from "../types/model";

export function checkModelServer(url: string) {
  return invoke<ModelServerCheck>("check_model_server", { url });
}
